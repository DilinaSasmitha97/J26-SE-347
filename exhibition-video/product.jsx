import React from 'react'
import {AbsoluteFill,Composition,Img,registerRoot,staticFile,useCurrentFrame} from 'remotion'
import take from './take.json'
import brand from './brand.json'
const sm=x=>x<0?0:x>=1?1:x*x*(3-2*x)
const mix=(a,b,k)=>a+(b-a)*k
const keys=[[0,1,560,350],[1.4,1.29,560,360],[4.8,1.29,560,360],[5.5,1,560,350],[6.6,1,560,350],[7.6,1.56,366,252],[8.8,1.56,366,252],[9.6,1,560,350],[11,1,560,350],[12,1.29,560,360],[14.3,1.29,560,360],[15,1,560,350],[16,1,560,350],[17,1.56,366,252],[18.4,1.56,366,252],[19.2,1,560,350],[20.4,1,560,350],[21.4,1.3,560,365],[26,1.3,560,365],[26.8,1,560,350],[29.8,1,560,350],[30.8,1.42,407,325],[32.7,1.42,407,325],[33.5,1,560,350],[35,1,560,350],[36,1.28,560,355],[38.6,1.28,560,355],[39.6,1,560,350],[40.8,1.35,435,275],[45.4,1.35,435,275],[46.2,1,560,350],[47.3,1,560,350],[48.1,1.4,411,404],[49.7,1.4,411,404],[50.6,1,560,350],[52,1,560,350],[53.3,1.29,560,360],[57,1.29,560,360],[57.7,1,560,350],[71.3,1,560,350],[72.4,1.26,560,278],[78.4,1.26,560,278],[79.4,1,560,350],[80.8,1,560,350],[82.3,1.31,560,355],[89.8,1.31,560,355],[90.5,1,560,350],[91.6,1,560,350],[92.6,1.2,560,292],[94,1.2,560,292],[94.9,1,560,350],[108.3,1,560,350],[109.2,1.25,560,282],[111.8,1.25,560,282],[112.6,1,560,350],[121,1,560,350]]
function Film(){
const t=useCurrentFrame()/24
const i=keys.findIndex(k=>k[0]>t),a=keys[i-1],b=keys[i],u=sm((t-a[0])/(b[0]-a[0]))
const [_,z,x,y]=a.map((v,j)=>mix(v,b[j],u))
const [start,file]=take.shots.filter(k=>k[0]<=t).at(-1)
const role=t<10.18||t>=34.18?'HR administrator':'Department manager'
const end=sm((t-117)/.58)
return <AbsoluteFill style={{background:'#101817',fontFamily:'Segoe UI',color:'#fafafa'}}>
<div style={{position:'absolute',top:34,left:186,width:1548,height:967.5,borderRadius:18,overflow:'hidden'}}>
<div style={{position:'absolute',transformOrigin:'0 0',transform:'translate(774px,483.75px) scale('+z*1548/1120+') translate('+(-x)+'px,'+(-y)+'px)',width:1120,height:700}}>
<Img src={staticFile(file)} style={{width:1120,height:700}}/>
{take.cursor.map(([when,cx,cy],j)=>{
 const d=t-when;if(d<-.7||d>.54)return null
 const v=sm((d+.7)/.64)
 return <div key={j} style={{position:'absolute',left:cx+((cx>600?-125:110)*(1-v)),top:cy+(cy>300?-55:74)*(1-v),opacity:sm((d+.7)*5)*(1-sm((d-.18)*3)),transform:'scale('+(1-.2*Math.exp(-d*d*230))+')'}}>
 {d>=0&&<div style={{width:50,height:50,position:'absolute',left:-25,top:-25,border:'2px solid #137756',borderRadius:'50%',opacity:1-sm(d*3),transform:'scale('+sm(d*3)+')'}}/>}
 <svg width="23" height="30" style={{filter:'drop-shadow(0 1px 2px #0004)'}}><path d="M2 2L3 24L9 18L14 28L19 25L14 16L22 15Z" fill="#111" stroke="white" strokeWidth="1.7"/></svg></div>})}
</div></div>
<div style={{position:'absolute',left:190,right:190,top:1018,fontSize:28,display:'flex',justifyContent:'space-between'}}><span>Tenant 101　 /　 {role}</span><span style={{color:'#bec9c6'}}>Sample data　 ·　 Product replay</span></div>
{end>0&&<AbsoluteFill style={{background:'#101817',opacity:end,alignItems:'center',justifyContent:'center'}}><div style={{display:'flex',gap:24,alignItems:'center',fontWeight:600,fontSize:112,letterSpacing:-4}}><Img src={staticFile(brand.icon)} width={104}/>{brand.name}</div><div style={{marginTop:30,fontSize:31}}>SLIIT　 /　 J26-SE-347　 /　 IEEE R10 TENSYMP 2027</div></AbsoluteFill>}
</AbsoluteFill>}
registerRoot(()=> <Composition id="Product" component={Film} durationInFrames={2880} fps={24} width={1920} height={1080}/>)

