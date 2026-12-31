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
const key='03-admin'
const profile=k=>require('../demo-application/docs/hrms-policy-variants/'+key+'.'+k+'.json')
const user=profile('user')
for(const sql of [
"SELECT COUNT(*) AS payments, COUNT(DISTINCT p.employee_id) AS people FROM payroll_records p WHERE p.tenant_id=101 AND p.payment_status='PAID' AND p.paid_date >= '2026-03-01' AND p.paid_date < '2026-04-01'",
"SELECT b.bank_name, COUNT(*) AS payments FROM payroll_records p INNER JOIN employee_bank_accounts b ON b.bank_account_id=p.bank_account_id AND b.tenant_id=p.tenant_id WHERE p.tenant_id=101 AND b.tenant_id=101 AND p.payment_status='PAID' AND p.paid_date >= '2026-03-01' AND p.paid_date < '2026-04-01' GROUP BY b.bank_name ORDER BY payments DESC LIMIT 3"
]){
const resp=await fetch('http://127.0.0.1:'+server.address().port+'/api/secure-query',{method:'POST',headers:{authorization:jwt.sign({user},secret,{...auth,expiresIn:'60s'}),'Content-Type':'application/json'},body:JSON.stringify({sql,policy:profile('policy'),rules:profile('rules'),question:'March 2026 paid payroll counts',execute:true})})
const v=await resp.json()
if(v.tenantRewrite?.finalVerification==='PASS'&&v.decision?.passed&&v.status==='COMPLETED')console.log('verified',v.result.rows)
else console.log(v.status,resp.status)
}
} catch(e){console.error(e.message)}finally{process.exit()}})
