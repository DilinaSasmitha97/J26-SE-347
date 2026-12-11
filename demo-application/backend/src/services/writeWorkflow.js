'use strict';

/**
 * Data modification workflow.
 *
 *   simulate   permission checks (writeGuard) -> run the scoped write in a
 *              rolled-back transaction -> masked before/after rows for the requester
 *   confirm    requester answers "Is this what you expected?" with yes: the request,
 *              NL query and SQL are saved to the system DB as PENDING and routed
 *              to the approver role
 *   discard    requester answers no: the simulation is dropped, nothing is saved
 *   approve    a higher role in the same tenant approves: the stored SQL is verified
 *              again and executed in a transaction that commits only if it still
 *              affects exactly the rows that were simulated
 *   reject     the approver declines, with a reason
 *
 * Every step is written to the request's audit log, and the requester gets a
 * notification when the request is executed (done), rejected, fails or expires.
 *
 *   PENDING -> EXECUTING -> EXECUTED
 *      |           +-------> FAILED
 *      +-> REJECTED / EXPIRED
 */

const crypto = require('crypto');
const { classifyColumns, mask } = require('security-validation-layer');
const { checkWritePermission, approverRoleFor, roleLevel, approvalConfig } = require('./writeGuard');
const { piiSchemas, maskingPolicy, databaseName, createFpe } = require('./secureQueryService');

const STATUS = Object.freeze({
  PENDING: 'PENDING', EXECUTING: 'EXECUTING', EXECUTED: 'EXECUTED',
  REJECTED: 'REJECTED', FAILED: 'FAILED', EXPIRED: 'EXPIRED'
});

// What the requester sees: done / pending / rejected (plus failed and expired).
const REQUESTER_STATUS = {
  PENDING: 'pending', EXECUTING: 'pending', EXECUTED: 'done',
  REJECTED: 'rejected', FAILED: 'failed', EXPIRED: 'expired'
};

class WriteWorkflowError extends Error {
  constructor(code, message, status = 400, extra = {}) {
    super(message);
    this.name = 'WriteWorkflowError';
    this.code = code;
    this.status = status;
    Object.assign(this, extra);
  }
}

const sha256 = (text) => crypto.createHash('sha256').update(text, 'utf8').digest('hex');
const fingerprint = (user, policy) => sha256(JSON.stringify({ user, policy }));
const quoteIdent = (name) => '`' + String(name).replace(/`/g, '``') + '`';
const upper = (value) => String(value ?? '').trim().toUpperCase();

function cell(value) {
  if (value === undefined) return null;
  if (Buffer.isBuffer(value)) return `<binary ${value.length} bytes>`;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'bigint') return value.toString();
  return value;
}

/**
 * Masked, policy-filtered before/after rows for display and storage. Columns the
 * requester's policy denies are removed; PII is masked for the requester's role
 * with the same rules as read results. Which columns changed is computed on the
 * raw values first, so the diff stays visible even where values are masked.
 */
/** Columns whose new value is a literal the requester typed; showing it reveals nothing new. */
function revealedColumns(requestedChanges) {
  if (!requestedChanges) return [];
  if (requestedChanges.type === 'SET') return requestedChanges.assignments.filter((a) => a.constant).map((a) => a.column.toLowerCase());
  if (requestedChanges.type === 'VALUES') return requestedChanges.columns.map((c) => String(c).toLowerCase());
  return [];
}

