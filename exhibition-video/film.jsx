import React from 'react'
import {AbsoluteFill,Composition,Img,registerRoot,staticFile,useCurrentFrame,interpolate} from 'remotion'
import departments from './departments.json'
import brand from './brand.json'
import lines from './lines.json'
const mint='#8bf3bd',ink='#051c1c',paper='#f2f5f3'
const ease=x=>1-Math.pow(1-Math.min(1,Math.max(0,x)),3)
const label={fontSize:26,fontWeight:600,letterSpacing:4,textTransform:'uppercase'}
function Network({t}){
return <svg width="1920" height="1080" style={{position:'absolute',opacity:.7}}>
{Array.from({length:32},(_,i)=>{
const points=Array.from({length:85},(_,j)=>[j*24-38,690+i*10+Math.sin(j*.077+t*.4+i*.043)*106+Math.sin(j*.128-t*.41)*32])
return <g key={i}><polyline fill="none" stroke="#4adead" opacity=".23" points={points.join(' ')}/>{points.filter((_,j)=>j%8===i%7).map(([x,y],k)=><circle key={k} cx={x} cy={y} r={i%4?2:3} opacity={.45+.4*Math.sin(k+i+t)} fill={mint}/>)}</g>})}</svg>}
const scenes=[
[23,'home',1,960,560],[25,'ask',1.49,960,579],[29,'clarify',1.23,960,416],[35.5,'reply',1.25,960,416],[40,'count',1.19,960,470],[42.6,'count',2.18,686,687],
[47,'depart',1.36,960,564],[54,'bars',1.15,960,502],[58,'full',1.10,991,455],[61,'hover0',1.22,991,470],[66,'hover1',1.22,991,470],[68.5,'hover2',1.22,991,470],[71,'table',1.28,990,396],[75,'filter',1.28,990,510]]
const stages=[
['01','Question review','Does the query answer\nthe question?','Database structure','Compiler','AI review'],
['02','Access policy','Which fields can\nthis user see?','Permissions','Safety checks','Masking'],
['03','Tenant isolation','Which rows belong to\nthis organization?','Identity','Row restrictions','Verification'],
['04','Visualization','What does the\nresult reveal?','Approved rows','Chart selection','Interaction']]
function Film(){
const t=useCurrentFrame()/30
const cap=lines.find(([a,b])=>a<=t&&t<b)
const demo=t>=23&&t<80
const [start,file,z,x,y]=scenes.filter(s=>s[0]<=t).at(-1)||scenes[0]
const step=t<96?0:t<102?1:t<108?2:3
const [num,name,heading,...items]=stages[step]
const at=t<5?0:t<10.5?5:t<16.5?10.5:t<23?16.5:t<80?start:t<84.5?80:t<96?84.5:t<102?96:t<108?102:t<114?108:114
const u=t-at,entry=ease(u*1.65)
const reveal={opacity:entry,transform:'translateY('+32*(1-entry)+'px)'}
const scale=z*(1+.035*ease(u/6))
const end=t>=114
const intro=t<16.5||t>=80&&t<84.5
return <AbsoluteFill style={{fontFamily:'Segoe UI, sans-serif',background:'radial-gradient(ellipse at 78% 65%,#104a41,#041919 70%)',color:'white',overflow:'hidden'}}>
{!demo&&<Network t={t}/>}
{intro&&<div style={{position:'absolute',top:213,left:165,...reveal}}>
<div style={{...label,color:mint}}>{t<16.5?'IEEE R10 TENSYMP 2027   /   Research exhibit':'Inside the prototype'}</div>
<div style={{fontSize:112,fontWeight:600,letterSpacing:-5,lineHeight:1.12,marginTop:46}}>
{t<5?<>How many employees<br/>joined <span style={{color:mint}}>recently?</span></>:t<10.5?<>What does<br/><span style={{color:mint}}>“recently”</span> mean?</>:t<16.5?<>Who can see<br/><span style={{color:mint}}>which records?</span></>:<>From question<br/>to <span style={{color:mint}}>answer.</span></>}
</div></div>}
{(end||t>=16.5&&t<23)&&<AbsoluteFill style={{alignItems:'center',justifyContent:'center',paddingBottom:112,...reveal}}>
<div style={{display:'flex',alignItems:'center',gap:33}}><div style={{background:paper,padding:23,borderRadius:39,display:'flex'}}><Img src={staticFile(brand.icon)} style={{width:113,height:113}}/></div><div style={{fontWeight:650,fontSize:161,letterSpacing:-7}}>{brand.name}</div></div>
<div style={{fontSize:47,marginTop:32,color:mint,letterSpacing:-1}}>{end?'Ask naturally. Explore responsibly.':'A secure natural language interface for databases'}</div>
<div style={{...label,marginTop:54}}>SLIIT   /   J26-SE-347   /   IEEE R10 TENSYMP 2027</div>
</AbsoluteFill>}
{demo&&<>
<div style={{position:'absolute',top:38,left:106,right:106,display:'flex',justifyContent:'space-between',alignItems:'center'}}>
<span style={{...label,color:mint}}>{t<47?'01   /   Clarify the question':'02   /   Explore the answer'}</span>
<span style={{fontSize:25,color:'#c3ded6'}}>Prototype replay   ·   Sample data   ·   Waits shortened</span></div>
<div style={{position:'absolute',left:105,top:104,width:1710,height:800,borderRadius:28,overflow:'hidden',background:paper}}>
<Img src={staticFile(file+'.png')} style={{position:'absolute',width:1920,height:1080,left:855-x*scale,top:400-y*scale,transformOrigin:'top left',transform:'scale('+scale+')'}}/>
{file.startsWith('hover')&&<div style={{position:'absolute',right:142,top:88,background:ink,color:'white',padding:'24px 42px',borderRadius:20,boxShadow:'0 10px 30px #06191724',fontSize:30,...reveal}}><div style={{...label,color:mint}}>Department focus</div>{departments[0].result.table.rows[Number(file.at(-1))][0]}<b style={{display:'block',fontSize:58}}>{departments[0].result.table.rows[Number(file.at(-1))][1].toLocaleString('en-US')}</b></div>}
</div></>}
{t>=84.5&&t<114&&<div style={{position:'absolute',left:152,top:140,...reveal}}>
<div style={{...label,color:mint}}>System design　 /　{num}　 {name}</div>
<div style={{whiteSpace:'pre-line',fontSize:99,lineHeight:1.1,fontWeight:600,letterSpacing:-4,marginTop:46}}>{heading}</div>
<div style={{display:'flex',alignItems:'center',marginTop:103}}>{items.map((item,i)=><React.Fragment key={item}>{i>0&&<div style={{height:2,width:78,background:mint}}/>}<div style={{opacity:ease((u-.24*i)*1.6),border:'2px solid #64bd9d',background:'#092e29',width:465,height:119,borderRadius:60,display:'grid',placeItems:'center',fontSize:39,fontWeight:500}}>{item}</div></React.Fragment>)}</div></div>}
{cap&&<div style={{position:'absolute',bottom:42,left:100,right:100,textAlign:'center',fontSize:39,lineHeight:1.22,letterSpacing:-.4,textShadow:'0 2px 9px black',textWrap:'balance'}}>{cap[2]}</div>}
<AbsoluteFill style={{background:ink,opacity:Math.max(0,1-t*2,(t-119.24)*1.4)}}/>
</AbsoluteFill>}
registerRoot(()=> <Composition id="Exhibit" component={Film} durationInFrames={3600} fps={30} width={1920} height={1080}/>)

