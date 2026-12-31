const {chromium}=require('playwright-core')
const assert=require('node:assert/strict')
async function run(){
 const browser=await chromium.launch({channel:'msedge'})
 try{
 const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:.8})
 page.setDefaultTimeout(4000)
 const requests=[],errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 let response
 await page.route('**/ask',route=>{
   requests.push(route.request().postDataJSON())
   return route.fulfill({json:response})
 })
 await page.goto('http://127.0.0.1:3210')
 const send=async (question,data,selector)=>{
   response=data
   await page.fill('textarea',question)
   await page.keyboard.press('Enter')
   await page.waitForSelector(selector)
 }
 const shot=async name=>{await page.waitForTimeout(450);await page.screenshot({path:'qa/p2-'+name+'.png'})}
 const prompt={kind:'record',ticket:'one',prompt:'Which Alex did you mean?',options:['Alex Lee','Alex Hill'],details:['Operations','Finance'],maxReply:100}
 const result=(columns,rows)=>({table:{columns,rows},charts:[]})
 await send('When did Alex join?',prompt,'.choice')
 await shot('choose')
 response=result(['name','joined'],[['Alex Hill','2024-01-05']])
 await page.locator('.choice').last().click()
 await page.waitForSelector('.facts')
 assert.equal(requests.length,2)
 assert.equal(requests[1].index,1)
 assert.equal(requests[1].ticket,'one')
 await shot('facts')
 await send('Count employees',{kind:'review',ticket:'two',prompt:'Should I count current or former employees?',maxReply:80},'.inlineReply')
 assert.equal(await page.locator('.choice').count(),0)
 assert.deepEqual(requests.at(-1),{question:'Count employees'})
 await send('Only current employees',result(['employee_count'],[[1240]]),'.metric')
 assert.deepEqual(requests.at(-1),{ticket:'two',reply:'Only current employees'})
 assert.match(await page.innerText('.metric'),/1,240/)
 await send('Find Sam',prompt,'.choice')
 await send('Sam Lee',result(['name'],[]),'.recovery')
 assert.equal(requests.at(-1).reply,'Sam Lee')
 await page.click('.edit')
 assert.equal(await page.inputValue('textarea'),'Find Sam')
 await send('Count teams',{error:'Please try again.'},'.recovery')
 response=result(['team'],[['Operations'],['Finance']])
 await page.getByText('Try again',{exact:true}).click()
 await page.waitForSelector('table')
 assert.deepEqual(requests.at(-1),{question:'Count teams'})
 const lead='The first department has a total of twelve employees.'
 const more='Supporting detail. '.repeat(14)
 await send('Compare teams',{...result(['team','count'],[['North',12],['South',9]]),answer:lead+' '+more},'.comparison')
 assert.equal((await page.innerText('.summaryText')).trim(),lead)
 assert.equal(await page.locator('.comparison td').last().innerText(),'9')
 await page.click('summary')
 assert.equal((await page.innerText('details p')).trim(),more.trim())
 const history=result(['Month','Payroll'],[['April',86],['May',97]])
 await send('Forecast payroll',{...history,forecast:{columns:['Period','Prediction','Lower bound','Upper bound'],rows:[['June',100,90,110]]},answer:'Forecast details'},'.estimates')
 assert.match(await page.innerText('.estimates'),/June\s*100/)
 await page.click('summary')
 await page.getByText('Forecast details').waitFor()
 await send('Forecast again',{...history,notice:'No forecast was produced for these results.'},'.notice')
 assert.deepEqual(errors,[])
 console.log('Phase 2 checks passed')
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})