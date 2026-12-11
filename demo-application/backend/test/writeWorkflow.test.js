process.env.MYSQL_DATABASE = 'enterprise_hrms_alpha';
delete process.env.FPE_KEY;

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { once } = require('node:events');
const { detectWriteIntent } = require('../src/services/writeIntent');
const { checkWritePermission } = require('../src/services/writeGuard');
const { createWriteWorkflow } = require('../src/services/writeWorkflow');
const { createSystemStore } = require('../src/services/systemStore');
const { resolvePolicyValues } = require('../src/utils/resolvePolicyValues');
const { createApp } = require('../src/index');

const requester = { userId: 'emp-7', role: 'EMPLOYEE', tenantId: 101, departmentId: 10 };
const manager = { userId: 'mgr-2', role: 'MANAGER', tenantId: 101 };
const admin = { userId: 'adm-1', role: 'ADMIN', tenantId: 101 };
const policyTemplate = {
  policyId: 'write-test',
  allowedOperations: ['SELECT', 'UPDATE', 'DELETE', 'INSERT'],
  allowedTables: ['employees', 'departments', 'countries'],
  deniedColumns: ['employees.national_id_number', 'employees.date_of_birth'],
  rowRules: [
    { table: 'employees', field: 'tenant_id', operator: '=', valueFrom: 'tenantId' },
    { table: 'employees', field: 'department_id', operator: '=', valueFrom: 'departmentId' }
  ]
};
const policy = resolvePolicyValues(policyTemplate, requester);
const UPDATE_SQL = "UPDATE employees SET employment_status = 'RESIGNED' WHERE employee_id = 100003";
const SCOPED_UPDATE = "UPDATE `employees` SET `employment_status` = 'RESIGNED' WHERE `employee_id` = 100003 AND `tenant_id` = 101 AND `department_id` = 10";

function fakeEngine({ affectedRows = 1, changedRows = affectedRows, drift = null, fail = null } = {}) {
  const calls = { simulate: [], execute: [] };
  const before = [{ employee_id: 100003, tenant_id: 101, department_id: 10, first_name: 'Shalini',
    employment_status: 'ACTIVE', national_id_number: '901234567V', work_email: 'shalini@example.com' }];
  const after = [{ ...before[0], employment_status: 'RESIGNED' }];
  const outcome = () => ({ operation: 'UPDATE', table: 'employees', affectedRows, changedRows,
    primaryKey: ['employee_id'], before: affectedRows ? before : [], after: affectedRows ? after : [], beforeHash: 'hash-1' });
  return {
    calls,
    async simulate(sql) { calls.simulate.push(sql); return { ...outcome(), committed: false }; },
    async execute(sql, expected) {
      calls.execute.push({ sql, expected });
      if (fail) throw Object.assign(new Error(fail), { code: 'ER_LOCK_WAIT_TIMEOUT' });
      return drift ? { ...outcome(), committed: false, drift } : { ...outcome(), committed: true };
    }
  };
}

function setup(engineOptions) {
  const store = createSystemStore({ filename: ':memory:' });
  const engine = fakeEngine(engineOptions);
  return { store, engine, workflow: createWriteWorkflow({ store, engine }) };
}

async function submitted(workflow) {
  const sim = await workflow.simulate({ sql: UPDATE_SQL, question: 'Set employee 100003 to resigned', generatedSql: UPDATE_SQL, user: requester, policy });
  assert.equal(sim.status, 'SIMULATED', JSON.stringify(sim.checks));
  return workflow.confirm({ simulationId: sim.simulationId, user: requester, policy });
}

test('write intent detection', () => {
  for (const [question, operation] of [
    ['update user age to 50 where the empid=3', 'UPDATE'],
    ['Please change the work email of employee 100003', 'UPDATE'],
    ['Can you delete the leave request 55?', 'DELETE'],
    ['Add a new department called Research', 'INSERT'],
    ['I want to remove employee 9 from team 2', 'DELETE']
  ]) {
    const intent = detectWriteIntent(question);
    assert.equal(intent.isWrite, true, question);
    assert.equal(intent.operation, operation, question);
  }
  for (const question of ['How many employees were updated last month?', 'Show deleted records', 'Create a chart of hires per month', 'List employees']) {
    assert.equal(detectWriteIntent(question).isWrite, false, question);
  }
});

