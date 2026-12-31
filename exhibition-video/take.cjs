const {chromium}=require('../full-product/node_modules/playwright-core'),fs=require('fs'),brand=require('./brand.json')
const out='public/take';fs.mkdirSync(out,{recursive:true})
const shots=[],cursor=[]
async function run(){
const b=await chromium.launch({channel:'msedge'})
try{
const p=await b.newPage({viewport:{width:1120,height:700},deviceScaleFactor:1.75})
p.setDefaultTimeout(6500)
const Q=['03-admin','02-manager','masked','recent','departments','projection'].flatMap(k=>require('./'+k+'.json'))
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
await ask(.4,3.8,'.metric')
await fresh(10)
await ask(10.7,3,'.metric')
await fresh(19.6)
await ask(20.1,5.4,'table')
await scroll(29,'section')
await fresh(34)
await ask(34.6,3.4,'.clarify')
await hit(43,'textarea')
await ask(43.3,1.45,'.metric',true)
await fresh(51)
await ask(51.6,4.9,'.chart svg')
await scroll(60,'section')
await hit(62,'.zoom');await snap(62.2,850)
await hit(65,'dialog button:text-is("2×")');await snap(65.1,750)
await hit(68,'dialog button:text-is("Reset")');await snap(68.2,650)
await hit(69.8,'dialog header button');await snap(70,450)
await hit(71,'nav button:text-is("Table")');await snap(71.1,450)
await hit(73,'input[type=search]')
await type(73.35,1.8,'Engineering','input[type=search]')
await snap(75.35,450)
await fresh(80)
await ask(80.6,8.7,'.estimates')
await scroll(95,'section')
await hit(97,'.zoom');await snap(97.2,800)
await hit(103,'dialog header button');await snap(103.2,450)
await hit(104.3,'nav button:text-is("Past data")');await snap(104.45,550)
await hit(108,'nav button:text-is("Estimates")');await snap(108.2,600)
await hit(113,'nav button:text-is("Forecast chart")');await snap(113.1,750)
await hit(114,'.zoom');await snap(114.2,750)
}finally{fs.writeFileSync('take.json',JSON.stringify({shots,cursor}));await b.close()}}
run().catch(e=>{console.error(e.message);process.exitCode=1})
