const {chromium}=require('../full-product/node_modules/playwright-core')
const {pathToFileURL}=require('url')
const assert=require('node:assert/strict')
;(async()=>{
const browser=await chromium.launch({channel:'msedge'})
try{
const p=await browser.newPage()
await p.goto(pathToFileURL(require('path').resolve('Play-ExhibitV7.html')).href)
await p.evaluate(()=>{document.querySelector('video').textTracks[0].mode='showing'})
await p.waitForFunction(()=>{const v=document.querySelector('video');return v.readyState>=2 && v.textTracks[0].cues?.length>10})
const info=await p.evaluate(async()=>{
 const v=document.querySelector('video');v.muted=true;await v.play()
 return [v.videoWidth,v.videoHeight,v.duration,v.textTracks[0].cues.length]
})
console.log(info)
assert.deepEqual(info.slice(0,2),[1920,1080]);assert(Math.abs(info[2]-120)<.08)
for(const t of [3.5,23,45,58,60,71,80,104,117]){
 await p.evaluate(t=>{document.querySelector('video').currentTime=t},t)
 await p.waitForFunction(t=>{const v=document.querySelector('video');return !v.seeking && !v.error && v.currentTime>t+.1 && v.readyState>=2},t)
 console.log(t,await p.evaluate(()=>document.querySelector('video').textTracks[0].activeCues[0]?.text))
}
}finally{await browser.close()}
})()