test('permission guard scopes writes and blocks unsafe or unauthorized ones', () => {
  const ok = checkWritePermission({ sql: UPDATE_SQL, user: requester, policy });
  assert.equal(ok.passed, true);
  assert.equal(ok.finalSql, SCOPED_UPDATE);
  assert.equal(ok.approverRole, 'MANAGER');

  const orSql = "UPDATE employees SET employment_status = 'X' WHERE employee_id = 1 OR employee_id = 2";
  assert.match(checkWritePermission({ sql: orSql, user: requester, policy }).finalSql, /WHERE \(`employee_id` = 1 OR `employee_id` = 2\) AND `tenant_id` = 101/);

  const blocked = (sql, reason, p = policy) => {
    const result = checkWritePermission({ sql, user: requester, policy: p });
    assert.equal(result.passed, false, sql);
    assert.equal(result.checks.find((c) => !c.passed).reason, reason, sql);
  };
  blocked(UPDATE_SQL, 'OPERATION_NOT_ALLOWED', { ...policy, allowedOperations: ['SELECT'] });
  blocked("UPDATE employees SET national_id_number = '1' WHERE employee_id = 3", 'POLICY_ACCESS_DENIED');
  blocked('UPDATE employees SET tenant_id = 102 WHERE employee_id = 3', 'POLICY_ACCESS_DENIED');
  blocked("UPDATE countries SET country_name = 'x' WHERE country_code = 'LK'", 'SHARED_TABLE_WRITE');
  blocked("INSERT INTO departments (department_code, tenant_id) VALUES ('X', 102)", 'ROW_SCOPE_VIOLATION');
  blocked("UPDATE employees SET first_name = 'A' WHERE 1 = 1", 'SECURITY_LAYER_REJECTED');
  blocked('DELETE FROM employees', 'SECURITY_LAYER_REJECTED');
  blocked('SELECT first_name FROM employees', 'NOT_A_WRITE');
  blocked("UPDATE employees SET first_name = 'A' WHERE employee_id IN (SELECT employee_id FROM employees)", 'UNSUPPORTED_WRITE_SHAPE');
});

test('unknown roles have no approval route', () => {
  const result = checkWritePermission({ sql: UPDATE_SQL, user: { ...requester, role: 'INTERN' }, policy });
  assert.equal(result.checks.find((c) => !c.passed).reason, 'ROLE_NOT_IN_HIERARCHY');
});

