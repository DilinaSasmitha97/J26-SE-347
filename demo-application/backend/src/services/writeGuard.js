'use strict';

/**
 * Permission and scope checks for a data modification request.
 *
 * checkWritePermission() answers "may this user run this write at all?" before
 * anything touches the database:
 *
 *   1. SQL safety          security layer validate(sql, allowWrites=true), and the
 *                          Controlled Write Protocol shape rules (one table, no JOIN,
 *                          INSERT ... VALUES only, no subqueries, no ON DUPLICATE KEY).
 *   2. Operation permission policy.allowedOperations must list UPDATE/DELETE/INSERT.
 *   3. Approval route      the requester's role must have a higher approver role.
 *   4. Table & column      policy allowedTables / deniedColumns (via the schema
 *                          allowlist), optional writableTables / writableColumns, and
 *                          scoping columns can never be rewritten by an UPDATE.
 *   5. Tenant & row scope  tenant_id and every policy row rule for the target table
 *                          are ANDed into UPDATE/DELETE WHERE, or forced into every
 *                          INSERT row. Shared (non-tenant) tables cannot be written.
 *   6. Final verification  the scoped SQL is validated again, and scoping it a second
 *                          time must change nothing.
 *
 * The scoped SQL is the only statement that is ever simulated or executed.
 */

const {
  validate, parse, toSql, constEval, describeWrite, WriteProtocolError
} = require('security-validation-layer');
const { buildPolicyAllowlist, schemaAllowlists, databaseName } = require('./secureQueryService');
const approvalConfig = require('../config/writeApproval.json');

const WRITE_OPERATIONS = new Set(['UPDATE', 'DELETE', 'INSERT']);
const RULE_KEYS = ['rowRules', 'requiredFilters', 'mandatoryFilters'];
const SCALAR_OPERATORS = new Set(['=', '!=', '<>', '<', '>', '<=', '>=']);
const CONSTANT_FUNCTIONS = new Set(['NOW', 'CURDATE', 'CURRENT_DATE', 'CURRENT_TIMESTAMP', 'UTC_TIMESTAMP', 'CURTIME']);

const lower = (value) => String(value ?? '').trim().toLowerCase();
const upper = (value) => String(value ?? '').trim().toUpperCase();

function* walk(node) {
  if (node === null || typeof node !== 'object') return;
  if (Array.isArray(node)) { for (const item of node) yield* walk(item); return; }
  yield node;
  for (const value of Object.values(node)) yield* walk(value);
}

function check(label, passed, message, reason = null, details = null) {
  return { label, passed, status: passed ? 'PASS' : 'FAIL', reason: passed ? null : reason, message, ...(details ? { details } : {}) };
}

function roleLevel(role, config = approvalConfig) {
  const level = config.roleLevels[upper(role)];
  return Number.isInteger(level) ? level : null;
}

/** The role that must approve writes raised by `role`, or null when there is none. */
function approverRoleFor(role, config = approvalConfig) {
  const approver = config.approverRoles[upper(role)];
  return approver && roleLevel(approver, config) !== null ? approver : null;
}

function tableColumns(table, dbName = databaseName()) {
  const schema = schemaAllowlists[dbName] || {};
  const columns = schema[lower(table)];
  return Array.isArray(columns) ? columns.map(lower) : null;
}

function columnOf(ref) {
  const c = ref && ref.column;
  if (typeof c === 'string') return c;
  if (c && c.expr && c.expr.value !== undefined) return String(c.expr.value);
  return null;
}

/** Display text for one expression, e.g. a SET value. */
function exprText(node) {
  const value = constEval(node);
  if (value !== undefined) return value === null ? 'NULL' : value;
  try {
    return toSql({ type: 'select', columns: [{ expr: node, as: null }], from: null }).replace(/^SELECT\s+/i, '');
  } catch {
    return '(expression)';
  }
}

function literalNode(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return { type: 'number', value };
  if (typeof value === 'string') return { type: 'single_quote_string', value };
  throw new Error(`Rule value ${JSON.stringify(value)} is not a number or string.`);
}

