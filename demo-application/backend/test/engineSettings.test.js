const test = require('node:test');
const assert = require('node:assert/strict');
const {engineSettings} = require('../src/services/engineSettings');
const {groundValues} = require('../src/services/valueGrounding');

test('settings are request-local, validated and independent',()=>{
  for (const input of [{validation:'no'}, {pruning:1}, {maxRetries:0}, {disablePolicy:true}, []]) {
    assert.throws(()=>engineSettings(input), /Invalid generation/);
  }
  const a = engineSettings({ranking:false,pruning:true,validation:false,grounding:false});
  assert.equal(a.recordLookup,true);
  for (const k of ['pruning','reorder','inspection','refinement','grounding']) assert.equal(a[k],false);
  assert.equal(engineSettings().ranking,true);
  assert.equal(engineSettings().validation,true);
});

test('ground only allowed masked labels after verified tenant repair',async()=>{
  const args = {question:'give me the list of lead qa Eng',user:{tenantId:101},
    policy:{allowedTables:['job_positions']},schema:{job_positions:['position_title','salary']},
    verify: async ({sql})=>({passed:true,tenantRewrite:{status:'REPAIRED',finalVerification:'PASS'},
      finalSql:sql,execution:{sql:sql.replace(' WHERE ', ' WHERE tenant_id = ? AND '),parameters:[101]}}),
    execute: async (sql,p,u,opts)=>{
      assert.doesNotMatch(sql,/salary|lead/i);
      assert.equal(opts.parameters[0],101);
      assert.ok(opts.parameters.includes('%lead%'));
      return {rows:[['Lead QA Engineer'],['Developer']]};
    }};
  const result=await groundValues(args);
  assert.deepEqual(result.matches,[{table:'job_positions',column:'position_title',value:'Lead QA Engineer'}]);
  assert.deepEqual((await groundValues({...args,verify:async()=>({passed:false})})).matches,[]);
  args.policy.deniedColumns=['job_positions.position_title'];
  assert.deepEqual((await groundValues(args)).matches,[]);
});

test('gateway isolates settings, scoped metadata and lookup choices for concurrent drafts', async t=>{
  const {createApp}=require('../src');
  const {once}=require('node:events');
  const server=createApp({
    translateQuestion: async (text,rules,business,entity,settings,scope)=>{
      assert.equal(entity,undefined);
      assert.deepEqual(scope.allowedTables,['employees']);
      return {sql:'SELECT 1',metadata:{settings,business}};
    }
  }).listen(0,'127.0.0.1');
  t.after(()=>server.close());
  await once(server,'listening');
  const send = async settings => {
    const reply=await fetch('http://127.0.0.1:'+server.address().port+'/api/generate-sql',{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({question:"Kasun's phone number",engineSettings:settings,
        businessContext:{OT:"Overtime"},policy:{allowedTables:['employees']},
        user:{tenantId:101,userId:'demo',role:'ADMIN'}})});
    return reply.json();
  };
  const [a,b,c] = await Promise.all([send({recordLookup:false, businessContext:false}),
    send({recordLookup:false,validation:false}),send({maxRetries:80})]);
  assert.equal(a.generation.metadata.business,undefined);
  assert.equal(a.generation.metadata.settings.validation,true);
  assert.equal(b.generation.metadata.settings.refinement,false);
  assert.equal(b.generation.metadata.business.OT,"Overtime");
  assert.equal(c.code,'INVALID_ENGINE_SETTINGS');
});
test('ground authorized employee names, work email and work phone only', async()=>{
  const schema={employees:['first_name','last_name','full_name','work_email','salary','national_id_number','password','bank_account','personal_phone'],
    employee_contacts:['contact_type','contact_value']};
  const policy={allowedTables:Object.keys(schema)};
  const seen=[];
  const args={schema,policy,user:{tenantId:101},
    verify:async({sql})=>{
      seen.push(sql);
      return {passed:true,tenantRewrite:{status:'REPAIRED',finalVerification:'PASS'},finalSql:sql,
        execution:{sql:sql.replace(' WHERE ',' WHERE tenant_id = ? AND '),parameters:[101]}};
    },
    execute:async()=>({rows:[['Kasun'],['Kasun Silva'],['test@example.org'],['0771234567'],['0771234568']]})};
  const lookup=async question=>(await groundValues({...args,question})).matches;
  assert.deepEqual((await lookup('Employee named Kasun Silva')).find(m=>m.column==='full_name' && m.value==='Kasun Silva'),
    {table:'employees',column:'full_name',value:'Kasun Silva'});
  assert.deepEqual(await lookup('Who uses test@example.org?'),[{table:'employees',column:'work_email',value:'test@example.org'}]);
  assert.deepEqual(await lookup('Work phone 0771234567'),[{table:'employee_contacts',column:'contact_value',value:'0771234567'}]);
  assert.ok(seen.filter(s=>s.includes('contact_value')).every(s=>s.includes("contact_type = 'WORK_PHONE'")));
  assert.doesNotMatch(seen.join(' '),/salary|national_id|password|bank_account|personal_phone|0771234567|test@example/);
  policy.deniedColumns=['employee_contacts.contact_type','employees.work_email'];
  assert.deepEqual(await lookup('Work phone 0771234567'),[]);
  assert.deepEqual(await lookup('Who uses test@example.org?'),[]);
});
