const {chromium}=require('playwright-core')
const assert=require('node:assert/strict')
async function test(){
 const browser=await chromium.launch({channel:'msedge',headless:true})
 try{
 const page=await browser.newPage({viewport:{width:1280,height:800}})
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 page.on('console',m=>{if(m.type()==='error') console.log(m.text().slice(0,90))})
 await page.goto('http://127.0.0.1:3210')
 const shot=async name=>{await page.waitForTimeout(600);await page.screenshot({path:'qa/'+name+'.png'})}
 const button=name=>page.getByRole('button',{name,exact:true})
 await shot('opening')
 await page.setViewportSize({width:390,height:844})
 await shot('mobile')
 await page.setViewportSize({width:1280,height:800})
 if(process.argv.includes('--forecast')){
   await page.locator('textarea').fill('Forecast our monthly payroll costs for the next three months')
   await button('Send question').click()
   await page.locator('.loading').waitFor({state:'hidden',timeout:300000})
   await page.waitForTimeout(1200)
   await shot('forecast')
   await button('Expand chart').click({timeout:5000})
   await button('2×').click()
   await page.locator('dialog .chart svg').waitFor()
   await shot('zoom')
   await button('Close chart').click()
   await page.setViewportSize({width:390,height:844})
   await shot('forecastMobile')
   await page.setViewportSize({width:1280,height:800})
   await button('New question').click()
 }
 if(process.argv.includes('--clarify')){
   const submit=async text=>{
     await page.locator('textarea').fill(text)
     await page.locator('textarea').press('Enter')
     await page.locator('.clarify').waitFor({timeout:120000})
   }
   await submit('When did Kasun join?')
   await shot('name')
   await submit('Kasun Perera')
   assert.equal(await page.locator('.choice').count(),4)
   await shot('choices')
   await page.locator('.choice').first().click()
   await page.locator('.loading').waitFor({state:'hidden',timeout:260000})
   console.log('Selection response',await page.locator('.response section,.response p,.clarify').count(),
     'errors',await page.locator('.edit').count(),'further questions',await page.locator('.clarify').count())
   assert.equal(await page.locator('.edit').count(),0)
   await button('New question').click()
 }
 if(process.argv.includes('--live')){
 await page.locator('textarea').fill('How many employees are there in each department? Show a bar chart.')
 await button('Send question').click()
 await page.locator('.loading').waitFor({state:'hidden',timeout:260000})
 if(await page.locator('.clarify').count()){
   await shot('review')
   await page.getByLabel('Your reply').fill('Count all employees including former employees, grouped by department. Show the count for each department as a bar chart.')
   await button('Send reply').click()
   await page.locator('.loading').waitFor({state:'hidden',timeout:260000})
   console.log('Answered reviewer clarification')
 }
 await page.waitForTimeout(1400)
 await shot('answer')
 assert.equal(await page.locator('.chart svg').count(),1)
 await button('Table').click({timeout:4000})
 await button('Next page').click()
 await page.locator('th button').first().click()
 await page.locator('input').fill('a')
 await shot('table')
 await button('New question').click()
 }
 assert.deepEqual(errors,[])
 }finally{await browser.close()}
}
test().catch(e=>{console.error(e.message);process.exitCode=1})
