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
function permit({ sql }) {
  return { ...verified, execution: { sql: sql + ' AND tenant_id = ?', parameters: [101] } };
}
const run = changes => resolveLookup({ question, policy, user, verify: permit,
  execute: async () => ({ rows }), ...changes });

test('duplicate names require selection and a new authorization check on resubmit', async t => {
  let reads = 0;
  const server = createApp({
    translateQuestion: async (text, rules, business, entity) => {
      assert.ok(reads >= 2);
      assert.equal(text, reads === 2 ? question : question + '\nClarification: Office');
      assert.deepEqual(entity, { table: 'employees', key: 'employee_id', id: 12 });
      assert.equal(business, undefined);
      return { sql: 'SELECT employee_id FROM employees WHERE employee_id = 12',
        metadata: { generation_context: { resolved_entity: entity } } };
    },
    verifySql: async request => {
      assert.match(request.sql, /department_name.*position_title/);
      assert.doesNotMatch(request.sql, /phone|contact|kasun/i);
      return permit(request);
    },
    executeAndMask: async (sql, p, u, opts) => {
      assert.match(sql, /WHERE .*first_name = \?/);
      assert.deepEqual(opts.parameters, ['kasun', 'kasun', 101]);
      reads++;
      return { rows };
    }
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const send = async (selectedRecordId, extra={}) => (await fetch('http://127.0.0.1:' + server.address().port + '/api/generate-sql', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ user, policy, question, selectedRecordId, ...extra })
  })).json();
  const result = await send();
  assert.equal(result.status, 'NEEDS_SELECTION');
  assert.deepEqual(result.choices.map(c => c.id), [11,12]);
  assert.equal(result.sql, undefined);
  const selected = await send(12);
  assert.match(selected.sql, /employee_id = 12/);
  assert.equal(selected.generation.metadata.resolvedRecord.label, 'Kasun Silva');
  assert.equal(reads, 2);
  const reply = {question: question+'\nClarification: Office', selectionQuestion:question};
  assert.equal((await send(12, reply)).generation.metadata.resolvedRecord.id,12);
  assert.equal(reads, 3);
  assert.equal((await send(12,{...reply,selectionQuestion:'Different'})).code,'INVALID_VALUE_SELECTION');
  assert.equal((await send(77)).code, 'LOOKUP_FAILED');
});

test('single exact match, approximate suggestions, no match and stale choices', async () => {
  assert.equal((await run({ question: 'Email of Ms. Kasun Silva' })).entity.id, 12);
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
  assert.deepEqual((await run({ question: 'Status of project Atlas', execute: async () => ({ rows: [[4,'Atlas','AT',7]] }) })).entity,
    { table: 'projects', key: 'project_id', id: 4 });
  await assert.rejects(run({ verify: async () => ({ passed: false }), execute: () => assert.fail() }), /authorized/);
  await assert.rejects(run({ execute: async () => ({ rows, truncated: true }) }), /exceeds/);
  for (const q of ['When did Kasun join?', 'Can you show me Kasun phone number?', 'What is the contact number of Mr. Kasun?', 'Which department is Kasun in?'])
    assert.equal(parseLookup(q).name, 'Kasun');
  assert.equal(parseLookup('List employees by hire date'), null);
  assert.equal(parseLookup('Show employee names'), null);
  assert.equal(parseLookup('How many employees are in my department?'), null);
});