test('simulate -> confirm -> approve -> execute -> notify', async () => {
  const { workflow, engine, store } = setup();
  const sim = await workflow.simulate({ sql: UPDATE_SQL, question: 'Set employee 100003 to resigned', user: requester, policy });
  assert.equal(sim.status, 'SIMULATED');
  assert.deepEqual(engine.calls.simulate, [SCOPED_UPDATE]);
  assert.equal(sim.preview.affectedRows, 1);
  assert.ok(!sim.preview.columns.includes('national_id_number'), 'denied columns are removed from the preview');
  assert.deepEqual(sim.preview.rows[0].changed, ['employment_status']);
  assert.deepEqual(sim.preview.revealedColumns, ['employment_status'], 'the literal the requester typed is shown unmasked');
  assert.equal(sim.preview.rows[0].after[sim.preview.columns.indexOf('employment_status')], 'RESIGNED');
  assert.equal(store.listForTenant(101, ['PENDING']).length, 0, 'nothing is saved before the requester confirms');

  const request = workflow.confirm({ simulationId: sim.simulationId, user: requester, policy });
  assert.equal(request.status, 'PENDING');
  assert.equal(request.requesterStatus, 'pending');
  assert.equal(request.nlQuery, 'Set employee 100003 to resigned');
  assert.equal(request.finalSql, SCOPED_UPDATE);
  assert.equal(request.approverRole, 'MANAGER');
  assert.throws(() => workflow.confirm({ simulationId: sim.simulationId, user: requester, policy }), { code: 'SIMULATION_UNAVAILABLE' });

  assert.equal(workflow.approvalQueue(manager).pending.length, 1);
  assert.equal(workflow.approvalQueue(admin).pending.length, 1, 'higher roles can approve too');
  assert.equal(workflow.approvalQueue({ ...manager, tenantId: 102 }).pending.length, 0, 'other tenants never see it');
  assert.equal(workflow.approvalQueue({ userId: 'emp-8', role: 'EMPLOYEE', tenantId: 101 }).pending.length, 0);
  await assert.rejects(workflow.approve({ id: request.id, approver: { userId: 'emp-8', role: 'EMPLOYEE', tenantId: 101 } }), { code: 'NOT_AUTHORIZED_TO_REVIEW' });
  await assert.rejects(workflow.approve({ id: request.id, approver: { ...requester, role: 'MANAGER' } }), { code: 'NOT_AUTHORIZED_TO_REVIEW' });
  assert.equal(engine.calls.execute.length, 0);

  const done = await workflow.approve({ id: request.id, approver: manager, comment: 'ok' });
  assert.equal(done.status, 'EXECUTED');
  assert.equal(done.requesterStatus, 'done');
  assert.deepEqual(engine.calls.execute, [{ sql: SCOPED_UPDATE, expected: { affectedRows: 1, beforeHash: 'hash-1' } }]);
  assert.deepEqual(done.events.map((e) => e.event), ['SIMULATED', 'CONFIRMED_BY_REQUESTER', 'ROUTED_FOR_APPROVAL', 'APPROVED', 'EXECUTED']);
  await assert.rejects(workflow.approve({ id: request.id, approver: admin }), { code: 'INVALID_STATE' });

  const mine = workflow.myRequests(requester);
  assert.equal(mine.requests[0].requesterStatus, 'done');
  assert.deepEqual(mine.notifications.map((n) => n.status), ['done', 'pending']);
  assert.equal(workflow.markRead(requester, mine.notifications.map((n) => n.id)).updated, 2);
});

test('rejection notifies the requester and never executes', async () => {
  const { workflow, engine } = setup();
  const request = await submitted(workflow);
  const rejected = workflow.reject({ id: request.id, approver: manager, reason: 'Wrong employee' });
  assert.equal(rejected.requesterStatus, 'rejected');
  assert.equal(rejected.reviewComment, 'Wrong employee');
  assert.equal(engine.calls.execute.length, 0);
  assert.match(workflow.myRequests(requester).notifications[0].message, /rejected by mgr-2: Wrong employee/);
});

test('drift between simulation and approval fails the request without committing', async () => {
  const { workflow } = setup({ drift: '2 row(s) would now change; 1 were approved.' });
  const request = await submitted(workflow);
  const result = await workflow.approve({ id: request.id, approver: manager });
  assert.equal(result.status, 'FAILED');
  assert.equal(result.execution.committed, false);
  assert.equal(workflow.myRequests(requester).notifications[0].status, 'failed');
});

test('database errors at execution fail the request', async () => {
  const { workflow } = setup({ fail: 'Lock wait timeout exceeded' });
  const request = await submitted(workflow);
  const result = await workflow.approve({ id: request.id, approver: manager });
  assert.equal(result.status, 'FAILED');
  assert.match(result.execution.error, /Lock wait/);
});

test('blocked and no-op writes are never simulated or saved', async () => {
  const { workflow, engine } = setup({ affectedRows: 0 });
  const blocked = await workflow.simulate({ sql: UPDATE_SQL, user: requester, policy: { ...policy, allowedOperations: ['SELECT'] } });
  assert.equal(blocked.status, 'BLOCKED');
  assert.equal(engine.calls.simulate.length, 0);
  const noop = await workflow.simulate({ sql: UPDATE_SQL, user: requester, policy });
  assert.equal(noop.status, 'BLOCKED');
  assert.equal(noop.checks.at(-1).reason, 'NO_ROWS_AFFECTED');
  assert.equal(noop.simulationId, undefined);
});

