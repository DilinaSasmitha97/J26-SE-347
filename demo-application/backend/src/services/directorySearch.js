const { SecureQueryError, schemaAllowlists, databaseName } = require('./secureQueryService');
const { VERIFIED } = require('./tenantIsolationService');

const MAX_CANDIDATES = 10000;
const fail = message => { throw new SecureQueryError('LOOKUP_FAILED', message, 403); };

// The verifier accepts literals, and emits its own tenant placeholders. Keep
// search terms out of SQL and bind both sets in the final, rewritten order.
function bindSearch(execution, values) {
  const parameters = [];
  const pending = new Set(values.keys());
  let tenant = 0;
  const sql = execution.sql.replace(/'lookupValue(\d+)'|\?/g, (_, index) => {
    if (index === undefined) parameters.push(execution.parameters[tenant++]);
    else {
      if (!pending.delete(Number(index))) fail('Invalid directory search binding.');
      parameters.push(values[Number(index)]);
    }
    return '?';
  });
  if (tenant !== execution.parameters.length || pending.size) fail('Directory search could not be verified.');
  return { sql, parameters };
}

// One insertion, deletion, substitution or adjacent swap preserves a
// subsequence missing at most one query character. Bound the pattern count
// even for long names. Ranking subsequently checks the complete name.
function patterns(term) {
  const out = new Set([term + '%']);
  const chars = Array.from(term.replace(/['’.-]/g, ''));
  if (chars.length < 4) return out;
  const sample = chars.slice(0, 6);
  const add = letters => out.add('%' + letters.join('%') + '%');
  for (let i = 0; i < sample.length; i++) {
    const rest = sample.filter((_, j) => i !== j);
    if (chars.length < 8) add(rest);
    else for (let j = i; j < rest.length; j++) add(rest.filter((_, k) => j !== k));
  }
  return out;
}

function searchColumns(spec, name) {
  const columns = schemaAllowlists[databaseName()]?.[spec.table] || [];
  if (spec.table !== 'employees' || name.includes(' ')) return [spec.name];
  const parts = ['first_name', 'last_name'].filter(key => columns.includes(key));
  return parts.length === 2 ? parts : [spec.name];
}

async function directoryRows({ spec, name, details, descriptive, user, policy, verify, execute }, fuzzy) {
  const alias = descriptive ? 'e.' : '';
  const fields = [spec.key, spec.name, ...details];
  const source = descriptive
    ? 'SELECT e.employee_id, e.full_name, d.department_name, p.position_title FROM employees e ' +
      'LEFT JOIN departments d ON e.department_id = d.department_id AND e.tenant_id = d.tenant_id ' +
      'LEFT JOIN job_positions p ON e.position_id = p.position_id AND e.tenant_id = p.tenant_id'
    : 'SELECT ' + fields.join(', ') + ' FROM ' + spec.table;
  const values = [];
  const bind = value => "'lookupValue" + (values.push(value) - 1) + "'";
  const conditions = [];
  for (const key of searchColumns(spec, name)) {
    const column = alias + key;
    if (!fuzzy) {
      conditions.push(column + ' = ' + bind(name));
      continue;
    }
    for (const pattern of patterns(name)) conditions.push(column + ' LIKE ' + bind(pattern));
    if (process.env.DB_TYPE !== 'sqlite' && /^[a-z]{4,}$/i.test(name)) {
      conditions.push('SOUNDEX(' + column + ') = SOUNDEX(' + bind(name) + ')');
    }
  }
  const base = source + ' WHERE (' + conditions.join(' OR ') + ') ORDER BY ' + alias + spec.key;
  async function fetchPage(limit, offset = 0) {
    const sql = base + ' LIMIT ' + limit + (offset ? ' OFFSET ' + offset : '');
    const check = await verify({ sql, policy, user, dialect: 'mysql', repairTenant: true });
    if (!check.passed || !VERIFIED.has(check.tenantRewrite?.status) || check.tenantRewrite.finalVerification !== 'PASS'
        || !check.finalSql || !check.execution?.sql || !Array.isArray(check.execution.parameters) || !check.execution.parameters.length)
      fail('Directory lookup could not be authorized. Check the policy and tenant filters.');
    const bound = bindSearch(check.execution, values);
    return execute(bound.sql, policy, user, { parameters: bound.parameters, maxRows: limit });
  }
  const result = await fetchPage(MAX_CANDIDATES);
  // The SQL safety layer caps LIMIT at 10,000, including overflow probes.
  if (result.truncated || result.rowCount > MAX_CANDIDATES || result.rows.length > MAX_CANDIDATES ||
      (result.rows.length === MAX_CANDIDATES && (await fetchPage(1, MAX_CANDIDATES)).rows.length)) {
    throw new SecureQueryError('LOOKUP_FAILED', 'This search exceeds 10,000 candidates. Enter a fuller name or record ID.', 400);
  }
  return result.rows;
}

module.exports = { directoryRows, MAX_CANDIDATES, bindSearch };