test('SQL filters a 12k directory before LIMIT, including swaps, apostrophes and an out-of-tenant duplicate', async t => {
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec("CREATE TABLE employees(employee_id INTEGER PRIMARY KEY, tenant_id INTEGER, first_name TEXT COLLATE NOCASE, last_name TEXT COLLATE NOCASE, full_name TEXT, department_id INTEGER, position_id INTEGER)");
  db.exec("WITH RECURSIVE seq(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM seq WHERE x<12000) INSERT INTO employees SELECT x,101,'Other','Smith','Other Smith',2,3 FROM seq");
  db.exec("INSERT INTO employees VALUES (12001,101,'Kasun','Perera','Kasun Perera',4,1),(12002,102,'Kasun','Silva','Kasun Silva',2,3),(12003,101,'John','O''Neil','John O''Neil',1,1)");
  const originalType = process.env.DB_TYPE;
  process.env.DB_TYPE = 'sqlite';
  t.after(() => { if (originalType === undefined) delete process.env.DB_TYPE; else process.env.DB_TYPE = originalType; });
  const counts = [];
  const harness = {
    policy: { allowedTables: ['employees'] },
    verify: async ({ sql }) => {
      assert.doesNotMatch(sql, /kasun|kausn|o'neil/i);
      return { ...verified, execution: { sql: sql.replace('WHERE ', 'WHERE tenant_id = ? AND '), parameters: [101] } };
    },
    execute: async (sql, p, u, options) => {
      const rows = db.prepare(sql).all(...options.parameters).map(row => Object.values(row));
      counts.push(rows.length);
      return { rows, rowCount: rows.length };
    }
  };
  assert.equal((await run(harness)).entity.id, 12001);
  for (const name of ['Kausn', 'Kasu', 'Ksun', 'Xasun']) {
    const result = await run({ ...harness, question: 'Email of ' + name });
    assert.deepEqual(result.choices.map(c => c.id), [12001]);
    assert.equal(result.approximate, true);
  }
  assert.equal((await run({ ...harness, question: "Email of O'Neil" })).entity.id, 12003);
  assert.equal(Math.max(...counts), 1);
  db.exec("UPDATE employees SET first_name='Alex',full_name='Alex Smith' WHERE employee_id<=10000");
  const exactLimit = await run({ ...harness, question: 'Email of Alex' });
  assert.match(exactLimit.message, /Too many matches/);
  assert.deepEqual(counts.slice(-2), [10000,0]);
  db.exec("UPDATE employees SET first_name='Alex',full_name='Alex Smith' WHERE employee_id=10001");
  await assert.rejects(run({ ...harness, question: 'Email of Alex' }), /10,000/);
  assert.deepEqual(counts.slice(-2), [10000,1]);
});

test('binds search text between tenant parameters and stops on dropped bindings', async () => {
  const verify = async ({ sql }) => ({ ...verified, execution: {
    sql: sql.replace('WHERE ', 'WHERE e.tenant_id = ? AND ').replace(' ORDER BY', ' AND d.tenant_id = ? ORDER BY'),
    parameters: [101,101]
  } });
  await run({ verify, execute: async (sql,p,u,opts) => {
    assert.deepEqual(opts.parameters, [101,'kasun','kasun',101]);
    assert.equal(opts.maxRows, 10000);
    return { rows };
  } });
  await assert.rejects(run({ verify: async () => verified, execute: () => assert.fail() }), /could not be verified/);
  assert.equal(score('Steven','Stephen'), 4);
  assert.equal(parseLookup('Code of department Finance').spec.table, 'departments');
  assert.equal(parseLookup('City of location Colombo').spec.table, 'company_locations');
  assert.equal(parseLookup('Department of team Falcon').spec.table, 'teams');
});

test('only discovers conventional business fields supplied by trusted schema metadata', () => {
  const schema = {
    products: ['tenant_id','product_id','product_name','sku','unit_price'],
    customers: ['tenant_id','id','name','phone_number'],
    suppliers: ['tenant_id','supplier_id','supplier_name','email']
  };
  assert.equal(parseLookup('Price of product Widget 7', schema).column, 'unit_price');
  assert.equal(parseLookup('Phone number of customer Kasun', schema).column, 'phone_number');
  assert.equal(parseLookup('Email of supplier Acme', schema).column, 'email');
  assert.equal(parseLookup('Email of supplier Acme', {}), null);
  assert.equal(parseLookup('Password of customer Kasun', schema), null);
});

test('rechecks the selected key on final SQL before execution', async t => {
  const server = createApp({
    verifySql: async request => request.sql.includes('lookupValue') ? permit(request) : { ...verified, finalSql: 'rewritten draft' },
    executeAndMask: async sql => {
      assert.match(sql, /department_name/);
      return { rows };
    },
    verifyEntity: async (sql, entity) => {
      assert.equal(sql, 'rewritten draft');
      assert.equal(entity.id, 12);
      return false;
    }
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const res = await fetch('http://127.0.0.1:' + server.address().port + '/api/secure-query', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ user, policy, question, sql: 'SELECT full_name FROM employees WHERE employee_id = 11', selectedRecordId: 12, execute: true })
  });
  assert.equal((await res.json()).code, 'ENTITY_MISMATCH');
});
