import React from 'react'
import {AbsoluteFill,Composition,Img,registerRoot,staticFile,useCurrentFrame} from 'remotion'
import take from './take.json'
import brand from './brand.json'
import forecast from './projection.json'
const sm=x=>x<0?0:x>=1?1:x*x*(3-2*x)
const mix=(a,b,k)=>a+(b-a)*k
const abs=(left,top)=>({position:'absolute',left,top})
const dark='#082c26',ivory='#f6f7f2',line='#53746a'
const ease=x=>1-(1-Math.min(1,Math.max(0,x)))**4
const lift=d=>({opacity:sm(d*2.6),transform:'translateY('+((1-ease(d*1.6))*35)+'px)'})
const tech=[
[15.1,27.1,'Query accuracy',['Schema-aware generation','Entity disambiguation','Compiler validation','Independent AI review'],[.4,2.55,5,7.25]],
[46.4,57.65,'Data protection',['Tenant isolation','Query safety checks','Role-based access','Sensitive data masking'],[.45,5,6.8,8.55]],
[96.1,103.5,'Payroll forecast',['Anomaly detection','Time-series forecasting','Prediction intervals'],[.4,2.4,4.65]]]
function Detail({n,d}){
 if(n===2){
 const {table,forecast:f}=forecast[0].result
 const values=table.rows.slice(-12).map(r=>Number(r[1])),y=v=>438-v/1e9*172,x=i=>14+i*47
 const pts=values.map((v,i)=>x(i)+','+y(v))
 const path=[pts.at(-1),...f.rows.map((r,i)=>x(i+12)+','+y(r[2])),...f.rows.map((r,i)=>x(i+12)+','+y(r[3])).reverse()]
 return <div style={{...abs(0,0),width:730}}><div style={{fontSize:31}}>Monthly costs in billions</div>
 <svg width={720} height={505}>
 {[1,1.5,2].map(v=><path key={v} d={'M14 '+y(v*1e9)+'h673'} stroke={line} strokeDasharray="5 6"/>)}
 <clipPath id="draw"><rect height={470} width={540*ease(d/3)+174*sm((d-2.7)/1.5)}/></clipPath>
 <g clipPath="url(#draw)"><polyline points={pts.join(' ')} fill="none" stroke={ivory} strokeWidth="4.5"/>
 <circle cx={x(5)} cy={y(values[5])} r={6+14*sm((d-1)/.7)} stroke={ivory} fill="none" opacity={sm(d-1)}/>
 <polygon points={path.join(' ')} fill="#99d8c1" opacity={sm((d-4.1)/1.1)*.6}/>
 <path d={'M'+x(11)+' '+y(values[11])+'H'+x(14)} stroke={ivory} strokeDasharray="8 7" strokeWidth="5"/>
 {f.rows.map((r,i)=><circle key={i} cx={x(i+12)} cy={y(r[1])} r="7" fill={ivory}/>)}</g>
 <g fill={ivory} fontSize="26"><text x={14} y={440}>Oct 2025</text><text x={x(11)} y={440} textAnchor="end">Sep 2026</text><text x={698} y={440} textAnchor="end">Dec 2026</text></g>
 </svg></div>}
 const cells=n?[['HR administrator','6,505'],['Department manager','267']]:[['Question','How many employees joined recently?'],['Missing detail','Which dates should we use?']]
 return <div style={{width:725}}><div style={{fontSize:30,marginBottom:36}}>{n?'Tenant 101   /   Employee count':'Hiring   /   Sample query'}</div>
 {cells.map(([heading,value],i)=><div key={i} style={{borderTop:'1px solid '+line,padding:'30px 0 40px',...lift(d-.36-i*1.7),display:n?'flex':'block',alignItems:'center',justifyContent:'space-between'}}>
 <div style={{fontSize:n?36:28,color:'#c6d8cf'}}>{heading}</div>
 <div style={{fontSize:n?67:45,fontWeight:500,letterSpacing:-1,lineHeight:1.23,marginTop:n?0:12}}>{value}</div></div>)}
 </div>
}
function Insert({n,t}){
 const [start,stop,h,items,times]=tech[n],d=t-start
 const target=times.reduce((a,v,i)=>i? a+sm((d-v+.18)/.45)*95:a,0)
 return <AbsoluteFill style={{background:dark,clipPath:'inset(0 '+100*(1-sm(d/.42))+'% 0 '+100*sm((t-stop+.44)/.44)+'%)'}}>
 <div style={{...abs(124,87),fontSize:36,display:'flex',alignItems:'center',gap:15,fontWeight:600}}><Img src={staticFile(brand.icon)} style={{width:46,filter:'brightness(0) invert(1)'}}/>{brand.name}</div>
 <div style={{...abs(122,245),...lift(d-.12)}}><div style={{fontSize:88,fontWeight:550,letterSpacing:-3.5,marginBottom:62}}>{h}</div>
 <div style={{position:'relative'}}>{items.map((v,i)=><div key={v} style={{display:'flex',alignItems:'center',height:95,borderTop:'1px solid '+line,width:789,paddingLeft:42,fontSize:42,letterSpacing:-.7,...lift(d-.36-i*.09)}}>{v}</div>)}
 <div style={{...abs(0,36+target),height:26,width:6,background:'#a6dec9'}}/></div></div>
 <div style={{...abs(1050,313),...lift(d-.45)}}><Detail n={n} d={d}/></div>
 </AbsoluteFill>
}

