const {chromium}=require('../full-product/node_modules/playwright-core'),fs=require('fs'),brand=require('./brand.json')
const out='public/payroll6';fs.mkdirSync(out,{recursive:true})
const shots=[],cursor=[]
async function run(){
const b=await chromium.launch({channel:'msedge'})
try{
const p=await b.newPage({viewport:{width:1120,height:700},deviceScaleFactor:1.75})
p.setDefaultTimeout(6500)
const Q=['paid6','banks6'].flatMap(k=>require('./'+k+'.json'))
let index=0,release
await p.route('**/ask',async r=>{
let item=Q[index++],body=r.request().postDataJSON()
if((body.question||body.reply)!==item.question) throw Error('Replay mismatch')
await new Promise(res=>release=res)
await r.fulfill({json:item.result})})
await p.route('**/brand.svg',r=>r.fulfill({path:'public/'+brand.icon}))
await p.goto('http://127.0.0.1:3210')
await p.addStyleTag({content:'*{caret-color:transparent!important;scrollbar-width:none!important}'})
const wait=ms=>p.waitForTimeout(ms),loc=s=>p.locator(s).first()
async function snap(t,pause=0){
await wait(pause)
await loc('.topbar span').evaluate((e,n)=>e.lastChild.textContent=n,brand.name)
let path=out+'/'+shots.length+'.jpg'
await p.screenshot({path,quality:95})
shots.push([t,path.substring(7)])
}
async function hit(t,s,stay=false){
let el=typeof s==='string'?loc(s):s
await el.scrollIntoViewIfNeeded()
let r=await el.boundingBox()
let x=r.x+r.width*.54,y=r.y+r.height*.52
cursor.push([t,x,y,!stay])
await p.mouse.move(x,y)
if(!stay)await el.click()
}
async function type(t,d,q,sel='textarea'){
let el=loc(sel);await el.focus()
let n=Math.round(d*6)
for(let i=1;i<=n;i++){await el.fill(q.slice(0,Math.ceil(q.length*i/n)));await snap(t+d*i/n,25)}
}
async function ask(t,d,res,reply=false){
const q=Q[index].question
await type(t,d,q)
await hit(t+d+.6,reply?'button[aria-label="Send reply"]':'button[aria-label="Send question"]')
await snap(t+d+.67,410)
release()
await loc(res).waitFor()
await snap(t+d+1.65,650)
console.log(t,shots.length)
}
async function fresh(t){await hit(t,'.new');await snap(t+.18,380)}
async function scroll(t,selector){
let el=loc(selector)
let [start,goal]=await el.evaluate(e=>{let a=document.querySelector('article');return [a.scrollTop,a.scrollTop+e.getBoundingClientRect().top-a.getBoundingClientRect().top-8]})
for(let i=1;i<=9;i++){await loc('article').evaluate((a,v)=>a.scrollTo({top:v,behavior:'instant'}),start+(goal-start)*(1-Math.pow(1-i/9,3)));await snap(t+i*.07,25)}
}
await snap(0,600)
await ask(.4,6.2,'.facts')
await fresh(16)
await ask(16.6,6.5,'.chart svg')
await scroll(26,'section')
await hit(29,'nav button:text-is("Table")');await snap(29.1,550)
}finally{fs.writeFileSync('payroll6.json',JSON.stringify({shots,cursor}));await b.close()}}
run().catch(e=>{console.error(e.message);process.exitCode=1})