function columnRef(name) {
  return { type: 'column_ref', table: null, column: name, collate: null };
}

function ruleCondition(rule) {
  if (rule.operator === 'IN') {
    return { type: 'binary_expr', operator: 'IN', left: columnRef(rule.column),
      right: { type: 'expr_list', value: rule.value.map(literalNode) } };
  }
  return { type: 'binary_expr', operator: rule.operator, left: columnRef(rule.column), right: literalNode(rule.value) };
}

function ruleText(rule) {
  const show = (v) => (typeof v === 'string' ? `'${v.replaceAll("'", "''")}'` : String(v));
  return rule.operator === 'IN'
    ? `${rule.column} IN (${rule.value.map(show).join(', ')})`
    : `${rule.column} ${rule.operator} ${show(rule.value)}`;
}

function sameValue(a, b) {
  if (a === null || b === null || a === undefined || b === undefined) return false;
  return lower(a) === lower(b);
}

/** Top-level AND conjuncts of a WHERE tree. */
function conjuncts(node) {
  if (!node) return [];
  if (node.type === 'binary_expr' && upper(node.operator) === 'AND') {
    return [...conjuncts(node.left), ...conjuncts(node.right)];
  }
  return [node];
}

function hasConjunct(where, rule) {
  return conjuncts(where).some((node) => {
    if (node.type !== 'binary_expr' || upper(node.operator) !== rule.operator) return false;
    if (!node.left || node.left.type !== 'column_ref' || lower(columnOf(node.left)) !== lower(rule.column)) return false;
    if (rule.operator === 'IN') {
      const list = node.right && node.right.type === 'expr_list' ? node.right.value.map(constEval) : null;
      return Boolean(list) && list.length === rule.value.length && list.every((v, i) => sameValue(v, rule.value[i]));
    }
    return sameValue(constEval(node.right), rule.value);
  });
}

/** The tenant rule plus every policy row rule that applies to the target table. */
function scopeRules(table, policy, user) {
  const rules = [];
  const problems = [];
  const tenant = user.tenantId;
  const tenantValue = typeof tenant === 'number' ? tenant : (/^\d+$/.test(String(tenant ?? '')) ? Number(tenant) : null);
  if (!Number.isSafeInteger(tenantValue) || tenantValue <= 0) {
    problems.push('The authenticated user has no valid numeric tenantId, so the write cannot be scoped to a tenant.');
  } else {
    rules.push({ column: 'tenant_id', operator: '=', value: tenantValue, source: 'user.tenantId' });
  }

  for (const key of RULE_KEYS) {
    for (const rule of policy[key] || []) {
      if (!rule || lower(rule.table) !== lower(table)) continue;
      const column = rule.field || rule.column;
      const operator = upper(rule.operator || '=');
      if (!column) { problems.push(`A ${key} entry for ${table} has no field.`); continue; }
      if (operator === 'IN') {
        if (!Array.isArray(rule.value) || !rule.value.length) { problems.push(`${key} ${table}.${column} IN needs a non-empty list.`); continue; }
      } else if (!SCALAR_OPERATORS.has(operator) || (typeof rule.value !== 'number' && typeof rule.value !== 'string')) {
        problems.push(`${key} ${table}.${column} ${operator} cannot be enforced on a write.`);
        continue;
      }
      if (lower(column) === 'tenant_id' && operator === '=' && tenantValue !== null && !sameValue(rule.value, tenantValue)) {
        problems.push(`Policy tenant rule (${rule.value}) does not match the user's tenant (${tenantValue}).`);
        continue;
      }
      const candidate = { column: String(column), operator, value: rule.value, source: key };
      if (!rules.some((r) => lower(r.column) === lower(candidate.column) && r.operator === candidate.operator
          && JSON.stringify(r.value).toLowerCase() === JSON.stringify(candidate.value).toLowerCase())) {
        rules.push(candidate);
      }
    }
  }
  return { rules, problems };
}