const map=[[0,34.23],[3.8,38.6],[5.1,39.7],[11,41.5],[26.88,42.3],[27.7,43],[29.15,45.4],[30,46.5],[33.1,49],[33.11,0.2],[36.5,4.8],[37.7,5.9],[41.9,6.25],[41.91,15.48],[46.95,16.1],[47,27.18],[58.8,28.92],[59.6,29.65],[63.7,32.2],[63.71,51.32],[67.6,57.1],[68.65,58.3],[69.86,60],[70.55,60.7],[71.55,62.28],[73.45,65.23],[75.65,67.22],[76.42,70.05],[77.3,71.2],[78.6,73.1],[80.77,75.38],[84.62,77],[84.63,80.36],[89.4,89.91],[90.48,91],[94,94.92],[94.82,95.8],[95.9,97.3],[96.7,98],[96.8,108.25],[105.9,111.9],[106.55,113.25],[107.3,114.3],[116,116.8],[120,119.95]]
const camera=[[0,1.1,560,350],[3,1.33,560,359],[3.9,1.33,560,359],[5.12,1,560,350],[9.25,1,560,350],[10.65,1.58,445,395],[14.9,1.60,445,395],[27.2,1.60,445,395],[29.2,1.60,445,395],[30,1,560,350],[31.3,1,560,350],[32.7,1.06,560,350],[33.1,1.06,560,350],[33.11,1.24,560,350],[36.5,1.24,560,350],[37.5,1,560,350],[38.75,1,560,350],[40,1.89,310,282],[46.96,1.89,310,282],[47,1,560,350],[59.6,1,560,350],[60.77,1.6,360,309],[63.7,1.6,360,309],[63.71,1.18,560,352],[67.6,1.28,560,350],[68.57,1,560,350],[77.4,1,560,350],[78.47,1.25,560,357],[83.7,1.25,560,357],[84.62,1,560,350],[84.63,1.28,560,363],[89.5,1.28,560,363],[90.44,1,560,350],[91.37,1,560,350],[92.25,1.24,560,356],[93.6,1.24,560,356],[94.6,1,560,350],[96.7,1,560,350],[96.8,1.25,560,352],[105.7,1.25,560,352],[106.48,1,560,350],[108.9,1,560,350],[111,1.88,821,319],[114.8,1.88,821,319],[116,1,560,350],[121,1,560,350]]
function sample(arr,s,smooth){
 const i=arr.findIndex(k=>k[0]>s),a=arr[i-1],b=arr[i],u=(s-a[0])/(b[0]-a[0])
 return a.map((v,j)=>mix(v,b[j],smooth?sm(u):u))
}
function Film(){
const sec=useCurrentFrame()/24
const [,t]=sample(map,sec,false),[,z,x,y]=sample(camera,sec,true)
const [start,file]=take.shots.filter(k=>k[0]<=t).at(-1)
const role=sec>=41.91&&sec<63.71?'Department manager':'HR administrator'
const n=tech.findIndex(([a,b])=>sec>=a&&sec<b)
const end=sm((sec-115.8)/.68)
return <AbsoluteFill style={{background:'#0d211e',fontFamily:'Segoe UI',color:ivory,overflow:'hidden'}}>
<div style={{...abs(150,16),width:1620,height:1012.5,borderRadius:18,overflow:'hidden'}}>
<div style={{...abs(0,0),transformOrigin:'0 0',transform:'translate(810px,506.25px) scale('+z*1620/1120+') translate('+(-x)+'px,'+(-y)+'px)',width:1120,height:700}}>
<Img src={staticFile(file)} style={{width:1120,height:700}}/>
{take.cursor.map(([when,cx,cy],j)=>{
 const d=t-when;if(d<-.7||d>.54)return null
 const v=sm((d+.7)/.64)
 return <div key={j} style={{position:'absolute',left:cx+((cx>600?-125:110)*(1-v)),top:cy+(cy>300?-55:74)*(1-v),opacity:sm((d+.7)*5)*(1-sm((d-.18)*3)),transform:'scale('+(1-.2*Math.exp(-d*d*230))+')'}}>
 {d>=0&&<div style={{width:50,height:50,position:'absolute',left:-25,top:-25,border:'2px solid #137756',borderRadius:'50%',opacity:1-sm(d*3),transform:'scale('+sm(d*3)+')'}}/>}
 <svg width="23" height="30" style={{filter:'drop-shadow(0 1px 2px #0004)'}}><path d="M2 2L3 24L9 18L14 28L19 25L14 16L22 15Z" fill="#111" stroke="white" strokeWidth="1.7"/></svg></div>})}
</div></div>
<div style={{...abs(156,1035),right:156,fontSize:27,display:'flex',justifyContent:'space-between',alignItems:'center'}}>
<span style={{fontWeight:600}}>{role}　　 <span style={{fontWeight:400,color:'#c2d4cc'}}>Tenant 101</span></span>
<span style={{color:'#c2d4cc'}}>Product replay　 ·　 Sample data</span></div>
{n>=0&&<Insert n={n} t={sec}/>}
{end>0&&<AbsoluteFill style={{background:ivory,color:dark,opacity:end,alignItems:'center',justifyContent:'center'}}>
<div style={{display:'flex',gap:28,alignItems:'center',fontWeight:650,fontSize:128,letterSpacing:-5,...lift(sec-115.95)}}><Img src={staticFile(brand.icon)} width={120}/>{brand.name}</div>
<div style={{marginTop:34,fontSize:43,letterSpacing:-1,...lift(sec-116.12)}}>Secure Multi-Tenant Natural Language Interface for Database Querying</div>
<div style={{marginTop:56,fontSize:29,...lift(sec-116.28)}}>SLIIT　 /　 J26-SE-347　 /　 IEEE R10 TENSYMP 2027</div></AbsoluteFill>}
</AbsoluteFill>}
registerRoot(()=> <Composition id="Launch" component={Film} durationInFrames={2880} fps={24} width={1920} height={1080}/>)
