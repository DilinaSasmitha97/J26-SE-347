const { SecureQueryError, schemaAllowlists, databaseName } = require('./secureQueryService');
const { directoryRows } = require('./directorySearch');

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

const directories = {
  employee: employees, project: projects,
  department: {
    table: 'departments', key: 'department_id', name: 'department_name',
    details: { department_code: 'Code', department_type: 'Type' },
    fields: { code: 'department_code', type: 'department_type', 'location id': 'location_id', 'established date': 'established_date' }
  },
  team: {
    table: 'teams', key: 'team_id', name: 'team_name',
    details: { team_code: 'Code', department_id: 'Department' },
    fields: { code: 'team_code', department: 'department_id', 'formed date': 'formed_date' }
  },
  location: {
    table: 'company_locations', key: 'location_id', name: 'location_name',
    details: { location_code: 'Code', city: 'City' },
    fields: { code: 'location_code', city: 'city', country: 'country_code', 'opening date': 'opened_date' }
  }
};

// Discover conventional catalog layouts from trusted schema metadata only.
// The question cannot introduce a new table, column or arbitrary projection.
function catalogSpec(kind, schema) {
  if (!['customer', 'supplier', 'product'].includes(kind)) return null;
  const table = kind + 's';
  const columns = schema?.[table];
  if (!Array.isArray(columns) || !columns.includes('tenant_id')) return null;
  const pick = (...keys) => keys.find(key => columns.includes(key));
  const key = pick(kind + '_id', 'id');
  const name = pick(kind + '_name', 'name', 'full_name');
  if (!key || !name) return null;
  const code = pick(kind + '_code', 'code', 'sku');
  const options = { code, status: pick(kind + '_status', 'status') };
  if (kind === 'product') options.price = pick('unit_price', 'price');
  else {
    options.email = pick('work_email', 'email');
    options['phone number'] = pick('work_phone', 'phone_number', 'phone');
    options.phone = options['phone number'];
  }
  const fields = Object.fromEntries(Object.entries(options).filter(([, value]) => value));
  return { table, key, name, details: code ? { [code]: 'Code' } : {}, fields };
}

function parseLookup(question, schema = schemaAllowlists[databaseName()]) {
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
  const kind = name.split(' ')[0].toLowerCase();
  const directory = Object.hasOwn(directories, kind) ? directories[kind] : catalogSpec(kind, schema);
  if (!directory && /^(customer|supplier|product) /i.test(name)) return null;
  const explicit = directory && name.includes(' ');
  const spec = explicit ? directory : employees;
  name = (explicit ? name.slice(kind.length + 1) : name).replace(/^["“]|["”]$/g, '');
  if (!Object.hasOwn(spec.fields, field) || !/^[\p{L}\p{M}][\p{L}\p{M}0-9 '\u2019-]{0,79}$/u.test(name)
      || (spec === employees && /[0-9]/.test(name))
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

// English Soundex is only a suggestion signal, never proof of identity.
function phonetic(word) {
  const code = c => ['bfpv','cgjkqsxz','dt','l','mn','r'].findIndex(group => group.includes(c)) + 1;
  let result = word[0], previous = code(word[0]);
  for (const c of word.slice(1)) {
    if (c === 'h' || c === 'w') continue;
    const next = code(c);
    if (next && next !== previous) result += next;
    previous = next;
  }
  return result.padEnd(4, '0');
}

function score(name, label) {
  const target = normalize(name);
  const full = normalize(label);
  const parts = target.includes(' ') ? [full] : full.split(/\s+/);
  const limit = target.length < 4 ? 0 : target.length < 8 ? 1 : 2;
  return Math.min(...parts.map(part => {
    const gap = Math.abs(part.length - target.length);
    const edits = gap <= limit ? distance(target, part) : Infinity;
    if (edits <= limit) return edits;
    if (target.length >= 4 && part.startsWith(target)) return 3;
    if (gap <= 2 && /^[a-z]{4,}$/.test(target) && /^[a-z]+$/.test(part)
        && phonetic(target) === phonetic(part)) return 4;
    return Infinity;
  }));
}

function draft({ spec, column }, id) {
  const identity = 'e.full_name, e.employee_id, e.department_id';
  if (spec === employees && ['WORK_PHONE', 'PERSONAL_MOBILE', 'HOME_PHONE'].includes(column)) {
    return 'SELECT ' + identity + ', c.contact_type, c.contact_value FROM employees e ' +
      'JOIN employee_contacts c ON c.employee_id = e.employee_id AND c.tenant_id = e.tenant_id ' +
      "WHERE e.employee_id = " + id + " AND c.contact_type = '" + column + "'";
  }
  if (spec === employees && column === 'position_id') return 'SELECT ' + identity + ', p.position_title FROM employees e ' +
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
  const descriptive = spec === employees && details.length === 2 &&
    ['departments', 'job_positions'].every(table => policy.allowedTables.includes(table));
  const search = { spec, name, details, descriptive, user, policy, verify, execute };
  let rows = await directoryRows(search, false);
  if (!rows.length && normalize(name).length >= 4) rows = await directoryRows(search, true);
  const candidates = [];
  for (const [key, label, ...values] of rows) {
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
