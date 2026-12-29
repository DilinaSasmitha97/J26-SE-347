const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { once } = require('node:events');
const { createApp } = require('../src/index');

const users = [
  { userId: 'pasted-manager', role: 'MANAGER', tenantId: 101, departmentId: 1 },
  { userId: 'other-manager', role: 'MANAGER', tenantId: 102, departmentId: 2 }
];
const policy = {
  allowedTables: ['employees'],
  requiredFilters: [{ table: 'employees', column: 'tenant_id', valueFrom: 'tenantId' }]
};
const sql = 'SELECT COUNT(*) AS employee_count FROM employees WHERE tenant_id = 101';
const small = {
  statementType: 'SELECT', columns: [{ name: 'employee_count' }], rows: [[13]],
  rowCount: 1, truncated: false, masking: { columns: [], maskedCells: 0 }
};
const big = {
  statementType: 'SELECT', columns: [{ name: 'id' }], rows: Array.from({ length: 101 }, (_, i) => [i]),
  rowCount: 101, truncated: false, masking: { columns: [], maskedCells: 0 }
};
const answered = { status: 'SUCCESS', answered: true, skipped_reason: null, message: '',
  answer: 'There are 13 employees in the HR department.', row_count: 1,
  verification: { passed: true, numbers_in_answer: 1, unverified_values: [] }, model: 'test' };
const decision = { passed: true, checks: [], securityValidation: { safe: true }, finalSql: sql,
  tenantRewrite: { status: 'UNCHANGED_VERIFIED', finalVerification: 'PASS' },
  execution: { sql: sql.replace('= 101', '= ?'), parameters: ['101'] } };

function post(server, path, body) {
  return new Promise((resolve, reject) => {
    const request = http.request({ host: '127.0.0.1', port: server.address().port, path, method: 'POST',
      headers: { 'Content-Type': 'application/json' } }, (response) => {
      let text = '';
      response.on('data', (chunk) => { text += chunk; });
      response.on('end', () => resolve({ status: response.statusCode, body: JSON.parse(text) }));
    });
    request.on('error', reject);
    request.end(JSON.stringify(body));
  });
}

async function serve(t, result = small) {
  const server = createApp({ verifySql: async () => decision, executeAndMask: async () => result }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return server;
}

function presentationService(t, reply = answered) {
  const calls = [];
  t.mock.method(global, 'fetch', async (url, options) => {
    calls.push({ url, body: JSON.parse(options.body) });
    return { ok: true, json: async () => reply };
  });
  return calls;
}

async function execute(server, question = 'How many employees are in the HR department?') {
  const response = await post(server, '/api/secure-query', { user: users[0], policy, sql, question, execute: true });
  assert.equal(response.body.status, 'COMPLETED');
  return response.body;
}

test('AI answer sends only the stored masked result and the stored question', async (t) => {
  const calls = presentationService(t);
  const server = await serve(t);
  const { resultId } = await execute(server);
  const response = await post(server, '/api/answer-result', {
    user: users[0], policy, resultId, question: 'tampered', member2_result: { columns: [{ name: 'x' }], rows: [['secret']] }
  });
  assert.equal(response.status, 200);
  assert.deepEqual(response.body, answered);
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /\/api\/v4\/answer$/);
  assert.deepEqual(calls[0].body, { member2_result: small, user_query: 'How many employees are in the HR department?' });
});

test('results over the row limit are skipped without contacting the AI', async (t) => {
  const calls = presentationService(t);
  const server = await serve(t, big);
  const { resultId } = await execute(server);
  const response = await post(server, '/api/answer-result', { user: users[0], policy, resultId });
  assert.equal(response.status, 200);
  assert.equal(response.body.answered, false);
  assert.equal(response.body.skipped_reason, 'TOO_MANY_ROWS');
  assert.equal(calls.length, 0);
});

test('truncated results are skipped without contacting the AI', async (t) => {
  const calls = presentationService(t);
  const server = await serve(t, { ...small, truncated: true });
  const { resultId } = await execute(server);
  const response = await post(server, '/api/answer-result', { user: users[0], policy, resultId });
  assert.equal(response.body.skipped_reason, 'TRUNCATED');
  assert.equal(calls.length, 0);
});

test('the server switch turns AI answers off', async (t) => {
  const calls = presentationService(t);
  const previous = process.env.PRESENTATION_AI_ANSWER_ENABLED;
  process.env.PRESENTATION_AI_ANSWER_ENABLED = 'false';
  t.after(() => { if (previous === undefined) delete process.env.PRESENTATION_AI_ANSWER_ENABLED; else process.env.PRESENTATION_AI_ANSWER_ENABLED = previous; });
  const server = await serve(t);
  const { resultId } = await execute(server);
  const response = await post(server, '/api/answer-result', { user: users[0], policy, resultId });
  assert.equal(response.body.skipped_reason, 'DISABLED');
  assert.equal(calls.length, 0);
});

test('the stored result is bound to its user and policy', async (t) => {
  const calls = presentationService(t);
  const server = await serve(t);
  const { resultId } = await execute(server);
  const otherUser = await post(server, '/api/answer-result', { user: users[1], policy, resultId });
  assert.equal(otherUser.status, 404);
  const missing = await post(server, '/api/answer-result', { user: users[0], policy });
  assert.equal(missing.status, 400);
  assert.equal(calls.length, 0);
});

test('a presentation-service failure is reported as an error status', async (t) => {
  presentationService(t, { status: 'ERROR', error_code: 'ANSWER_FAILED' });
  const server = await serve(t);
  const { resultId } = await execute(server);
  const response = await post(server, '/api/answer-result', { user: users[0], policy, resultId });
  assert.equal(response.status, 502);
  assert.equal(response.body.code, 'PRESENTATION_FAILED');
});
