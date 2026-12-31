const {chromium}=require('playwright-core')
const assert=require('node:assert/strict')
const fs=require('node:fs')
async function run(){
 const browser=await chromium.launch({channel:'msedge'})
 try{
 const page=await browser.newPage({viewport:{width:1200,height:850},deviceScaleFactor:.75,hasTouch:true})
 page.setDefaultTimeout(5000)
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 const history=Array.from({length:9},(_,i)=>({month:'2020-0'+(i+1)+'-01',cost:100+i*3}))
 const future=[10,11,12].map(i=>({month:'2020-'+i+'-01',forecast:125,lower:110,upper:140}))
 const layer=(values,mark,field,extra={})=>({data:{values},mark,encoding:{x:{field:'month',type:'temporal'},y:{field,type:'quantitative'},...extra}})
 const spec={$schema:'https://vega.github.io/schema/vega-lite/v5.json',autosize:{type:'fit',contains:'padding'},height:320,title:'Total Gross Pay: history and 3-month forecast',layer:[
 layer(history,{type:'line',point:true,color:'#4C78A8'},'cost'),
 layer(future,{type:'area',opacity:.18,color:'#F58518'},'lower',{y2:{field:'upper'}}),
 layer(future,{type:'line',point:true,color:'#F58518',strokeDash:[6,4]},'forecast')
 ]}
 const data={charts:[{label:'Forecast chart',spec}],forecast:{columns:['Period','Prediction','Lower bound','Upper bound'],rows:future.map(Object.values)},table:{columns:['Month','Cost'],rows:history.map(Object.values)}}
 await page.route('**/ask',r=>r.fulfill({json:data}))
 await page.goto('http://127.0.0.1:3210')
 await page.fill('textarea','Forecast payroll for the next three months')
 await page.keyboard.press('Enter')
 const button=name=>page.getByRole('button',{name,exact:true})
 const plot=page.locator('.plotViewport').first()
 const shot=async name=>{await page.waitForTimeout(450);await page.screenshot({path:'qa/p3-'+name+'.png'})}
 await page.waitForSelector('.dateGap')
 await page.waitForSelector('.chart svg')
 await plot.press('ArrowRight')
 await shot('desktop')
 console.log(await page.innerText('.guide'))
 const rect=await plot.boundingBox()
 await page.mouse.move(rect.x+150,rect.y+135)
 await page.mouse.down()
 await page.mouse.move(rect.x+410,rect.y+135,{steps:5})
 await page.mouse.up()
 await page.waitForFunction(()=>document.querySelector('.plotViewport').scrollWidth>1200)
 await button('Reset').click()
 await button('Show Prediction range').click()
 await page.waitForSelector('.mark-area',{state:'detached'})
 await button('Latest half').click()
 await button('Reset').click()
 const [download]=await Promise.all([page.waitForEvent('download'),button('Download PNG').click()])
 assert.equal(fs.readFileSync(await download.path()).toString('ascii',1,4),'PNG')
 await button('Expand chart').click()
 await button('2×').click()
 await page.waitForSelector('dialog svg')
 await page.keyboard.press('Escape')
 await page.setViewportSize({width:390,height:844})
 await page.waitForTimeout(700)
 await plot.tap()
 await shot('mobile')
 await page.waitForSelector('.guide')
 await button('Estimates').click()
 assert.equal(await page.locator('tbody tr').count(),3)
 await button('Past data').last().click()
 assert.equal(await page.locator('tbody tr').count(),9)
 const bars=[{team:'Operations',count:10,bar:'##########'},{team:'Finance',count:7,bar:'#######'}]
 data.charts=[{label:'Bar chart',spec:{data:{values:bars},mark:{type:'bar'},encoding:{
   x:{field:'team',type:'nominal'},y:{field:'count',type:'quantitative'},
   color:{field:'bar',type:'nominal'},xOffset:{field:'bar'}
 }}}]
 delete data.forecast
 data.table={columns:Object.keys(bars[0]),rows:bars.map(Object.values)}
 await page.fill('textarea','Compare team sizes')
 await page.keyboard.press('Enter')
 await button('Bar chart').waitFor()
 await page.waitForSelector('.mark-rect path')
 assert.equal(await page.locator('.role-legend').count(),0)
 await shot('bars')
 await button('Table').click()
 await page.getByText('##########',{exact:true}).waitFor()
 assert.deepEqual(errors,[])
 console.log('Chart tests passed')
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})