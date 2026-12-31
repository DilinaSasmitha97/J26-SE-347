const {chromium}=require('../full-product/node_modules/playwright-core')
const {pathToFileURL}=require('url')
const path=require('path'),assert=require('node:assert/strict')
const out=path.join(require('os').homedir(),'Videos','TrustQL-V8')
;(async()=>{
  const b=await chromium.launch({channel:'msedge'})
  try{
    const page=await b.newPage({viewport:{width:1280,height:720}})
    await page.goto(pathToFileURL(path.join(out,'Play-TrustQL.html')).href)
    await page.evaluate(()=>{
      const v=document.querySelector('video')
      v.muted=true
      v.textTracks[0].mode='showing'
      return v.play()
    })
    await page.waitForFunction(()=>document.querySelector('video').textTracks[0].cues?.length===30)
    const info=await page.evaluate(()=>{
      const v=document.querySelector('video')
      return [v.videoWidth,v.videoHeight,v.duration]
    })
    assert.deepEqual(info,[1920,1080,120])
    console.log(info)
    for(const [t,phrase] of [[4,'organizational'],[20,'MySQL'],[32,'ambiguity'],[53,'masking'],[63,'isolation'],[83,'interactive'],[100,'prediction'],[116,'privacy']]){
      await page.evaluate(t=>document.querySelector('video').currentTime=t,t)
      await page.waitForFunction(t=>{
        const v=document.querySelector('video')
        return !v.seeking && v.currentTime>t+.1 && v.readyState>=2
      },t)
      const cue=await page.evaluate(()=>document.querySelector('video').textTracks[0].activeCues[0]?.text)
      console.log(t,cue)
      assert(cue?.includes(phrase))
    }
    await page.waitForFunction(()=>document.querySelector('video').ended)
    console.log('Playback through closing frame passed')
  }finally{await b.close()}
})()
