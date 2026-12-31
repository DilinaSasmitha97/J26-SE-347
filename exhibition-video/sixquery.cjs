const fs=require('fs'),origin='http://127.0.0.1:3210'
async function ask(body){return (await fetch(origin+'/ask',{method:'POST',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify(body)})).json()}
async function query(key,question,reply){
 let result=await ask({question}),list=[{question,result}]
 if(result.ticket && !result.options && reply){
 console.log(key,result.prompt)
 result=await ask({ticket:result.ticket,reply})
 list.push({question:reply,result})
 }
 if(result.table && result.table.rows.length<=5 && result.table.columns.every(c=>!/employee_id|number_|account|email|phone|person|contact|first_name|last_name/i.test(c)) && result.table.rows.every(row=>row.every(v=>/^\d{1,6}$/.test(v)||key==='banks6'&&/^[A-Za-z .&()-]{3,60}$/.test(v)))){
 console.log(key,result.table,result.answer,result.charts?.map(c=>c.label))
 fs.writeFileSync(key+'.json',JSON.stringify(list.map(({question,result})=>({question,result:{...result,ticket:undefined}}))))
 }else console.log(key,result.prompt,result.error,result.table?.columns)
}

query('paid6','How many payments went out in March 2026, and how many different employees were paid?','Count paid payroll records and distinct employees by payment date, including all payroll runs.')
query('banks6','Which three banks handled the most payroll payments in March 2026? Show the number of payments for each.','Use the payment date for paid payroll records. Group by bank name only.')