/**
 * AND the scope rules into an UPDATE/DELETE, or force them into every INSERT row.
 * Mutates `ast`. Idempotent: rules already present are not added twice.
 */
function applyScope(ast, operation, rules) {
  const added = [];
  if (operation === 'INSERT') {
    const columns = ast.columns;
    if (!Array.isArray(columns) || !columns.length) {
      return { error: 'INSERT must list its columns explicitly so tenant scope can be enforced.', reason: 'INSERT_COLUMNS_REQUIRED' };
    }
    const rows = ast.values.values;
    for (const rule of rules) {
      if (rule.operator !== '=') {
        return { error: `Row rule ${ruleText(rule)} cannot be enforced on inserted rows.`, reason: 'ROW_RULE_UNENFORCEABLE' };
      }
      const index = columns.findIndex((c) => lower(typeof c === 'string' ? c : columnOf({ column: c })) === lower(rule.column));
      if (index >= 0) {
        const bad = rows.findIndex((row) => !sameValue(constEval(row.value[index]), rule.value));
        if (bad >= 0) {
          return { error: `Row ${bad + 1} sets ${rule.column} to ${exprText(rows[bad].value[index])}; your scope requires ${ruleText(rule)}.`, reason: 'ROW_SCOPE_VIOLATION' };
        }
      } else {
        columns.push(rule.column);
        for (const row of rows) row.value.push(literalNode(rule.value));
        added.push(ruleText(rule));
      }
    }
    return { added };
  }

  // `a OR b AND tenant_id = 1` would scope only b, so an OR/XOR at the top of
  // the original WHERE is wrapped in parentheses before anything is ANDed on.
  let where = ast.where;
  if (where && where.type === 'binary_expr' && ['OR', '||', 'XOR'].includes(upper(where.operator))) {
    where = { ...where, parentheses: true };
  }
  for (const rule of rules) {
    if (where && hasConjunct(where, rule)) continue;
    const condition = ruleCondition(rule);
    where = where ? { type: 'binary_expr', operator: 'AND', left: where, right: condition } : condition;
    added.push(ruleText(rule));
  }
  ast.where = where;
  return { added };
}

function writtenColumns(ast, operation) {
  if (operation === 'UPDATE') return (ast.set || []).map((s) => String(s.column));
  if (operation === 'INSERT') return (ast.columns || []).map((c) => (typeof c === 'string' ? c : columnOf({ column: c })));
  return [];
}

function requestedChanges(ast, operation) {
  if (operation === 'UPDATE') {
    return { type: 'SET', assignments: (ast.set || []).map((s) => ({
      column: String(s.column), value: exprText(s.value), constant: constEval(s.value) !== undefined
    })) };
  }
  if (operation === 'INSERT') {
    const columns = writtenColumns(ast, operation);
    return { type: 'VALUES', columns, rows: ast.values.values.map((row) => row.value.map(exprText)) };
  }
  return { type: 'DELETE' };
}

/** Values in SET / VALUES must be constants, constant date functions, or (UPDATE only) same-row expressions. */
function valueProblems(ast, operation) {
  const nodes = operation === 'UPDATE' ? (ast.set || []).map((s) => s.value)
    : operation === 'INSERT' ? ast.values.values.flatMap((row) => row.value) : [];
  for (const node of nodes) {
    if (constEval(node) !== undefined) continue;
    for (const inner of walk(node)) {
      if (inner.type === 'column_ref' && operation === 'INSERT') return 'INSERT values must be literals.';
      if (inner.type === 'function') {
        const parts = Array.isArray(inner.name?.name) ? inner.name.name : [inner.name];
        const name = upper(parts.map((p) => (p && p.value !== undefined ? p.value : p)).filter(Boolean).pop());
        if (!CONSTANT_FUNCTIONS.has(name)) return `Function ${name || '(unknown)'} is not allowed in written values.`;
      }
      if (inner.type === 'aggr_func') return 'Aggregates are not allowed in written values.';
    }
  }
  return null;
}

