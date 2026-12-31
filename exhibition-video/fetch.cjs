const fs=require('fs'),origin='http://127.0.0.1:3210'
async function ask(body){return (await fetch(origin+'/ask',{method:'POST',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify(body)})).json()}
async function query(key,question,reply){
 let result=await ask({question}),list=[{question,result}]
 console.log(key,result.prompt,result.error,result.table?.columns)
 if(result.ticket && !result.options){
   result=await ask({ticket:result.ticket,reply})
   list.push({question:reply,result})
 }
 if(result.table && !result.table.columns.some(c=>/name|email|phone/i.test(c)&&!/department/i.test(c))){
 console.log(key,result.table.columns,result.charts?.map(c=>c.label),result.table.rows.slice(0,2))
 fs.writeFileSync(key+'.json',JSON.stringify(list))
 }else console.log(result.prompt,result.error)
}
;(async()=>{
await query('departments','How many employees are in each department? Show a bar chart.','Include all employees, grouped by department.')
await query('recent','How many employees joined recently?','During 2025.')
})()
