const test = require('node:test');
const assert = require('node:assert/strict');
const {groundValues} = require('../src/services/valueGrounding');

const user={userId:'a',tenantId:101,role:'ADMIN'};
const policy={allowedTables:['job_positions']};
const schema={job_positions:['position_title','salary_band_min']};
const titles=['Data Engineer','Lead Data Engineer','Lead QA Engineer','Senior Data Engineer'];
function verify({sql}) {
  return {passed:true,tenantRewrite:{status:'REPAIRED',finalVerification:'PASS'},
    finalSql:sql,execution:{sql:sql.replace(' WHERE ',' WHERE tenant_id = ? AND '),parameters:[101]}};
}
function lookup(question,options={}) {
  return groundValues({user,policy,schema,verify,question,enhanced:true,
    execute:async()=>({rows:titles.map(v=>[v])}),...options});
}

test('default off retains legacy hints. ON requires the complete phrase in order',async()=>{
  const q='Show me Lead Data Eng employees';
  const old=await lookup(q,{enhanced:false});
  assert.deepEqual(old.matches.map(m=>m.value),titles.slice(0,2));
  for(const question of [q,'List Lead Dtaa Engineer','Count Lead Data Eng']) {
    const {matches}=await lookup(question);
    assert.equal(matches.length,1);
    assert.equal(matches[0].value,'Lead Data Engineer');
    assert.equal(matches[0].mode,'expanded');
  }
  assert.deepEqual((await lookup('Show me Data Lead Eng employees')).matches,[]);
  assert.deepEqual((await lookup('Show me Nonexistent Data Eng employees')).matches,[]);
  assert.equal((await lookup('Count employees with exact title Data Engineer')).matches[0].mode,'matched');
});

test('ambiguous options are authorized again before use',async()=>{
  const question='Show me Data Eng employees';
  const picker=await lookup(question);
  assert.equal(picker.kind,'value');
  assert.equal(picker.choices.length,4);
  const selections=[picker.choices.find(c=>c.value==='Senior Data Engineer').id];
  const result=await lookup(question,{selections});
  assert.deepEqual(result.matches,[{source:'Data Eng',value:'Senior Data Engineer',mode:'selected',
    table:'job_positions',column:'position_title'}]);
  for(const change of [{user:{...user,tenantId:102}},{selections:['not-a-choice']},
    {execute:async()=>({rows:[['Data Engineer']]})},{verify:async()=>({passed:false})},
    {policy:{...policy,deniedColumns:['job_positions.position_title']}}]) {
    await assert.rejects(lookup(question,{selections,...change}),{code:'INVALID_VALUE_SELECTION'});
  }
});

test('an explicit exact request offers the original even for a single alternative',async()=>{
  for(const question of ["List employees with title 'Lead Data Eng'",'Count employees with the exact job title Lead Data Eng across all employment statuses']){
    const choice=await lookup(question);
    assert.equal(choice.choices.length,2);
    const [replacement,original]=choice.choices;
    assert.equal((await lookup(question,{selections:[replacement.id]})).matches[0].value,'Lead Data Engineer');
    assert.deepEqual((await lookup(question,{selections:[original.id]})).matches,
      [{source:'Lead Data Eng',value:'Lead Data Eng',mode:'literal',table:'job_positions',column:'position_title'}]);
  }
  assert.deepEqual((await lookup('Find exact job title Unlisted Specialist')).matches,[]);
});

test('never infer uniqueness from an incomplete label search',async()=>{
  for (const result of [{rows:[['Lead Data Engineer']],truncated:true},
    {rows:[['Lead Data Engineer'],...Array.from({length:200},(_,i)=>['Other '+i])]}]) {
    const picker=await lookup('Find Lead Data Eng',{execute:async()=>result});
    assert.equal(picker.status,'NEEDS_SELECTION');
    assert.match(picker.message,/part of/);
  }
});

test('label choices precede translation and are separate from directory selections',async t=>{
  const {createApp}=require('../src');
  const {once}=require('node:events');
  const {schemaAllowlists,databaseName}=require('../src/services/secureQueryService');
  const db=databaseName();
  const original=schemaAllowlists[db];
  schemaAllowlists[db]=schema;
  t.after(()=>{schemaAllowlists[db]=original});
  let translated=0;
  const server=createApp({verifySql:verify,executeAndMask:async()=>({rows:titles.map(v=>[v])}),
    translateQuestion:async(q,r,b,entity,settings,scope,matches)=>{
      translated++;
      assert.equal(entity,undefined);
      assert.equal(matches.length,1);
      return {sql:'SELECT 1',metadata:{settings}};
    }
  }).listen(0,'127.0.0.1');
  t.after(()=>server.close());
  await once(server,'listening');
  const send=async (extra={},route='generate-sql')=>(await fetch('http://127.0.0.1:'+server.address().port+'/api/'+route,{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({user,policy,
      question:'Count Data Eng employees',engineSettings:{enhancedAccuracy:true},...extra})})).json();
  const first=await send();
  assert.equal(first.status,'NEEDS_SELECTION');
  const valueSelections=[first.choices[0].id];
  assert.equal((await send({valueSelections,engineSettings:{enhancedAccuracy:false}})).code,'INVALID_VALUE_SELECTION');
  assert.equal((await send({valueSelections,engineSettings:{enhancedAccuracy:true,grounding:false}})).code,'INVALID_VALUE_SELECTION');
  assert.equal(translated,0);
  const response=await send({valueSelections});
  assert.equal(response.generation.metadata.labelMatches[0].value,'Data Engineer');
  assert.equal(translated,1);
});
test('multiple questions about exact values retain earlier choices',async()=>{
  const q="Compare exact title 'Lead Data Eng' and 'Lead QA Eng'";
  const first=await lookup(q);
  const selections=[first.choices[0].id];
  const second=await lookup(q,{selections});
  assert.equal(second.name,'Lead QA Eng');
  selections.push(second.choices.at(-1).id);
  const final=await lookup(q,{selections});
  assert.deepEqual(final.matches.map(m=>m.value),['Lead Data Engineer','Lead QA Eng']);
});

test('rank a business label outside HR and bind search terms as parameters',async()=>{
  let executed;
  const result=await lookup("Show project Ocean Sta",{
    policy:{allowedTables:['projects']},schema:{projects:['project_name']},
    execute:async(sql,p,u,opts)=>{
      executed={sql,parameters:opts.parameters};
      return {rows:[['Ocean Star']]};
    }
  });
  assert.equal(result.matches[0].value,'Ocean Star');
  assert.doesNotMatch(executed.sql,/Ocean|lookupValue/i);
  assert.equal(executed.parameters[0],101);
  assert.equal(executed.sql.match(/\?/g).length,executed.parameters.length);
});
