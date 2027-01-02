const {randomUUID} = require('node:crypto')
const defaults = require('../demo-application/engine-defaults.json')
const settings = {...defaults, enhancedAccuracy:true}
const profile = kind => require('../demo-application/docs/hrms-policy-variants/03-admin.'+kind+'.json')
const safeText = text => typeof text==='string' && !/\b(sql|select\b.*\bfrom|join\s+\w+\s+on|schema|mysql)\b/is.test(text) ? text : null

function createPipeline(call){
  const pending = new Map()
  function pause(prompt,state,choices,replaceName,kind='review'){
    const ticket=randomUUID()
    if(pending.size>=100) pending.delete(pending.keys().next().value)
    pending.set(ticket,{state,choices,replaceName,kind,until:Date.now()+300000})
    return {prompt,ticket,kind,options:choices?.map(c=>c.label),details:choices?.map(c=>c.detail),
      maxReply:2000-state.question.length+(replaceName?.length??-16)}
  }
  return async function ask(input,progress=()=>{}){
    let state={question:input.question}
    if(input.ticket){
      const item=pending.get(input.ticket)
      pending.delete(input.ticket)
      if(!item || item.until<Date.now()) return {error:'This clarification expired. Please ask the question again.'}
      state=item.state
      if(item.choices && input.index!=null){
        const choice=Number.isInteger(input.index) && item.choices[input.index]
        if(!choice) return {error:'Please start again and choose a listed option.'}
        Object.assign(state,choice.selection)
      } else if(typeof input.reply==='string' && input.reply.trim()){
        const at=item.replaceName ? state.question.toLowerCase().indexOf(item.replaceName.toLowerCase()) : -1
        state.question=at<0 ? state.question+'\nClarification: '+input.reply.trim()
          : state.question.slice(0,at)+input.reply.trim()+state.question.slice(at+item.replaceName.length)
        if(item.kind!=='review'){
          delete state.selectedRecordId
          delete state.valueSelections
          delete state.selectionQuestion
        }
      } else return {error:'Please enter an answer.'}
    }
    const question=typeof state.question==='string' && state.question.trim()
    if(!question || question.length>2000) return {error:'Please enter a question of up to 2,000 characters.'}
    const context={policy:profile('policy'),rules:profile('rules')}
    progress('Understanding your question…')
    if((await call('write/intent',{question})).isWrite) return {error:'You can ask about your data here, but you can’t change it.'}
    const classification=await call('classify-intent',{nl_query:question})
    const predict=classification.prediction_needed || classification.intent==='ANOMALY_DETECTION'
    progress('Finding and checking the right information…')
    const {asked,...request}=state
    const draft=await call('generate-sql',{...request,question,...context,engineSettings:settings,
      ...(classification.prediction_needed===true ? {forecastHistory:true} : {})})
    if(draft.status==='NEEDS_SELECTION'){
      const value=draft.kind==='value'
      const name=draft.name ? '“'+draft.name+'”' : 'that name'
      if(!draft.choices?.length){
        const reason=draft.approximate?'I couldn’t find an exact match for ':'I found several matches for '
        return pause(reason+name+'. Could you enter the full name?',state,undefined,draft.name,'name')
      }
      const prompt=value ? 'Which option should I use for '+name+'?' :
        draft.approximate ? 'I didn’t find an exact match for '+name+'. Did you mean one of these?' :
        'I found more than one match for '+name+'. Which one did you mean?'
      return pause(prompt,state,draft.choices.map(c=>({
        label:value ? c.value : c.label,
        detail:value ? (c.keep?'Use my exact wording':undefined) : [...(c.details||[]),'#'+c.id].join(' · '),
        selection:value ? {valueSelections:[...(state.valueSelections||[]),c.id]} : {selectedRecordId:c.id}
      })),draft.name,value?'value':'record')
    }
    const metadata=draft.generation?.metadata
    if(metadata?.review?.status!=='Passed'){
      const {nextReview}=await import('../demo-application/review-flow.mjs')
      const review=nextReview(metadata?.review,asked)
      if(review?.status==='Blocked')return {error:'I couldn’t verify the answer. Please rephrase your question.'}
      const followup=review?.asked && safeText(review.question)
      if(followup){
        state.asked=review.asked
        if(metadata.resolvedRecord?.id!=null)state.selectedRecordId=metadata.resolvedRecord.id
        if(state.selectedRecordId!=null || state.valueSelections)state.selectionQuestion??=question
      }
      if(followup) return pause(followup.replace(/\b\w+_\w+\b/g,s=>s.replaceAll('_',' ')),state)
      return {error:'I couldn’t verify the answer. Please try again.'}
    }
    if(draft.mode!=='READ' || !draft.sql) return {error:'I couldn’t read this information.'}
    progress('Checking access and retrieving your information…')
    const response=await call('secure-query',{...context,question,sql:draft.sql,execute:true,
      selectedRecordId:metadata?.resolvedRecord?.id ?? state.selectedRecordId,
      selectionQuestion:state.selectionQuestion,
      ...(predict && {purpose:'prediction'})})
    if(response.status!=='COMPLETED' || response.tenantRewrite?.finalVerification!=='PASS' || !response.decision?.passed){
      console.warn('Stopped:',response.status,response.executionError?.code)
      return {error:'I couldn’t verify this request. Please rephrase your question.'}
    }
    const {result,resultId}=response
    progress(classification.intent==='ANOMALY_DETECTION'?'Looking for unusual patterns…':predict?'Estimating future trends…':'Preparing your answer…')
    const stored={...context,resultId}
    const optional=async(route,body)=>{try{return await call(route,body)}catch{return null}}
    const [view,analysis,answer]=await Promise.all([
      optional('present-result',{...stored,classification}),
      predict && optional('predict-result',{...stored,classification}),
      !predict && !result.truncated && optional('answer-result',stored)
    ])
    const charts=[]
    function chart(label,spec){
      if(!spec || spec._meta?.chart_type==='none') return
      const {_meta,...grammar}=spec
      charts.push({label,spec:grammar})
    }
    const forecast=analysis?.forecast
    const anomalies=analysis?.anomalies
    const categories=analysis?.strategy_result?.executed && analysis.strategy_result.details?.categories
    const points=(categories?.length ? categories : [{points:forecast?.generated ? forecast.points:[]}])
      .flatMap(group=>(group.points||[]).map(p=>[...(categories?.length?[group.category]:[]),p.label,p.predicted,p.lower_bound??p.lower,p.upper_bound??p.upper]))
    const unusual=anomalies?.evaluated ? [...(anomalies.historical_anomalies||[]),...(anomalies.predictive_warnings||[])]
      .map(p=>[p.label,p.value,p.direction,p.severity]) : null
    chart(points.length?'Forecast chart':'Trend',analysis?.chart?.spec)
    for(const v of view?.views||[]) if(v.available) chart(v.label,v.block?.spec)
    const table={columns:result.columns.map(c=>c.name),rows:result.rows}
    const message=answer?.answered && answer.verification?.passed===true && safeText(answer.answer)
    const summary=analysis?.summary
    const predictionText=summary && ['LLM_VERIFIED','DETERMINISTIC'].includes(summary.mode) && safeText(summary.text)
    const anomalyOnly=classification.intent==='ANOMALY_DETECTION'
    return {table,charts,truncated:result.truncated,
      answer:predict ? predictionText || (points.length ? 'Here are the estimates based on the available history.' :
        anomalyOnly && unusual ? (unusual.length ? 'I found '+unusual.length+' unusual observations.' : 'No unusual observations were found.') : null) : message || null,
      notice:predict && (anomalyOnly ? !unusual : !points.length) ? (anomalyOnly?'Anomaly detection wasn’t available for these results.':'No forecast was produced for these results.') : null,
      forecast:points.length?{columns:[...(categories?.length?['Category']:[]),'Period','Prediction','Lower bound','Upper bound'],rows:points,confidence:forecast?.confidence_level}:null,
      unusual:unusual && {columns:['Period','Value','Direction','Severity'],rows:unusual}}
  }
}
module.exports={createPipeline}
