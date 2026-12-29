const { SecureQueryError } = require('./secureQueryService');
const { VERIFIED } = require('./tenantIsolationService');

// Only fixed projections and numeric keys from verified rows enter SQL.
const employees = {
  table: 'employees', key: 'employee_id', name: 'full_name',
  details: { department_id: 'Department', position_id: 'Position' },
  fields: {
    'contact number': 'WORK_PHONE', 'phone number': 'WORK_PHONE', phone: 'WORK_PHONE', 'work phone': 'WORK_PHONE',
    'work phone number': 'WORK_PHONE', 'mobile number': 'PERSONAL_MOBILE', mobile: 'PERSONAL_MOBILE',
    'home phone': 'HOME_PHONE', email: 'work_email', 'email address': 'work_email',
    'work email': 'work_email', 'hire date': 'hire_date', 'joining date': 'hire_date',
    'employment status': 'employment_status', department: 'department_id', 'employee number': 'employee_number',
    'job title': 'position_id'
  }
};
const projects = {
  table: 'projects', key: 'project_id', name: 'project_name',
  details: { project_code: 'Code', owning_department_id: 'Department' },
  fields: { status: 'project_status', 'start date': 'start_date', 'end date': 'actual_end_date', 'project code': 'project_code' }
};

function parseLookup(question) {
  let text = question.trim().replace(/[?!.]+$/, '').replace(/\s+/g, ' ')
    .replace(/^(?:can|could|would) you /i, '')
    .replace(/^(?:please )?(?:(?:give|show|tell|get|find)(?: me)?|what is|what['’]s|look up) (?:the )?/i, '');
  text = text.replace(/^when did (.+) (?:join|start)$/i, 'hire date of $1')
    .replace(/^which department (?:does (.+) work|is (.+)) in$/i, (_, a, b) => 'department of ' + (a || b));
  const possessive = text.match(/^(.+?)['’]s (.+)$/i);
  const reversed = text.match(/^(.+?) (?:of|for) (.+)$/i);
  const bare = text.match(/^(.+?) (work phone(?: number)?|phone(?: number)?|mobile(?: number)?|contact number|work email|email(?: address)?|hire date|job title)$/i);
  if (!possessive && !reversed && /^(list|sort|group|count|order|filter|display|how|who|when|which)\b|\b(by|with|without|and|their|whose)\b/i.test(text)) return null;
  const pair = possessive || reversed || bare;
  if (!pair) return null;
  let name = pair[pair === reversed ? 2 : 1].replace(/^(?:the )?(?:mr|mrs|ms|miss|dr|prof)\.? /i, '').trim();
  const field = pair[pair === reversed ? 1 : 2].toLowerCase();
  const spec = /^project /i.test(name) ? projects : employees;
  name = name.replace(/^(?:project|employee) /i, '').replace(/^["“]|["”]$/g, '');
  if (!Object.hasOwn(spec.fields, field) || !/^[\p{L}\p{M}][\p{L}\p{M} '\u2019-]{0,79}$/u.test(name)
      || /^(my|our|all|every|each|me|him|her|the|employees|staff|everyone)\b/i.test(name)) return null;
  return { spec, name, field, column: spec.fields[field] };
}

function normalize(value) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/['’.-]/g, '').trim();
}

// Edit distance with adjacent transpositions (e.g. Kausn -> Kasun).
function distance(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  let older;
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(row[j-1]+1, prev[j]+1, prev[j-1]+Number(a[i-1] !== b[j-1]));
      if (i > 1 && j > 1 && a[i-1] === b[j-2] && a[i-2] === b[j-1])
        row[j] = Math.min(row[j], older[j-2]+1);
    }
    older = prev;
    prev = row;
  }
  return prev[b.length];
}

function score(name, label) {
  const target = normalize(name);
  const full = normalize(label);
  const parts = target.includes(' ') ? [full] : full.split(/\s+/);
  const limit = target.length < 4 ? 0 : target.length < 8 ? 1 : 2;
  return Math.min(...parts.map(part => Math.abs(part.length-target.length) > limit
    ? Infinity : distance(target, part)).filter(n => n <= limit));
}

function draft({ spec, column }, id) {
  const identity = 'e.full_name, e.employee_id, e.department_id';
  if (['WORK_PHONE', 'PERSONAL_MOBILE', 'HOME_PHONE'].includes(column)) {
    return 'SELECT ' + identity + ', c.contact_type, c.contact_value FROM employees e ' +
      'JOIN employee_contacts c ON c.employee_id = e.employee_id AND c.tenant_id = e.tenant_id ' +
      "WHERE e.employee_id = " + id + " AND c.contact_type = '" + column + "'";
  }
  if (column === 'position_id') return 'SELECT ' + identity + ', p.position_title FROM employees e ' +
    'JOIN job_positions p ON p.position_id = e.position_id AND p.tenant_id = e.tenant_id WHERE e.employee_id = ' + id;
  const fields = new Set([spec.name, spec.key, ...Object.keys(spec.details), column]);
  return 'SELECT ' + [...fields].join(', ') + ' FROM ' + spec.table + ' WHERE ' + spec.key + ' = ' + id;
}

async function resolveLookup({ question, selectedId, policy, user, verify, execute }) {
  const lookup = parseLookup(question);
  const fail = (message, status = 400) => { throw new SecureQueryError('LOOKUP_FAILED', message, status); };
  if (!lookup) {
    if (selectedId != null) fail('The question changed. Search again.');
    return null;
  }
  const { spec, name, field, column } = lookup;
  const details = Object.keys(spec.details).filter(key => key !== column);
  const fields = [spec.key, spec.name, ...details];
  const descriptive = spec === employees && details.length === 2 &&
    ['departments', 'job_positions'].every(table => policy.allowedTables.includes(table));
  const sql = descriptive
    ? 'SELECT e.employee_id, e.full_name, d.department_name, p.position_title FROM employees e ' +
      'LEFT JOIN departments d ON e.department_id = d.department_id AND e.tenant_id = d.tenant_id ' +
      'LEFT JOIN job_positions p ON e.position_id = p.position_id AND e.tenant_id = p.tenant_id ' +
      'ORDER BY e.employee_id LIMIT 1001'
    : 'SELECT ' + fields.join(', ') + ' FROM ' + spec.table + ' ORDER BY ' + spec.key + ' LIMIT 1001';
  const check = await verify({ sql, policy, user, dialect: 'mysql', repairTenant: true });
  if (!check.passed || !VERIFIED.has(check.tenantRewrite?.status) || check.tenantRewrite.finalVerification !== 'PASS'
      || !check.finalSql || !check.execution?.sql || !Array.isArray(check.execution.parameters) || !check.execution.parameters.length)
    fail('Directory lookup could not be authorized. Check the policy and tenant filters.', 403);
  const result = await execute(check.execution.sql, policy, user, { parameters: check.execution.parameters, maxRows: 1000 });
  if (result.truncated || result.rows.length > 1000 || result.rowCount > 1000)
    fail('The authorized directory exceeds 1,000 records. Use a record ID instead.');
  const candidates = [];
  for (const [key, label, ...values] of result.rows) {
    const id = Number(key);
    if (!Number.isSafeInteger(id) || id <= 0 || typeof label !== 'string') continue;
    const rank = score(name, label);
    if (!Number.isFinite(rank)) continue;
    candidates.push({ id, label, rank, details: details.map((k, i) => spec.details[k] + ' ' + (values[i] ?? '—')) });
  }
  candidates.sort((a,b) => a.rank - b.rank || a.id - b.id);
  const exact = candidates.filter(c => c.rank === 0);
  const choices = exact.length ? exact : candidates;
  const selected = selectedId == null ? (exact.length === 1 && exact[0]) : choices.find(c => c.id === selectedId);
  if (selectedId != null && !selected) fail('That selection is no longer available. Search again.', 409);
  if (!selected || choices.length > 12) {
    return { status: 'NEEDS_SELECTION', name, field, approximate: !exact.length,
      message: !choices.length ? 'No visible matches. Check the spelling or use a record ID.'
        : choices.length > 12 ? 'Too many matches. Enter a more complete name.'
        : exact.length ? 'Which record did you mean?' : 'No exact match. Confirm a similar name before continuing.',
      choices: choices.length > 12 ? [] : choices };
  }
  return { sql: draft(lookup, selected.id), metadata: { resolvedRecord: selected, lookupField: field } };
}

module.exports = { resolveLookup, parseLookup, score };
