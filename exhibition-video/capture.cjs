const {chromium}=require('../full-product/node_modules/playwright-core')
const fs=require('fs'),brand=require('./brand.json')
const recent=require('./recent.json'),dept=require('./departments.json')
async function run(){
const b=await chromium.launch({channel:'msedge'})
try{
const p=await b.newPage({viewport:{width:1280,height:720},deviceScaleFactor:1.5})
p.setDefaultTimeout(10000)
let queue=[...recent,...dept]
await p.route('**/ask',r=>{const item=queue.shift(),req=r.request().postDataJSON()
if((req.question||req.reply)!==item.question)throw Error('unexpected question')
return r.fulfill({json:item.result})})
await p.route('**/brand.svg',r=>r.fulfill({path:'public/'+brand.icon}))
await p.goto('http://127.0.0.1:3210')
await p.addStyleTag({content:'*{caret-color:transparent!important}'})
async function snap(n){
await p.waitForTimeout(480)
await p.locator('.topbar span').evaluate((e,name)=>{e.lastChild.textContent=name},brand.name)
await p.screenshot({path:'public/'+n+'.png'})}
const input=p.locator('textarea')
await snap('home')
await input.fill(recent[0].question);await snap('ask')
await input.press('Enter');await p.waitForSelector('.clarify');await snap('clarify')
await input.fill(recent[1].question);await snap('reply');await input.press('Enter');await p.waitForSelector('.metric');await snap('count')
await p.click('.new');await input.fill(dept[0].question);await snap('depart')
await input.press('Enter');await p.waitForSelector('.chart svg');await snap('bars')
await p.locator('.plotViewport').evaluate(e=>e.scrollIntoView({block:'center'}))
await snap('full')
console.log(await p.locator('.role-frame > g').count());const bars=p.locator('.mark-rect path')
for(const i of [0,1,2]){await p.locator('.plotViewport').press('ArrowRight');await p.waitForTimeout(120);console.log(await p.locator('.guide').allTextContents());await snap('hover'+i)}
await p.getByRole('button',{name:'Table',exact:true}).click()
await p.locator('section').evaluate(e=>e.scrollIntoView({block:'start'}))
await snap('table')
await p.fill('input[type=search]','Engineering');await snap('filter')
}finally{await b.close()}}
run()


