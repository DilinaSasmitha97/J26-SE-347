import React from 'react'
import {AbsoluteFill,Composition,Img,registerRoot,staticFile,useCurrentFrame} from 'remotion'
import brand from './brand.json'
import lines from './research.json'
import data from './projection.json'
const ink='#162626',paper='#f8f7f2',rule='2px solid #b6bdb8',mono={fontFamily:'Consolas',fontSize:31},serif={fontFamily:'Georgia',letterSpacing:-3}
const ease=x=>1-(1-Math.min(1,Math.max(0,x)))**3
const show=x=>({opacity:ease(x*1.7),transform:'translateY('+24*(1-ease(x*1.7))+'px)'})
const abs=(left,top)=>({position:'absolute',left,top})
function Ledger({t}){
 const priv=t>=24
 return <><div style={{...serif,fontSize:86,marginBottom:70}}>{priv?'Who can see a phone number?':'“Who joined this year?”'}</div>
 {['A','B'].map((org,k)=><div key={org} style={{...abs(k*877,200),width:777,...show(t-.65*k)}}>
 <div style={{fontSize:45,fontWeight:600,paddingBottom:22,borderBottom:'4px solid'}}>{priv?['Authorized view','Restricted view'][k]:(t<8.7?'Before filtering for ':'Verified rows → ')+ 'Org '+org}</div>
 <div style={{...mono,padding:'22px 0',display:'flex',justifyContent:'space-between'}}><span>{priv?'Employee':'Record'}</span><span>{priv?'Phone':'Organization'}</span></div>
 {(priv?['A','A','A']:['A','B','A','B']).map((a,i)=>{
 let rejected=!priv&&a!==org,progress=priv?0:ease((t-6-i*.43)/1.3)
 return <div key={i} style={{borderTop:rule,padding:'18px 0',display:'flex',justifyContent:'space-between',fontSize:41,opacity:rejected?1-progress:1,transform:'translateY(-'+(rejected?0:progress*(k+Math.floor(i/2))*92)+'px)'}}>
 <span>{priv?['Employee A','Employee B','Employee C'][i]:'Record 0'+(i+1)}</span>
 <span style={{fontFamily:'Consolas'}}>{priv?(k?'••• ••• ••••':'000 000 000'+i):'Org '+a}</span></div>})}
 </div>)}
 <div style={{...abs(0,715),fontSize:36,...show(t-(priv?28:1.6))}}>{priv?'The same records, with the phone field masked for restricted users':t<9?'':t<18?'Signed identity determines the organization':'Only rows belonging to the signed-in organization pass verification'}</div></>}
function Review({t}){
 return <><div style={{...serif,fontSize:82}}>“How many people joined this year?”</div>
 <div style={{marginTop:100}}>{[['Count all staff','Valid','Ignores hire date'],['Count hires this year','Valid','Matches the question']].map(([q,a,b],i)=><div key={q} style={{display:'grid',gridTemplateColumns:'43% 20% 37%',borderTop:'3px solid',padding:'35px 0 58px',fontSize:45,...show(t-36.7-6*i)}}>
 {[[q,'Proposed calculation'],[a,'Compiler'],[b,'AI review']].map(([v,h],j)=><div key={h} style={show(t-[36.7+i*6,38.7+i*6,40+i*6][j])}><div style={{...mono,marginBottom:16}}>{h}</div>{v}</div>)}</div>)}</div>
 <div style={{fontSize:39,...show(t-48),borderTop:rule,paddingTop:33}}>The independent reviewer compares the proposed query with the original wording.</div></>}
