const path = require('node:path')
const {spawn} = require('node:child_process')
const {randomBytes} = require('node:crypto')
const jwt = require('jsonwebtoken')
const {setTimeout: delay} = require('node:timers/promises')
const demo = path.resolve(__dirname, '../demo-application')
const host = '127.0.0.1'
const port = 3210
const children = []
function stop(code) {
  for (const child of children) child.kill()
  process.exit(code)
}
process.on('SIGINT', () => stop(0))
process.on('SIGTERM', () => stop(0))

function launch(folder, args, check) {
  const cwd = path.join(demo,folder)
  const python = path.join(cwd, folder ? '.venv' : '.ner-venv','Scripts/python.exe')
  const child = spawn(python,args,{cwd, windowsHide:true,stdio:'ignore'})
  children.push(child)
  child.on('error', e => { console.error(e.message); stop(1) })
  child.on('exit', () => { console.error('Service stopped:',check); stop(1) })
  return async () => {
    for(let i=0;i<120;i++){
      await delay(500)
      const r = await fetch('http://'+host+':'+check,{signal:AbortSignal.timeout(1500)}).catch(()=>null)
      if(r?.ok) return
    }
    throw Error('Service did not become ready: '+check)
  }
}

async function main(){
  if(!process.argv.includes('--presentation')) throw Error('Automatic access requires presentation mode.')
  const services = [
    launch('sqlglot-service',['-m','uvicorn','app:app','--host',host,'--port','8001'],'8001/openapi.json'),
    launch('nl-to-sql-service',['-m','uvicorn','api:app','--host',host,'--port','8000'],'8000/api/v1/health'),
    launch('presentation-service',['run_server.py'],'8004/api/v4/health'),
    launch('',['packages/security-validation-layer/pii_service/ner_service.py'],'5002/health')
  ]
  process.loadEnvFile(path.join(demo,'.env'))
  Object.assign(process.env,{MYSQL_DATABASE:'enterprise_hrms_alpha',DB_TYPE:'mysql',SQLITE_FALLBACK:'false',NER_FAIL_MODE:'closed'})
  const express = require('../demo-application/backend/node_modules/express')
  const gateway = require('../demo-application/backend/src').app
  const {getPool} = require('../demo-application/backend/src/services/secureQueryService')
  const [[db]] = await getPool().query('SELECT DATABASE() AS name')
  if(db.name !== 'enterprise_hrms_alpha') throw Error('Alpha is required')
  await Promise.all(services.map(check=>check()))
  const secret = randomBytes(32).toString('hex')
  const identity=require('../demo-application/docs/hrms-policy-variants/03-admin.user.json')
  const claims={audience:'alpha',issuer:'presentation'}
  const internal = express().use(express.json({limit:'256kb'})).use((req,res,next)=>{
    try {
      const session=jwt.verify(req.headers.authorization,secret,{...claims,algorithms:['HS256']})
      req.body.user=session.user
      next()
    } catch { res.sendStatus(403) }
  }).use(gateway)
  const listener = internal.listen(0,host,()=>{
    const ask = require('./pipeline.cjs').createPipeline(async (route,body)=>{
      const r = await fetch('http://'+host+':'+listener.address().port+'/api/'+route,{
        method:'POST',headers:{'Content-Type':'application/json',authorization:jwt.sign({user:identity},secret,{...claims,expiresIn:'60s'})},
        body:JSON.stringify(body),signal:AbortSignal.timeout(260000)
      })
      const data = await r.json()
      if(!r.ok) { console.warn(route,r.status,data.code); throw Error(route) }
      return data
    })
    const web = express()
    web.use((req,res,next)=>{
      res.set('Cache-Control','no-store')
      res.set('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; script-src 'self' 'unsafe-eval'")
      if(req.headers.host!==host+':'+port) return res.sendStatus(403)
      next()
    })
    web.post('/ask',express.json({limit:'16kb'}),async(req,res)=>{
      if(req.headers.origin!=='http://'+host+':'+port || !req.is('application/json')) return res.sendStatus(403)
      const stream=req.headers.accept==='application/x-ndjson'
      if(stream) res.type('application/x-ndjson')
      const send=event=>res.write(JSON.stringify(event)+'\n')
      let data
      try { data=await ask(req.body,stream?progress=>send({progress}):undefined) }
      catch(e){
        console.warn('Question failed',e.message)
        if(!stream) res.status(503)
        data={error:e.message==='generate-sql'?'I couldn’t finish checking your question. Please try again.':'I couldn’t complete that question. Please try again.'}
      }
      if(stream){send({data});res.end()}
      else res.json(data)
    })
    web.use(express.static(path.join(__dirname,'dist')))
    web.use((err,req,res,next)=>res.sendStatus(400))
    web.listen(port,host,()=>console.log('Alpha ready at http://127.0.0.1:3210')).on('error',()=>stop(1))
  })
}
main().catch(e=>{console.error(e.message);stop(1)})
