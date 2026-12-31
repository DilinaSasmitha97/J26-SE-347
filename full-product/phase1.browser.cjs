const {chromium}=require('playwright-core')
const assert=require('node:assert/strict')
;(async()=>{
 const browser=await chromium.launch({channel:'msedge'})
 try{
 for(const mobile of [false,true]){
 const page=await browser.newPage({viewport:mobile?{width:375,height:760}:{width:1280,height:800},deviceScaleFactor:0.65,reducedMotion:mobile?'reduce':'no-preference'})
 page.setDefaultTimeout(3500)
 await page.goto('http://127.0.0.1:3210')
 const shot=async name=>{await page.waitForTimeout(470);await page.screenshot({path:'qa/phase1-'+name+mobile+'.png'})}
 await shot('home')
 let release
 const hold=new Promise(resolve=>release=resolve)
 await page.route('**/ask',async route=>{
 if(route.request().postDataJSON().question==='First'){
 await hold
 return route.fulfill({json:{error:'Late reply'}})
 }
 return route.fulfill({contentType:'application/x-ndjson',body:[{progress:'Understanding your question...'},{progress:'Preparing your answer...'}].map(x=>JSON.stringify(x)+'\n').join('')})
 })
 const ask=async q=>{await page.fill('textarea',q);await page.keyboard.press('Enter')}
 await ask('First')
 await page.waitForSelector('.stop')
 await shot('busy')
 await page.click('.stop')
 await ask('Second')
 release()
 await page.locator('.response .edit').waitFor()
 assert.equal(await page.getByText('Late reply').count(),0)
 assert.equal(await page.locator('aside,.history,.clear').count(),0)
 assert.equal(await page.getByText('First',{exact:true}).count(),0)
 await page.getByRole('button',{name:'New question'}).click()
 await page.waitForSelector('.welcome')
 assert.equal(await page.locator('article').count(),0)
 await page.close()
 console.log('Passed',mobile)
 }
 }finally{await browser.close()}
})()