function Forecast({t}){
 const r=data.at(-1).result,rows=r.table.rows.slice(-12),f=r.forecast.rows,x=i=>120+i*104,y=v=>520-v/1e9*203
 let line=rows.map((a,i)=>x(i)+','+y(a[1])).join(' '),future=f.map((a,i)=>x(i+12)+','+y(a[1])).join(' ')
 return <><div style={{...serif,fontSize:76}}>Monthly payroll costs</div>
 <div style={{...mono,marginTop:22}}>Sample payroll in billions    /    Last observation September 2026</div>
 <svg width={1660} height={620} style={{marginTop:10}}>
 {[0,0.5,1,1.5,2].map(v=><g key={v}><text x={10} y={y(v*1e9)+10} fontSize={31}>{v}</text><path d={'M100 '+y(v*1e9)+'h1540'} stroke="#bcc2be"/></g>)}
 <clipPath id="wipe"><rect width={x(11)*ease((t-90)/6)+410*ease((t-96)/4)} height={540}/></clipPath>
 <g clipPath="url(#wipe)"><polyline points={line} fill="none" stroke={ink} strokeWidth="6"/>
 <polygon points={[line.split(' ').at(-1),...f.map((a,i)=>x(i+12)+','+y(a[2])),...f.map((a,i)=>x(i+12)+','+y(a[3])).reverse()].join(' ')} fill="#b2cbd7" opacity={ease((t-99)/3)}/>
 <polyline points={line.split(' ').at(-1)+' '+future} stroke="#244c72" strokeWidth="6" strokeDasharray="15 10" fill="none"/>
 {f.map((a,i)=><circle key={i} cx={x(i+12)} cy={y(a[1])} r={9} fill="#244c72"/>)}</g>
 {['Oct 2025','Jan 2026','Apr','Jul','Oct','Dec'].map((s,i)=><text key={s} x={x([0,3,6,9,12,14][i])} y={570} textAnchor="middle" fontSize={30}>{s}</text>)}
 <text x={1265} y={39} fontSize={31} opacity={ease(t-96)}>Forecast · Oct–Dec 2026</text></svg>
 <div style={{...abs(0,755),fontSize:34,...show(t-96)}}>{t<102?<>Dashed line · {(f[0][1]/1e9).toFixed(2)} billion per month　　　　 Shaded area · model prediction range</>:f.map(([month,v,lo,hi],i)=>t>=102+i*4&&t<106+i*4?<span key={i} style={{display:'block',...show(t-102-i*4)}}>{month}　　 Prediction {(v/1e9).toFixed(2)} billion　　 Model range {(lo/1e9).toFixed(2)} to {(hi/1e9).toFixed(2)} billion</span>:null)}</div></>}

function Film(){
 const t=useCurrentFrame()/24,live=t>=54&&t<90,end=t>=114,idx=[0,24,36,54,72,90,114].filter(x=>x<=t).length-1
 const [s,file,z,x,y]=[[0,'ask',1,960,575],[54,'ask',1.35,960,575],[59,'clarify',1.22,960,411],[64,'reply',1.22,960,411],[66,'count',1.14,960,503],[69,'count',1.93,737,685],[72,'depart',1.27,960,566],[76,'bars',1.1,960,510],[78,'full',1.10,990,440],[84,'table',1.24,990,405],[87,'filter',1.2,990,510]].filter(a=>a[0]<=t).at(-1)
 const scale=z*(1+.024*ease((t-s)/5))
 return <AbsoluteFill style={{background:paper,color:ink,fontFamily:'Segoe UI',fontVariantNumeric:'tabular-nums'}}>
 <div style={{...abs(120,34),width:1680,display:'flex',alignItems:'center',gap:16,borderBottom:'2px solid',paddingBottom:22,fontSize:33}}>
 <Img style={{width:48}} src={staticFile(brand.icon)}/><b>{brand.name}</b><span style={{marginLeft:40}}>{['Tenant isolation','Privacy and masking','Query accuracy','Clarification','Interactive results','Payroll forecast','SLIIT     /     J26-SE-347'][idx]}</span>
 <span style={{marginLeft:'auto',...mono}}>{idx<3?'Illustrative example':live?'Prototype replay · Sample data':end?'IEEE R10 TENSYMP 2027':'Prototype output · Sample data'}</span></div>
 <div style={{...abs(132,143),width:1656,...show(t-[0,24,36,54,72,90,114][idx])}}>
 {t<36?<Ledger t={t}/>:t<54?<Review t={t}/>:live?<div style={{width:1656,height:784,overflow:'hidden',position:'relative',border:rule}}><Img src={staticFile(file+'.png')} style={{...abs(828-x*scale,392-y*scale),width:1920*scale}}/></div>:!end?<Forecast t={t}/>:<div style={{...serif,fontSize:95,lineHeight:1.17,marginTop:163}}>Secure multi-tenant<br/>natural language interface<br/>for database querying</div>}
 </div>
 <div style={{...abs(100,942),width:1720,fontSize:38,lineHeight:1.2,textWrap:'balance',textAlign:'center'}}>{lines.find(([a,b])=>a<=t&&t<b)?.[2]}</div>
 </AbsoluteFill>}
registerRoot(()=> <Composition id="Research" component={Film} durationInFrames={2880} fps={24} width={1920} height={1080}/>)