/**
 * Checks a write request. `policy` is the effective policy (valueFrom already
 * resolved against `user`). Returns the checks, and the scoped SQL when they pass.
 */
function checkWritePermission({ sql, user, policy, config = approvalConfig, dbName = databaseName() }) {
  const checks = [];
  const result = (extra = {}) => ({
    passed: checks.every((c) => c.passed) && Boolean(extra.finalSql),
    checks,
    ...extra
  });
  const text = String(sql || '').trim().replace(/;+\s*$/, '');

  // 1. SQL safety -------------------------------------------------------------
  const safety = validate(text, true);
  if (!safety.safe) {
    checks.push(check('SQL safety (AST) check', false,
      safety.violations.map((v) => `${v.type}: ${v.detail}`).join('; '), 'SECURITY_LAYER_REJECTED',
      { violations: safety.violations.map((v) => ({ type: v.type, detail: v.detail })) }));
    return result({ operation: safety.statementType });
  }
  const operation = safety.statementType;
  if (!WRITE_OPERATIONS.has(operation)) {
    checks.push(check('SQL safety (AST) check', false,
      `${operation} is not a data modification. Use the read pipeline for SELECT queries.`, 'NOT_A_WRITE'));
    return result({ operation });
  }
  const { ast } = parse(text);
  let target;
  try {
    target = describeWrite(ast);
  } catch (error) {
    if (!(error instanceof WriteProtocolError)) throw error;
    checks.push(check('SQL safety (AST) check', false, error.message, error.code.toUpperCase()));
    return result({ operation });
  }
  const shapeProblem = ast.on_duplicate_update ? 'INSERT ... ON DUPLICATE KEY UPDATE can change rows outside the preview.'
    : [...walk(ast.where), ...walk(ast.set), ...walk(ast.values)].some((n) => n.type === 'select' || n.ast) ? 'Subqueries are not allowed in a data modification.'
      : target.db ? 'Writes must target the configured database; schema-qualified tables are not allowed.'
        : valueProblems(ast, operation);
  if (shapeProblem) {
    checks.push(check('SQL safety (AST) check', false, shapeProblem, 'UNSUPPORTED_WRITE_SHAPE'));
    return result({ operation, table: target.table });
  }
  const table = lower(target.table);
  checks.push(check('SQL safety (AST) check', true,
    `${operation} on a single table passed SQL safety validation (no stacked statements, tautologies, comments, subqueries or unbounded writes).`));

  // 2. Operation permission --------------------------------------------------
  const allowedOperations = Array.isArray(policy.allowedOperations) ? policy.allowedOperations.map(upper) : ['SELECT'];
  const role = upper(user.role);
  if (!allowedOperations.includes(operation)) {
    checks.push(check('Operation permission', false,
      `Role ${role || '(none)'} may run ${allowedOperations.join(', ') || 'nothing'} under policy ${policy.policyId || '(unnamed)'}; ${operation} is not permitted.`,
      'OPERATION_NOT_ALLOWED'));
    return result({ operation, table });
  }
  checks.push(check('Operation permission', true, `${operation} is listed in allowedOperations for role ${role}.`));

  // 3. Approval route --------------------------------------------------------
  const approverRole = approverRoleFor(role, config);
  if (roleLevel(role, config) === null || !approverRole) {
    checks.push(check('Approval route', false,
      `Role ${role || '(none)'} is not in the approval hierarchy (${Object.keys(config.roleLevels).join(', ')}).`, 'ROLE_NOT_IN_HIERARCHY'));
    return result({ operation, table });
  }
  checks.push(check('Approval route', true,
    `After you confirm the simulation, a ${approverRole} in tenant ${user.tenantId} must approve this ${operation}${approverRole === role ? ' (a different user than you)' : ''}.`));

  // 4. Table & column access -------------------------------------------------
  const accessProblems = [];
  const allowedTables = new Set((policy.allowedTables || []).map(lower));
  if (!allowedTables.has(table)) accessProblems.push(`${table} is not in the policy allowedTables.`);
  if (Array.isArray(policy.writableTables) && !policy.writableTables.map(lower).includes(table)) {
    accessProblems.push(`${table} is not in the policy writableTables.`);
  }
  let allowlist;
  try {
    allowlist = buildPolicyAllowlist(policy, dbName);
  } catch (error) {
    accessProblems.push(error.message);
  }
  if (allowlist) {
    const access = validate(text, true, { allowlist });
    for (const v of access.violations) {
      if (v.type === 'table_not_allowed' || v.type === 'column_not_allowed') accessProblems.push(v.detail);
    }
  }
  const written = writtenColumns(ast, operation).map(lower);
  if (Array.isArray(policy.writableColumns)) {
    const writable = new Set(policy.writableColumns.map(lower));
    for (const column of written) {
      if (!writable.has(`${table}.${column}`)) accessProblems.push(`${table}.${column} is not in the policy writableColumns.`);
    }
  }
  const schemaColumns = tableColumns(table, dbName);
  const { rules, problems: scopeProblems } = scopeRules(table, policy, user);
  if (operation === 'UPDATE') {
    for (const rule of rules) {
      if (written.includes(lower(rule.column))) accessProblems.push(`UPDATE cannot change the scoping column ${rule.column}.`);
    }
  }
  if (accessProblems.length) {
    checks.push(check('Table & column access', false, [...new Set(accessProblems)].join(' '), 'POLICY_ACCESS_DENIED'));
    return result({ operation, table });
  }
  checks.push(check('Table & column access', true,
    `${table} is allowed; ${written.length ? `written column(s) ${written.join(', ')} are permitted` : 'no column is written'} and no denied column is referenced.`));

  // 5. Tenant & row scope ----------------------------------------------------
  if (!schemaColumns || !schemaColumns.includes('tenant_id')) {
    checks.push(check('Tenant & row scope', false,
      `${table} has no tenant_id column. Shared reference data affects every tenant and cannot be changed through this workflow.`,
      'SHARED_TABLE_WRITE'));
    return result({ operation, table });
  }
  if (scopeProblems.length) {
    checks.push(check('Tenant & row scope', false, scopeProblems.join(' '), 'SCOPE_NOT_ENFORCEABLE'));
    return result({ operation, table });
  }
  const scoped = applyScope(ast, operation, rules);
  if (scoped.error) {
    checks.push(check('Tenant & row scope', false, scoped.error, scoped.reason));
    return result({ operation, table });
  }
  const finalSql = toSql(ast);
  checks.push(check('Tenant & row scope', true,
    scoped.added.length
      ? `Scope enforced by the gateway: ${scoped.added.join(' AND ')}.`
      : `The statement already carries every required scope condition (${rules.map(ruleText).join(' AND ')}).`,
    null, { conditions: rules.map(ruleText), added: scoped.added }));

  // 6. Final verification ----------------------------------------------------
  const finalSafety = validate(finalSql, true, { allowlist });
  const again = parse(finalSql).ast;
  const rescoped = applyScope(again, operation, rules);
  const stable = !rescoped.error && rescoped.added.length === 0 && toSql(again) === finalSql;
  if (!finalSafety.safe || !stable) {
    checks.push(check('Final SQL verification', false,
      !finalSafety.safe ? finalSafety.violations.map((v) => `${v.type}: ${v.detail}`).join('; ') : 'Scoping the final SQL again changed it, so its scope cannot be verified.',
      'FINAL_VERIFICATION_FAILED'));
    return result({ operation, table });
  }
  checks.push(check('Final SQL verification', true, 'The scoped statement passed SQL safety and policy validation again and carries every scope condition.'));

  return result({
    operation,
    table,
    finalSql,
    originalSql: text,
    approverRole,
    scopeConditions: rules.map(ruleText),
    requestedChanges: requestedChanges(parse(finalSql).ast, operation),
    writtenColumns: written
  });
}

module.exports = {
  checkWritePermission,
  approverRoleFor,
  roleLevel,
  approvalConfig,
  WRITE_OPERATIONS
};