function presentImage(outcome, policy, user, { reveal = [] } = {}) {
  const table = String(outcome.table).toLowerCase();
  const pk = outcome.primaryKey || [];
  const denied = new Set((policy.deniedColumns || []).map((c) => String(c).toLowerCase()));
  const columns = [];
  for (const row of [...outcome.before, ...outcome.after]) {
    for (const key of Object.keys(row)) if (!columns.includes(key)) columns.push(key);
  }
  const visible = columns.filter((c) => !denied.has(`${table}.${c.toLowerCase()}`));
  const hidden = columns.filter((c) => !visible.includes(c));
  const keyOf = (row) => (pk.length ? pk.map((c) => cell(row[c])).join(' / ') : null);
  const matrix = (rows) => rows.map((row) => visible.map((c) => cell(row[c])));

  const resultShape = (rows) => ({ columns: visible.map((name) => ({ name, sourceTable: table, sourceColumn: name })), rows });
  const sql = visible.length ? `SELECT ${visible.map(quoteIdent).join(', ')} FROM ${quoteIdent(table)}` : null;
  const classification = visible.length
    ? classifyColumns(resultShape([...matrix(outcome.before), ...matrix(outcome.after)]),
      { sql, piiSchema: piiSchemas[databaseName()] || {} })
    : [];
  const maskOptions = { role: upper(user.role || maskingPolicy.defaultRole), policy: maskingPolicy, fpe: createFpe() };
  const before = mask(resultShape(matrix(outcome.before)), classification, maskOptions);
  const after = mask(resultShape(matrix(outcome.after)), classification, maskOptions);
  // The requester's own literal inputs are shown as typed so they can confirm them.
  const revealed = visible.filter((c) => reveal.includes(c.toLowerCase()));
  for (const column of revealed) {
    const index = visible.indexOf(column);
    outcome.after.forEach((raw, i) => { after.rows[i][index] = cell(raw[column]); });
  }

  const afterByKey = new Map(outcome.after.map((row, i) => [keyOf(row), i]));
  let rows;
  if (outcome.operation === 'UPDATE') {
    rows = outcome.before.map((raw, i) => {
      const j = pk.length ? afterByKey.get(keyOf(raw)) : undefined;
      const rawAfter = j === undefined ? null : outcome.after[j];
      return {
        key: keyOf(raw),
        before: before.rows[i],
        after: j === undefined ? null : after.rows[j],
        changed: rawAfter ? visible.filter((c) => JSON.stringify(cell(raw[c])) !== JSON.stringify(cell(rawAfter[c]))) : []
      };
    });
  } else if (outcome.operation === 'DELETE') {
    rows = outcome.before.map((raw, i) => ({ key: keyOf(raw), before: before.rows[i], after: null, changed: [] }));
  } else {
    rows = outcome.after.map((raw, i) => ({ key: keyOf(raw), before: null, after: after.rows[i], changed: visible }));
  }

  return {
    operation: outcome.operation,
    table,
    affectedRows: outcome.affectedRows,
    changedRows: outcome.changedRows,
    primaryKey: pk,
    columns: visible,
    hiddenColumns: hidden,
    revealedColumns: revealed,
    rows,
    masking: {
      role: maskOptions.role,
      maskedCells: before.masking.maskedCells + after.masking.maskedCells,
      columns: before.masking.columns
    }
  };
}

