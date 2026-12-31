// Keep large assets outside the V7 project. Reuse its shot timings only.
const fs=require('fs'),path=require('path'),http=require('http')
const brand=require('../full-product/brand.json')
const out=path.join(require('os').homedir(),'Videos','TrustQL-V8')
const dist=path.resolve(__dirname,'../full-product/dist')
const read=file=>fs.readFileSync(path.join(__dirname,file),'utf8')
fs.mkdirSync(path.join(out,'public'),{recursive:true})
const logo=read('../full-product/'+brand.icon)
if(logo!==fs.readFileSync(path.join(dist,'brand.svg'),'utf8'))throw Error('Build full-product first')
fs.writeFileSync(path.join(out,'public',brand.icon),logo)
const server=http.createServer((req,res)=>{
 const f=path.basename(req.url)||'index.html'
 if(!fs.existsSync(path.join(dist,f))){res.writeHead(404);return res.end()}
 res.setHeader('Content-Type',({js:'text/javascript',css:'text/css',svg:'image/svg+xml',html:'text/html'})[f.split('.').pop()]||'application/octet-stream')
 res.end(fs.readFileSync(path.join(dist,f)))
})
server.listen(0,'127.0.0.1',async()=>{
 try{
 process.chdir(out)
 for(const file of ['capture6.cjs','take.cjs']){
 if(process.argv.includes('--resume') && file==='capture6.cjs')continue;const script=read(file).split('}finally{')[0]
 .replace("require('./brand.json')","require('../full-product/brand.json')")
 .replace('3210',String(server.address().port))
 .replace(/^await p.route\('\*\*\/brand.svg'.*$/m,'')
 .replace(/^await loc\('\.topbar span'.*$/m,`if(await loc('.topbar span').innerText()!==brand.name || !await p.evaluate(()=>[...document.images].every(i=>i.naturalWidth)))throw Error('Brand mismatch')`)
 .replace("'masked',",'').replace(/await fresh\(19.6[^]*?await fresh\(34\)/,'await fresh(34)')
 const key=file==='take.cjs'?'take':'payroll6'
 await new Function('require',script+`
 if(index!==Q.length)throw Error('Incomplete replay')
 fs.writeFileSync('${key}.json',JSON.stringify({shots,cursor}))
 }finally{await b.close()}}
 return run()`)(require)
 }
 fs.writeFileSync(path.join(out,'public','reverse.svg'),logo.replace('#005632','#f6f7f2').replace('white','#082c26'));const film=read('v7.jsx').replace('ExhibitV7','TrustQLV8')
 .replace('./brand.json','../full-product/brand.json')
 .replaceAll("filter:'brightness(0) invert(1)'","").replaceAll("staticFile(brand.icon)","staticFile('reverse.svg')")
 .replace(/import (base|payroll) from '\.\/(take|payroll6).json'/g,(_,name,file)=>'const '+name+'='+fs.readFileSync(file+'.json','utf8'))
 fs.writeFileSync(path.join(__dirname,'v8.jsx'),film)
 }finally{server.close()}
})

