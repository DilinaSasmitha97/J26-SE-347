const fs=require('fs'),path=require('path'),demo=path.resolve('../demo-application')
process.loadEnvFile(path.join(demo,'.env'))
Object.assign(process.env,{MYSQL_DATABASE:'enterprise_hrms_alpha',DB_TYPE:'mysql',SQLITE_FALLBACK:'false',NER_FAIL_MODE:'closed'})
const express=require('../demo-application/backend/node_modules/express'),jwt=require('../full-product/node_modules/jsonwebtoken')
const secret=require('crypto').randomBytes(32).toString('hex')
const auth={audience:'alpha',issuer:'presentation'}
const gateway=require('../demo-application/backend/src').app
const server=express().use(express.json({limit:'256kb'})).use((req,res,next)=>{
try{req.body.user=jwt.verify(req.headers.authorization,secret,{...auth,algorithms:['HS256']}).user;next()}catch{res.sendStatus(403)}}).use(gateway).listen(0,'127.0.0.1',async()=>{
try{
await Promise.all(['02-manager','03-admin'].map(async key=>{
const profile=k=>require('../demo-application/docs/hrms-policy-variants/'+key+'.'+k+'.json')
const user=profile('user')
let passed=false
const ask=require('../full-product/pipeline.cjs').createPipeline(async(route,b)=>{
if(b.policy){b.policy=profile('policy');b.rules=profile('rules')}
const resp=await fetch('http://127.0.0.1:'+server.address().port+'/api/'+route,{method:'POST',headers:{authorization:jwt.sign({user},secret,{...auth,expiresIn:'60s'}),'Content-Type':'application/json'},body:JSON.stringify(b)})
const v=await resp.json()
if(route==='secure-query'){passed=v.tenantRewrite?.finalVerification==='PASS'&&v.decision?.passed;console.error(key,v.status,passed)}
if(!resp.ok)throw Error(route)
return v})
const question='How many employees are there in total?'
const result=await ask({question})
if(passed && result.table?.rows.length===1&&result.table.rows[0].length===1&&/^\d+$/.test(result.table.rows[0][0])){
fs.writeFileSync(key+'.json',JSON.stringify([{question,result}]))
console.error(key,result.table.rows)}else console.error(key,result.prompt,result.error)
}))
} catch(e){console.error(e.message)}finally{process.exit()}})