function createWriteWorkflow({
  store,
  engine,
  config = approvalConfig,
  guard = checkWritePermission,
  present = presentImage,
  now = Date.now
} = {}) {
  const simulations = new Map();
  const simulationTtlMs = (config.simulationTtlMinutes || 15) * 60 * 1000;
  const requestTtlMs = (config.requestTtlHours || 72) * 60 * 60 * 1000;
  const maxAffectedRows = config.maxAffectedRows || 50;
  const iso = (ms = now()) => new Date(ms).toISOString();

  function pruneSimulations() {
    for (const [id, sim] of simulations) if (sim.expiresAt <= now()) simulations.delete(id);
  }

  function requireStore() {
    if (!store) throw new WriteWorkflowError('SYSTEM_DB_UNAVAILABLE', 'The system database is not available, so requests cannot be saved.', 503);
    return store;
  }

  function view(request, { withEvents = true } = {}) {
    if (!request) return null;
    return {
      id: request.id,
      status: request.status,
      requesterStatus: REQUESTER_STATUS[request.status] || 'pending',
      tenantId: request.tenantId,
      requesterId: request.requesterId,
      requesterRole: request.requesterRole,
      approverRole: request.approverRole,
      nlQuery: request.nlQuery,
      generatedSql: request.generatedSql,
      originalSql: request.originalSql,
      finalSql: request.finalSql,
      operation: request.operation,
      table: request.targetTable,
      affectedRows: request.affectedRows,
      preview: request.preview,
      checks: request.checks,
      reviewerId: request.reviewerId,
      reviewerRole: request.reviewerRole,
      reviewComment: request.reviewComment,
      execution: request.execution,
      createdAt: request.createdAt,
      updatedAt: request.updatedAt,
      expiresAt: request.expiresAt,
      reviewedAt: request.reviewedAt,
      executedAt: request.executedAt,
      ...(withEvents ? { events: store.events(request.id) } : {})
    };
  }

  /** Why `approver` may not decide `request`, or null when they may. */
  function approvalProblem(approver, request) {
    if (String(approver.tenantId) !== String(request.tenantId)) return 'This request belongs to another tenant.';
    if (approver.userId === request.requesterId) return 'Requesters cannot approve or reject their own data modification.';
    const level = roleLevel(approver.role, config);
    const needed = roleLevel(request.approverRole, config);
    if (level === null || needed === null || level < needed) {
      return `This request needs a ${request.approverRole} (or higher); your role is ${upper(approver.role) || 'unknown'}.`;
    }
    return null;
  }

  function expireStale(tenantId) {
    const db = requireStore();
    for (const request of db.listForTenant(tenantId, [STATUS.PENDING])) {
      if (Date.parse(request.expiresAt) > now()) continue;
      if (db.updateStatus(request.id, STATUS.PENDING, { status: STATUS.EXPIRED })) {
        db.addEvent(request.id, { event: 'EXPIRED', detail: { reason: `Not reviewed within ${config.requestTtlHours} hours.` } });
        db.notify({ tenantId, recipientId: request.requesterId, requestId: request.id, status: 'expired',
          message: `Your ${request.operation} on ${request.targetTable} expired before a ${request.approverRole} reviewed it.` });
      }
    }
  }

  // ---- 3-5: permission check, simulation, preview -------------------------
  async function simulate({ sql, question = null, generatedSql = null, user, policy }) {
    pruneSimulations();
    const permission = guard({ sql, user, policy, config });
    if (!permission.passed) {
      return { status: 'BLOCKED', message: 'The request was stopped by the permission checks. Nothing was run against the database.', ...permission };
    }

    let outcome;
    try {
      outcome = await engine.simulate(permission.finalSql);
    } catch (error) {
      return {
        status: 'SIMULATION_FAILED',
        message: 'The database rejected the statement during simulation. The transaction was rolled back.',
        ...permission,
        passed: false,
        checks: [...permission.checks, { label: 'Simulation (rolled back)', passed: false, status: 'FAIL',
          reason: error.code || 'SIMULATION_FAILED', message: error.message }]
      };
    }

    const affected = outcome.affectedRows;
    const limitProblem = affected === 0
      ? { reason: 'NO_ROWS_AFFECTED', message: 'The statement would not change any row. Check the WHERE clause or the values.' }
      : outcome.operation === 'UPDATE' && outcome.changedRows === 0
        ? { reason: 'NO_VALUES_CHANGED', message: `The ${affected} matching row(s) already have these values, so nothing would change.` }
        : affected > maxAffectedRows
        ? { reason: 'TOO_MANY_ROWS', message: `The statement would change ${affected} rows; the limit for one request is ${maxAffectedRows}.` }
        : null;
    const preview = present(outcome, policy, user, { reveal: revealedColumns(permission.requestedChanges) });
    const simulationCheck = limitProblem
      ? { label: 'Simulation (rolled back)', passed: false, status: 'FAIL', reason: limitProblem.reason, message: limitProblem.message }
      : { label: 'Simulation (rolled back)', passed: true, status: 'PASS', reason: null,
        message: `${affected} row(s) would be ${outcome.operation === 'INSERT' ? 'inserted' : outcome.operation === 'DELETE' ? 'deleted' : 'updated'}. The transaction was rolled back; nothing was changed.` };
    const checks = [...permission.checks, simulationCheck];
    if (limitProblem) {
      return { status: 'BLOCKED', message: limitProblem.message, ...permission, passed: false, checks, preview };
    }

    const simulationId = crypto.randomUUID();
    const expiresAt = now() + simulationTtlMs;
    simulations.set(simulationId, {
      fingerprint: fingerprint(user, policy),
      user, policy, question, generatedSql, permission, checks, preview,
      affectedRows: affected, beforeHash: outcome.beforeHash, expiresAt
    });
    return {
      status: 'SIMULATED',
      message: 'Simulation complete. Review the affected rows, then confirm whether this is what you expected.',
      ...permission,
      checks,
      preview,
      simulationId,
      expiresAt: iso(expiresAt)
    };
  }

  function takeSimulation(simulationId, user, policy) {
    pruneSimulations();
    const sim = simulations.get(simulationId);
    if (!sim || sim.fingerprint !== fingerprint(user, policy)) {
      throw new WriteWorkflowError('SIMULATION_UNAVAILABLE',
        'This simulation expired or belongs to a different user or policy. Simulate the request again.', 404);
    }
    simulations.delete(simulationId);
    return sim;
  }

  // ---- 6-7: requester confirms; save and route to the approver role --------
  function confirm({ simulationId, user, policy }) {
    const db = requireStore();
    const sim = takeSimulation(simulationId, user, policy);
    const { permission } = sim;
    const createdAt = iso();
    const request = {
      id: crypto.randomUUID(),
      tenantId: user.tenantId,
      requesterId: user.userId,
      requesterRole: upper(user.role),
      requester: user,
      policy,
      nlQuery: sim.question,
      generatedSql: sim.generatedSql,
      originalSql: permission.originalSql,
      finalSql: permission.finalSql,
      sqlHash: sha256(permission.finalSql),
      operation: permission.operation,
      targetTable: permission.table,
      affectedRows: sim.affectedRows,
      beforeHash: sim.beforeHash,
      preview: { ...sim.preview, requestedChanges: permission.requestedChanges || null, scopeConditions: permission.scopeConditions || [] },
      checks: sim.checks,
      approverRole: permission.approverRole || approverRoleFor(user.role, config),
      status: STATUS.PENDING,
      createdAt,
      expiresAt: iso(now() + requestTtlMs)
    };
    db.transaction(() => {
      db.insertRequest(request);
      db.addEvent(request.id, { actorId: user.userId, actorRole: request.requesterRole, event: 'SIMULATED',
        detail: { affectedRows: sim.affectedRows, checks: sim.checks.map((c) => `${c.label}: ${c.status}`) }, at: createdAt });
      db.addEvent(request.id, { actorId: user.userId, actorRole: request.requesterRole, event: 'CONFIRMED_BY_REQUESTER',
        detail: { answer: 'yes', question: 'Is this what you expected?' }, at: createdAt });
      db.addEvent(request.id, { event: 'ROUTED_FOR_APPROVAL', detail: { approverRole: request.approverRole }, at: createdAt });
      db.notify({ tenantId: request.tenantId, recipientId: request.requesterId, requestId: request.id, status: 'pending',
        message: `Your ${request.operation} on ${request.targetTable} (${request.affectedRows} row(s)) is waiting for ${request.approverRole} approval.`, at: createdAt });
    });
    return view(db.getRequest(request.id));
  }

  function discard({ simulationId, user, policy }) {
    takeSimulation(simulationId, user, policy);
    return { discarded: true, message: 'Simulation discarded. Nothing was saved or sent for approval.' };
  }

  // ---- 8: approver dashboard ------------------------------------------------
  function approvalQueue(approver) {
    const db = requireStore();
    expireStale(approver.tenantId);
    const level = roleLevel(approver.role, config);
    const pending = db.listForTenant(approver.tenantId, [STATUS.PENDING, STATUS.EXECUTING])
      .filter((request) => !approvalProblem(approver, request))
      .map((request) => view(request));
    const reviewed = db.listForTenant(approver.tenantId, [STATUS.EXECUTED, STATUS.REJECTED, STATUS.FAILED])
      .filter((request) => request.reviewerId === approver.userId)
      .slice(0, 20)
      .map((request) => view(request));
    return { canApprove: level !== null && Object.values(config.approverRoles).some((r) => roleLevel(r, config) <= level), pending, reviewed };
  }

  function loadForDecision(id, approver) {
    const db = requireStore();
    const request = db.getRequest(id);
    if (!request) throw new WriteWorkflowError('REQUEST_NOT_FOUND', 'No such data modification request.', 404);
    const problem = approvalProblem(approver, request);
    if (problem) throw new WriteWorkflowError('NOT_AUTHORIZED_TO_REVIEW', problem, 403);
    if (request.status === STATUS.PENDING && Date.parse(request.expiresAt) <= now()) {
      expireStale(request.tenantId);
      throw new WriteWorkflowError('REQUEST_EXPIRED', 'This request expired before it was reviewed.', 409, { request: view(db.getRequest(id)) });
    }
    if (request.status !== STATUS.PENDING) {
      throw new WriteWorkflowError('INVALID_STATE', `This request is already ${request.status.toLowerCase()}.`, 409, { request: view(request) });
    }
    return request;
  }

  function finish(request, approver, status, { event, detail, execution, message }) {
    const db = requireStore();
    const at = iso();
    db.transaction(() => {
      db.updateStatus(request.id, STATUS.EXECUTING, { status, execution, executedAt: status === STATUS.EXECUTED ? at : undefined });
      db.addEvent(request.id, { actorId: approver.userId, actorRole: upper(approver.role), event, detail, at });
      db.notify({ tenantId: request.tenantId, recipientId: request.requesterId, requestId: request.id,
        status: REQUESTER_STATUS[status], message, at });
    });
    return view(db.getRequest(request.id));
  }

  // ---- 9-10: approve -> execute -> log -> notify ------------------------------
  async function approve({ id, approver, comment = null }) {
    const db = requireStore();
    const request = loadForDecision(id, approver);
    const role = upper(approver.role);

    // Independent re-verification of the stored statement before anything runs.
    const recheck = guard({ sql: request.originalSql, user: request.requester, policy: request.policy, config });
    const verified = recheck.passed && recheck.finalSql === request.finalSql && sha256(request.finalSql) === request.sqlHash;

    if (!db.updateStatus(id, STATUS.PENDING, { status: STATUS.EXECUTING, reviewerId: approver.userId, reviewerRole: role,
      reviewComment: comment, reviewedAt: iso() })) {
      throw new WriteWorkflowError('INVALID_STATE', 'This request was decided by someone else a moment ago.', 409, { request: view(db.getRequest(id)) });
    }
    db.addEvent(id, { actorId: approver.userId, actorRole: role, event: 'APPROVED', detail: { comment } });

    const ctx = `${request.operation} on ${request.targetTable}`;
    if (!verified) {
      const failed = recheck.checks.find((c) => !c.passed);
      return finish(request, approver, STATUS.FAILED, {
        event: 'EXECUTION_REFUSED',
        detail: { reason: 'REVERIFICATION_FAILED', check: failed || null },
        execution: { committed: false, error: failed ? `${failed.label}: ${failed.message}` : 'The stored SQL no longer matches its verified form.', at: iso() },
        message: `Your ${ctx} was approved by ${approver.userId} but failed re-verification, so it was not executed.`
      });
    }

    let outcome;
    try {
      outcome = await engine.execute(request.finalSql, { affectedRows: request.affectedRows, beforeHash: request.beforeHash });
    } catch (error) {
      return finish(request, approver, STATUS.FAILED, {
        event: 'EXECUTION_FAILED',
        detail: { code: error.code || null, message: error.message },
        execution: { committed: false, error: error.message, code: error.code || null, at: iso() },
        message: `Your ${ctx} was approved by ${approver.userId} but the database rejected it; nothing was changed.`
      });
    }
    if (!outcome.committed) {
      return finish(request, approver, STATUS.FAILED, {
        event: 'EXECUTION_REFUSED',
        detail: { reason: 'PREVIEW_DRIFT', drift: outcome.drift, affectedRows: outcome.affectedRows },
        execution: { committed: false, drift: outcome.drift, affectedRows: outcome.affectedRows, at: iso() },
        message: `Your ${ctx} was approved but not executed: ${outcome.drift} Simulate it again to see the current data.`
      });
    }
    return finish(request, approver, STATUS.EXECUTED, {
      event: 'EXECUTED',
      detail: { affectedRows: outcome.affectedRows, changedRows: outcome.changedRows, sqlHash: request.sqlHash },
      execution: { committed: true, affectedRows: outcome.affectedRows, changedRows: outcome.changedRows, at: iso() },
      message: `Done: your ${ctx} was approved by ${approver.userId} and executed (${outcome.affectedRows} row(s)).`
    });
  }

  function reject({ id, approver, reason }) {
    const db = requireStore();
    const request = loadForDecision(id, approver);
    const role = upper(approver.role);
    const text = String(reason || '').trim() || 'Rejected by reviewer.';
    const at = iso();
    let changed = false;
    db.transaction(() => {
      changed = db.updateStatus(id, STATUS.PENDING, { status: STATUS.REJECTED, reviewerId: approver.userId, reviewerRole: role,
        reviewComment: text, reviewedAt: at });
      if (!changed) return;
      db.addEvent(id, { actorId: approver.userId, actorRole: role, event: 'REJECTED', detail: { reason: text }, at });
      db.notify({ tenantId: request.tenantId, recipientId: request.requesterId, requestId: id, status: 'rejected',
        message: `Your ${request.operation} on ${request.targetTable} was rejected by ${approver.userId}: ${text}`, at });
    });
    if (!changed) throw new WriteWorkflowError('INVALID_STATE', 'This request was decided by someone else a moment ago.', 409);
    return view(db.getRequest(id));
  }

  // ---- 10: requester status and notifications -------------------------------
  function myRequests(user) {
    const db = requireStore();
    expireStale(user.tenantId);
    return {
      requests: db.listByRequester(user.tenantId, user.userId).map((request) => view(request)),
      notifications: db.listNotifications(user.tenantId, user.userId)
    };
  }

  function getRequest(id, user) {
    const db = requireStore();
    const request = db.getRequest(id);
    if (!request || String(request.tenantId) !== String(user.tenantId)
        || (request.requesterId !== user.userId && approvalProblem(user, request))) {
      throw new WriteWorkflowError('REQUEST_NOT_FOUND', 'No such data modification request.', 404);
    }
    return view(request);
  }

  function markRead(user, ids) {
    return { updated: requireStore().markNotificationsRead(user.tenantId, user.userId, ids) };
  }

  return { simulate, confirm, discard, approvalQueue, approve, reject, myRequests, getRequest, markRead, STATUS };
}

module.exports = { createWriteWorkflow, presentImage, WriteWorkflowError, STATUS, REQUESTER_STATUS };
