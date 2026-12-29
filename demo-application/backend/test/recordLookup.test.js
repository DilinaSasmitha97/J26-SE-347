const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { createApp } = require('../src/index');
const { resolveLookup, parseLookup, score } = require('../src/services/recordLookup');

const question = "give me the mr kasun's phone number";
const user = { userId: 'test', tenantId: 101, role: 'ADMIN' };
const policy = { allowedTables: ['employees','departments','job_positions','employee_contacts'] };
const rows = [[11, 'Kasun Perera', 'IT', 'Engineer'], [12, 'Kasun Silva', 'Sales', 'Analyst']];
const verified = { passed: true, tenantRewrite: { status: 'REPAIRED', finalVerification: 'PASS' },
  finalSql: 'verified', execution: { sql: 'verified', parameters: [101] } };
const run = changes => resolveLookup({ question, policy, user, verify: async () => verified,
  execute: async () => ({ rows }), ...changes });

test('duplicate names require selection and a new authorization check on resubmit', async t => {
  let reads = 0;
  const server = createApp({
    translateQuestion: async () => assert.fail('No speculative SQL'),
    verifySql: async request => {
      assert.match(request.sql, /department_name.*position_title/);
      assert.doesNotMatch(request.sql, /phone|contact|kasun/i);
      return verified;
    },
    executeAndMask: async (sql, p, u, opts) => {
      assert.equal(sql, 'verified');
      assert.deepEqual(opts.parameters, [101]);
      reads++;
      return { rows };
    }
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const send = async selectedRecordId => (await fetch('http://127.0.0.1:' + server.address().port + '/api/generate-sql', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ user, policy, question, selectedRecordId })
  })).json();
  const result = await send();
  assert.equal(result.status, 'NEEDS_SELECTION');
  assert.deepEqual(result.choices.map(c => c.id), [11,12]);
  assert.equal(result.sql, undefined);
  const selected = await send(12);
  assert.match(selected.sql, /employee_id = 12 AND c.contact_type = 'WORK_PHONE'/);
  assert.match(selected.sql, /full_name.*department_id.*contact_value/);
  assert.equal(reads, 2);
  assert.equal((await send(77)).code, 'LOOKUP_FAILED');
});

test('single exact match, approximate suggestions, no match and stale choices', async () => {
  assert.match((await run({ question: 'Email of Ms. Kasun Silva' })).sql, /work_email.*employee_id = 12/);
  const suggestion = await run({ question: 'Phone number of Kausn', execute: async () => ({ rows: rows.slice(0,1) }) });
  assert.equal(suggestion.approximate, true);
  assert.equal(suggestion.choices.length, 1);
  assert.equal(suggestion.sql, undefined);
  assert.deepEqual((await run({ question: 'Hire date of Nimal' })).choices, []);
  await assert.rejects(run({ selectedId: 12, execute: async () => ({ rows: rows.slice(0,1) }) }), /no longer/);
  assert.equal(score('Kasan', 'Kasun Silva'), 1);
  assert.equal(score('Kasn', 'Kasun Silva'), 1);
  assert.equal(score('Li', 'Lu'), Infinity);
});

test('project lookups, policy blocks, truncation and unrelated questions', async () => {
  assert.match((await run({ question: 'Status of project Atlas', execute: async () => ({ rows: [[4,'Atlas','AT',7]] }) })).sql,
    /project_status FROM projects WHERE project_id = 4/);
  await assert.rejects(run({ verify: async () => ({ passed: false }), execute: () => assert.fail() }), /authorized/);
  await assert.rejects(run({ execute: async () => ({ rows, truncated: true }) }), /exceeds/);
  for (const q of ['When did Kasun join?', 'Can you show me Kasun phone number?', 'What is the contact number of Mr. Kasun?', 'Which department is Kasun in?'])
    assert.equal(parseLookup(q).name, 'Kasun');
  assert.equal(parseLookup('List employees by hire date'), null);
  assert.equal(parseLookup('Show employee names'), null);
  assert.equal(parseLookup('How many employees are in my department?'), null);
});
