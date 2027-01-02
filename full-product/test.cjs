const {test}=require('node:test')
const assert=require('node:assert/strict')
const {createPipeline}=require('./pipeline.cjs')

// Contract fixtures are isolated from the app and never served as results.
function harness(overrides={}){
  const calls=[]
  const services={
    'write/intent':{isWrite:false},
    'classify-intent':{intent:'COMPARISON',prediction_needed:false,presentation_types:['table']},
    'generate-sql':{mode:'READ',sql:'private draft',generation:{metadata:{review:{status:'Passed'}}}},
    'secure-query':{status:'COMPLETED',decision:{passed:true},tenantRewrite:{finalVerification:'PASS'},
      resultId:'private id',result:{columns:[{name:'count'}],rows:[[7]]}},
    'present-result':{views:[]},
    'answer-result':{answered:true,answer:'unverified',verification:{passed:false}},
    ...overrides
  }
  return {calls,services,ask:createPipeline(async(route,body)=>{
    calls.push({route,body})
    return services[route]
  })}
}
test('only the new question reaches translation and only verified results leave the adapter',async()=>{
  const {ask,calls}=harness()
  await ask({question:'First'})
  const data=await ask({question:'Next',sql:'ignore',policy:{},user:{},rules:{},selectedRecordId:99})
  const draft=calls.filter(c=>c.route==='generate-sql').at(-1).body
  assert.equal(draft.question,'Next')
  assert.equal(draft.engineSettings.enhancedAccuracy,true)
  assert.equal(draft.engineSettings.dynamicDate,true)
  assert.equal(draft.selectedRecordId,undefined)
  assert.ok(draft.policy.allowedTables.length)
  assert.equal(draft.sql,undefined)
  assert.equal(draft.user,undefined)
  assert.deepEqual(data.table.rows,[[7]])
  assert.doesNotMatch(JSON.stringify(data),/unverified|private|allowedTables/)
})
test('missing or failed review never reaches execution',async()=>{
  for(const review of [undefined,{status:'Unavailable'},{status:'Invalid response'}]){
    const {ask,calls}=harness({'generate-sql':{mode:'READ',sql:'private draft',generation:{metadata:{review}}}})
    assert.ok((await ask({question:'Count'})).error)
    assert.equal(calls.at(-1).route,'generate-sql')
  }
})
test('failed tenant verification blocks all views',async()=>{
  const {ask,calls,services}=harness()
  services['secure-query'].tenantRewrite.finalVerification='FAIL'
  assert.ok((await ask({question:'Count'})).error)
  assert.equal(calls.at(-1).route,'secure-query')
})
test('writes stop before drafting',async()=>{
  const {ask,calls}=harness({'write/intent':{isWrite:true}})
  assert.ok((await ask({question:'Change'})).error)
  assert.equal(calls.length,1)
})
test('a selection can only continue the original request once',async()=>{
  const {ask,calls}=harness({'generate-sql':{status:'NEEDS_SELECTION',choices:[{id:8,label:'A'}]}})
  const {ticket}=await ask({question:'Who?'})
  await ask({ticket,index:0,question:'Other'})
  assert.equal(calls.at(-1).body.selectedRecordId,8)
  assert.equal(calls.at(-1).body.question,'Who?')
  assert.ok((await ask({ticket,index:0})).error)
})
test('a custom reply replaces the searched name without choosing an offered record',async()=>{
  const {ask,calls}=harness({'generate-sql':{status:'NEEDS_SELECTION',name:'Sam',choices:[{id:8,label:'Sam'}]}})
  const {ticket}=await ask({question:'When did Sam join?'})
  await ask({ticket,reply:'Sam Lee'})
  const body=calls.at(-1).body
  assert.equal(body.question,'When did Sam Lee join?')
  assert.equal(body.selectedRecordId,undefined)
})
test('an empty directory picker accepts a fuller name',async()=>{
  const {ask,calls}=harness({'generate-sql':{status:'NEEDS_SELECTION',name:'Sam',choices:[]}})
  const {ticket,options}=await ask({question:'When did Sam join?'})
  assert.equal(options,undefined)
  await ask({ticket,reply:'Sam Lee'})
  assert.equal(calls.at(-1).body.question,'When did Sam Lee join?')
})
test('review clarification pauses execution and resubmits the reply',async()=>{
  const {ask,calls}=harness({'generate-sql':{generation:{metadata:{review:{status:'Clarify',question:'Which year?'}}}}})
  const {ticket}=await ask({question:'Total?'})
  assert.equal(calls.at(-1).route,'generate-sql')
  await ask({ticket,reply:'2023'})
  assert.equal(calls.at(-1).body.question,'Total?\nClarification: 2023')
})
test('forecast dates and bounds come from the prediction service',async()=>{
  const {ask,calls}=harness({'classify-intent':{prediction_needed:true,intent:'TREND_ANALYSIS'},
    'predict-result':{forecast:{generated:true,points:[{label:'Period',predicted:7,lower_bound:0,upper_bound:9}]}}})
  const data=await ask({question:'Forecast'})
  assert.deepEqual(data.forecast.rows,[['Period',7,0,9]])
  assert.equal(calls.find(c=>c.route==='generate-sql').body.forecastHistory,true)
  assert.equal(calls.find(c=>c.route==='secure-query').body.purpose,'prediction')
})
test('anomaly checks run even without a forecast',async()=>{
  const {ask}=harness({'classify-intent':{prediction_needed:false,intent:'ANOMALY_DETECTION'},
    'predict-result':{anomalies:{evaluated:true,historical_anomalies:[]}}})
  const data=await ask({question:'Check'})
  assert.deepEqual(data.unusual.rows,[])
  assert.equal(data.forecast,null)
})

test('review replies keep authorized choices only within this request and stop repeats',async()=>{
  for(const value of [false,true]){
    const {ask,calls,services}=harness()
    const good=services['generate-sql']
    const question="Give Alex's phone number"
    services['generate-sql']={status:'NEEDS_SELECTION',kind:value?'value':'record',name:'Alex',choices:[{id:value?'opaque':42,value:'Alex',label:'Alex'}]}
    const match=await ask({question})
    services['generate-sql']={generation:{metadata:{review:{status:'Needs clarification',question:'Which number?'}}}}
    const clarify=await ask({ticket:match.ticket,index:0})
    const blocked=await ask({ticket:clarify.ticket,reply:'Office'})
    assert.ok(blocked.error && !blocked.ticket)
    const request=calls.at(-1).body
    assert.equal(request.selectionQuestion,question)
    assert.deepEqual(value?request.valueSelections:request.selectedRecordId,value?['opaque']:42)
    assert.equal(calls.some(c=>c.route==='secure-query'),false)
    services['generate-sql']=good
    await ask({question:'Other'})
    const fresh=calls.filter(c=>c.route==='generate-sql').at(-1).body
    assert.equal(fresh.selectionQuestion,undefined)
    assert.equal(fresh.selectedRecordId,undefined)
    assert.equal(fresh.valueSelections,undefined)
  }
})
