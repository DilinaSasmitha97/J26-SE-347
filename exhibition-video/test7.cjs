const {chromium}=require('../full-product/node_modules/playwright-core'),fs=require('fs')
;(async()=>{const b=await chromium.launch({channel:'msedge'});try{
for(const k of ['recent','paid6','banks6','03-admin','02-manager','departments','projection']){
const p=await b.newPage();p.setDefaultTimeout(60000)
const items=require('./'+k+'.json')
await p.route('**/ask',r=>{const body=r.request().postDataJSON();return r.fulfill({json:items.find(i=>i.question===(body.question||body.reply)).result})})
await p.goto('http://127.0.0.1:3210')
for(const item of items){
await p.locator('textarea:visible').first().fill(item.question)
await p.locator('button[aria-label^="Send"]:visible').first().click()
await p.locator(item.result.prompt?'.clarify':'article').first().waitFor()
await p.waitForTimeout(1100)}
if(k==='departments'||k==='banks6'){await p.locator('.chart svg').first().waitFor();await p.getByText('Table',{exact:true}).first().click();if(k==='departments')await p.locator('input[type=search]').fill('Engineering')}
if(k==='projection'){await p.getByText('Past data',{exact:true}).first().click();await p.locator('tbody').first().waitFor();await p.getByText('Forecast chart',{exact:true}).first().click();await p.locator('.zoom').first().click();await p.locator('dialog svg').first().waitFor()}
const body=await p.locator('article').innerText()
for(const value of ({recent:['940'],paid6:['3,501','3,472'],banks6:['460','455','453'],'03-admin':['6,505'],'02-manager':['267'],departments:['1,737','486'],projection:['1.35B','Oct 2026','Dec 2026']})[k])require('node:assert')(body.includes(value),k+' missing '+value)
console.log(k,'passed');await p.close()
}}finally{await b.close()}})()