test('an UPDATE that matches rows but changes no value is refused', async () => {
  const { workflow } = setup({ affectedRows: 1, changedRows: 0 });
  const result = await workflow.simulate({ sql: UPDATE_SQL, user: requester, policy });
  assert.equal(result.status, 'BLOCKED');
  assert.equal(result.checks.at(-1).reason, 'NO_VALUES_CHANGED');
});

test('answering no discards the simulation', async () => {
  const { workflow, store } = setup();
  const sim = await workflow.simulate({ sql: UPDATE_SQL, user: requester, policy });
  assert.deepEqual(workflow.discard({ simulationId: sim.simulationId, user: requester, policy }).discarded, true);
  assert.throws(() => workflow.confirm({ simulationId: sim.simulationId, user: requester, policy }), { code: 'SIMULATION_UNAVAILABLE' });
  assert.equal(store.listForTenant(101, ['PENDING']).length, 0);
});

test('a simulation can only be confirmed by the same user and policy', async () => {
  const { workflow } = setup();
  const sim = await workflow.simulate({ sql: UPDATE_SQL, user: requester, policy });
  assert.throws(() => workflow.confirm({ simulationId: sim.simulationId, user: { ...requester, userId: 'emp-9' }, policy }), { code: 'SIMULATION_UNAVAILABLE' });
});

test('HTTP routes drive the whole workflow', async (t) => {
  const { workflow } = setup();
  const server = createApp({ writeWorkflow: workflow }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const post = (path, body) => new Promise((resolve, reject) => {
    const request = http.request({ host: '127.0.0.1', port: server.address().port, path, method: 'POST',
      headers: { 'Content-Type': 'application/json' } }, (response) => {
      let text = '';
      response.setEncoding('utf8');
      response.on('data', (chunk) => { text += chunk; });
      response.on('end', () => resolve({ status: response.statusCode, body: JSON.parse(text) }));
    });
    request.on('error', reject);
    request.end(JSON.stringify(body));
  });

  const intent = await post('/api/write/intent', { question: 'update user age to 50 where the empid=3' });
  assert.equal(intent.body.operation, 'UPDATE');

  // /api/generate-sql sends write questions to the write translator.
  t.mock.method(global, 'fetch', async (url, options) => {
    assert.match(String(url), /translate-write$/);
    assert.equal(JSON.parse(options.body).operation, 'UPDATE');
    return { ok: true, status: 200, json: async () => ({ status: 'SUCCESS', predicted_sql: UPDATE_SQL, metadata: {} }) };
  });
  const generated = await post('/api/generate-sql', { question: 'Set employee 100003 to resigned', user: requester, policy: policyTemplate });
  assert.equal(generated.status, 200);
  assert.equal(generated.body.mode, 'WRITE');
  assert.equal(generated.body.sql, UPDATE_SQL);

  const sim = await post('/api/write/simulate', { sql: UPDATE_SQL, question: 'Set employee 100003 to resigned', user: requester, policy: policyTemplate });
  assert.equal(sim.body.status, 'SIMULATED');
  const notConfirmed = await post('/api/write/requests', { simulationId: sim.body.simulationId, user: requester, policy: policyTemplate });
  assert.equal(notConfirmed.status, 400);
  const saved = await post('/api/write/requests', { simulationId: sim.body.simulationId, confirmed: true, user: requester, policy: policyTemplate });
  assert.equal(saved.status, 201);

  const queue = await post('/api/write/approvals', { user: manager });
  assert.equal(queue.body.pending[0].id, saved.body.id);
  const noReason = await post(`/api/write/requests/${saved.body.id}/reject`, { user: manager });
  assert.equal(noReason.status, 400);
  const selfApproval = await post(`/api/write/requests/${saved.body.id}/approve`, { user: { ...requester, role: 'MANAGER' } });
  assert.equal(selfApproval.status, 403);
  const approved = await post(`/api/write/requests/${saved.body.id}/approve`, { user: manager, comment: 'Confirmed with HR' });
  assert.equal(approved.body.requesterStatus, 'done');
  const mine = await post('/api/write/my-requests', { user: requester });
  assert.equal(mine.body.requests[0].status, 'EXECUTED');
});
