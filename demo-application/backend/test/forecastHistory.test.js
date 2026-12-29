const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { once } = require('node:events');
const { createApp } = require('../src/index');
const { isAggregatedResult, topLevelLimit, executionRowLimit } = require('../src/services/forecastHistory');

const MONTHLY = "SELECT DATE_FORMAT(hire_date, '%Y-%m') AS month, COUNT(employee_id) AS headcount FROM employees "
  + "WHERE tenant_id = ? AND hire_date <= DATE_ADD('2025-09-30', INTERVAL 6 MONTH) GROUP BY DATE_FORMAT(hire_date, '%Y-%m') ORDER BY month";

test('aggregated series are recognised', () => {
  assert.equal(isAggregatedResult(MONTHLY), true);
  assert.equal(isAggregatedResult(`${MONTHLY} LIMIT 100`), true);
  assert.equal(isAggregatedResult('SELECT month, COUNT(*) AS c FROM employees GROUP BY 1'), true);
  assert.equal(isAggregatedResult('SELECT hire_year AS y, ROUND(AVG(salary), 2) AS avg_salary FROM employees GROUP BY y'), true);
  assert.equal(isAggregatedResult('SELECT department_id, YEAR(hire_date) AS y, SUM(salary) FROM employees GROUP BY department_id, YEAR(hire_date)'), true);
});

test('record-level and unusual queries are not treated as aggregated', () => {
  assert.equal(isAggregatedResult('SELECT first_name, work_email FROM employees WHERE tenant_id = ?'), false);
  assert.equal(isAggregatedResult('SELECT COUNT(*) AS c FROM employees'), false, 'no GROUP BY');
  assert.equal(isAggregatedResult('SELECT department_id, work_email, COUNT(*) FROM employees GROUP BY department_id'), false);
  assert.equal(isAggregatedResult('SELECT * FROM employees GROUP BY department_id'), false);
  assert.equal(isAggregatedResult('SELECT department_id, COUNT(*) FROM employees GROUP BY department_id UNION SELECT 1, 2'), false);
  assert.equal(isAggregatedResult('not sql'), false);
});

test('only the top-level LIMIT is reported', () => {
  assert.equal(topLevelLimit(`${MONTHLY} LIMIT 100`), 100);
  assert.equal(topLevelLimit(`${MONTHLY} LIMIT 20, 50`), 50);
  assert.equal(topLevelLimit(MONTHLY), null);
  assert.equal(topLevelLimit('SELECT id FROM employees WHERE id IN (SELECT id FROM employees LIMIT 5)'), null);
});

test('the forecast cap applies only to prediction runs over aggregated rows', (t) => {
  const saved = { q: process.env.QUERY_MAX_ROWS, p: process.env.PREDICTION_MAX_ROWS };
  t.after(() => {
    for (const [key, name] of [['q', 'QUERY_MAX_ROWS'], ['p', 'PREDICTION_MAX_ROWS']]) {
      if (saved[key] === undefined) delete process.env[name]; else process.env[name] = saved[key];
    }
  });
  delete process.env.QUERY_MAX_ROWS; delete process.env.PREDICTION_MAX_ROWS;
  assert.deepEqual(executionRowLimit(MONTHLY, null), { maxRows: 100, forecastHistory: false });
  assert.deepEqual(executionRowLimit(MONTHLY, 'prediction'), { maxRows: 1000, forecastHistory: true });
  assert.equal(executionRowLimit('SELECT first_name FROM employees', 'prediction').maxRows, 100);
  process.env.PREDICTION_MAX_ROWS = '999999';
  assert.equal(executionRowLimit(MONTHLY, 'prediction').maxRows, 10000, 'never above the validator ceiling');
  process.env.PREDICTION_MAX_ROWS = '10';
  assert.equal(executionRowLimit(MONTHLY, 'prediction').maxRows, 100, 'never below the standard cap');
});

// ---- Route ---------------------------------------------------------------

const user = { userId: 'pasted-manager', role: 'MANAGER', tenantId: 101 };
const policy = { allowedTables: ['employees'], requiredFilters: [{ table: 'employees', column: 'tenant_id', valueFrom: 'tenantId' }] };

function decisionFor(sql) {
  return { passed: true, checks: [], securityValidation: { safe: true }, finalSql: sql.replace('?', '101'),
    tenantRewrite: { status: 'UNCHANGED_VERIFIED', finalVerification: 'PASS' },
    execution: { sql, parameters: ['101'] } };
}

function post(server, body) {
  return new Promise((resolve, reject) => {
    const request = http.request({ host: '127.0.0.1', port: server.address().port, path: '/api/secure-query', method: 'POST',
      headers: { 'Content-Type': 'application/json' } }, (response) => {
      let text = '';
      response.on('data', (chunk) => { text += chunk; });
      response.on('end', () => resolve({ status: response.statusCode, body: JSON.parse(text) }));
    });
    request.on('error', reject);
    request.end(JSON.stringify(body));
  });
}

async function serve(t, sql, rowCount) {
  const calls = [];
  const executeAndMask = async (_sql, _policy, _user, options) => {
    calls.push(options);
    return { statementType: 'SELECT', columns: [{ name: 'month' }, { name: 'headcount' }], rows: [['2012-01', 3]],
      rowCount, truncated: false, masking: { columns: [], maskedCells: 0 } };
  };
  const server = createApp({ verifySql: async () => decisionFor(sql), executeAndMask }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return { server, calls };
}

test('a prediction run over an aggregated series gets the forecast cap', async (t) => {
  const { server, calls } = await serve(t, MONTHLY, 169);
  const response = await post(server, { user, policy, sql: MONTHLY, question: 'Predict headcount', execute: true, purpose: 'prediction' });
  assert.equal(response.body.status, 'COMPLETED');
  assert.equal(calls[0].maxRows, 1000);
  assert.deepEqual(response.body.rowLimit, { maxRows: 1000, forecastHistory: true });
  assert.equal(response.body.result.queryLimit, undefined, 'no LIMIT in the SQL');
});

test('without a prediction purpose the standard cap is unchanged', async (t) => {
  const { server, calls } = await serve(t, MONTHLY, 50);
  const response = await post(server, { user, policy, sql: MONTHLY, question: 'Hires by month', execute: true });
  assert.equal(calls[0].maxRows, undefined, 'executor uses QUERY_MAX_ROWS');
  assert.equal(response.body.rowLimit.forecastHistory, false);
});

test('a detail query never gets the forecast cap, even when asked', async (t) => {
  const detail = 'SELECT first_name, work_email FROM employees WHERE tenant_id = ?';
  const { server, calls } = await serve(t, detail, 50);
  const response = await post(server, { user, policy, sql: detail, question: 'Predict emails', execute: true, purpose: 'prediction' });
  assert.equal(calls[0].maxRows, undefined);
  assert.equal(response.body.rowLimit.forecastHistory, false);
});

test('the SQL LIMIT is reported with whether the result reached it', async (t) => {
  const limited = `${MONTHLY} LIMIT 100`;
  const { server } = await serve(t, limited, 100);
  const response = await post(server, { user, policy, sql: limited, question: 'Predict headcount', execute: true, purpose: 'prediction' });
  assert.deepEqual(response.body.result.queryLimit, { limit: 100, reached: true });
});

test('an unknown purpose is rejected', async (t) => {
  const { server, calls } = await serve(t, MONTHLY, 1);
  const response = await post(server, { user, policy, sql: MONTHLY, question: 'q', execute: true, purpose: 'export-everything' });
  assert.equal(response.status, 400);
  assert.equal(calls.length, 0);
});
