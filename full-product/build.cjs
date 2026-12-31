const path=require('node:path')
const fs=require('node:fs')
const brand=require('./brand.json')
const modules=path.resolve(__dirname,'../demo-application/frontend/node_modules')
require(path.join(modules,'esbuild')).buildSync({
  absWorkingDir:__dirname,entryPoints:['app.jsx'],bundle:true,outdir:'dist',minify:true,
  nodePaths:[modules],splitting:true,format:'esm',target:'es2022'
})
fs.copyFileSync(path.join(__dirname,'index.html'),path.join(__dirname,'dist/index.html'))
fs.copyFileSync(path.join(__dirname,brand.icon),path.join(__dirname,'dist/brand.svg'))
