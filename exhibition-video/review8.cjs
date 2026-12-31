const {bundle}=require('@remotion/bundler')
const {selectComposition,renderStill,openBrowser}=require('@remotion/renderer')
const path=require('path'),fs=require('fs')
const out=path.join(require('os').homedir(),'Videos','TrustQL-V8')
;(async()=>{
const publicDir=path.join(out,'public')
const serveUrl=await bundle({entryPoint:path.resolve(__dirname,'v8.jsx'),publicDir,enableCaching:false})
const browserExecutable='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const puppeteerInstance=await openBrowser('chrome',{browserExecutable})
try{
const opts={serveUrl,browserExecutable,puppeteerInstance}
const composition=await selectComposition({...opts,id:'TrustQLV8'})
const times=[2,6,10,15,21,25,34,43,46,54,58,60,73,81,86,93.8,101,106,109,117]
for(const [i,t] of times.entries()){
 await renderStill({...opts,composition,frame:Math.round(t*24),output:path.join(out,'frame'+i+'.png')})
}
}finally{await puppeteerInstance.close({silent:true})}
const {execFileSync}=require('child_process')
const ffmpeg=execFileSync('python',['-c','import imageio_ffmpeg;print(imageio_ffmpeg.get_ffmpeg_exe())'],{encoding:'utf8'}).trim()
execFileSync(ffmpeg,
 ['-loglevel','error','-y','-i','frame%d.png','-vf','scale=480:270,tile=4x5','-frames:v','1','Review.png'],{cwd:out})
})()
