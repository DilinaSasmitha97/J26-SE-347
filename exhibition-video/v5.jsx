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
[16.65,26.7,'Query accuracy',['Schema-aware generation','Entity disambiguation','Compiler validation','Independent AI review'],[.4,2.9,4.65,6.1]],
[42,51.42,'Tenant isolation',['Identity verification','Tenant-aware query rewriting','Row-level isolation','Final verification'],[.42,3.7,5.6,7.4]],
[57,66.38,'Security & privacy',['Query safety checks','Role-based access control','Sensitive data detection','Dynamic masking'],[.42,2.85,4.6,6.45]],
[95.48,104.88,'Visual analytics',['Dynamic visualization','Anomaly detection','Time-series forecasting','Prediction intervals'],[.25,1.85,4.6,6.6]]]
const jade='#ade5c8',pale='#e6f1eb',muted='#a8c7ba',face='Segoe UI'
function Route({path,p,color=jade}){return <path d={path} pathLength="1" strokeDasharray="1" strokeDashoffset={1-sm(p)} stroke={color} strokeWidth="3" fill="none" strokeLinecap="round"/>}
function Check({x,y,d}){return <g transform={'translate('+x+' '+y+')'} opacity={sm(d*3)}>
<circle r="19" fill={jade}/><g transform="translate(-10 -10)"><Route path="M1 10 L7 16 L19 3" p={d*2.35} color={dark}/></g></g>}
function Drawing({d,n}){
 const colors=[jade,'#a9cbea','#edc597']
 if(n===0)return <svg width="764" height="595" viewBox="0 0 764 595" fill={ivory} fontSize="29">
 <text y={39} fontSize="31">“How many employees joined recently?”</text>
 <Route path="M166 59h150M325 59h84" p={d-.48}/>
 <Route path="M250 59V104H505V125" p={d-1.14}/>
 <Route path="M378 59V81H726V292H693" p={d-1.68}/>
 {['Departments','Employees'].map((title,i)=><g key={title} transform={'translate('+i*370+' 125)'} opacity={sm((d-.35-i*.27)*2)}>
 <rect x={1} width={319} height={267} rx="12" stroke={line} fill="#103e34"/>
 <text x={22} y={48} fontWeight="600">{title}</text><path d="M1 72H320" stroke={line}/>
 {(i?['Employee ID','Hire date','Department ID']:['Department ID','Name','Location']).map((v,j)=><g key={v}>
 <rect x="3" y={76+j*62} width="314" height="61" fill={jade} opacity={(i&&j===1?.2:v==='Department ID'?.09:0)*sm(d-1.5)}/>
 <text x="22" y={117+62*j} fill={i&&j===1?jade:pale}>{v}</text></g>)}</g>)}
 <Route path="M319 232H345V354H372" p={d-1.14} color={muted}/>
 <g opacity={sm(d-2.5)}><circle cx="690" cy="292" r="6" fill={jade}/><circle cx="319" cy="232" r="5"/><circle cx="372" cy="354" r="5"/></g>
 <path d="M0 445H700" stroke={line}/>
 <g opacity={sm((d-4.4)*2)}><Check x={21} y={505} d={d-4.7}/><text x={56} y={515}>Syntax</text></g>
 <Route path="M172 505H285" p={d-5.1} color={muted}/>
 <g opacity={sm((d-5.85)*2)}><Check x={308} y={505} d={d-6.5}/><text x={345} y={515}>Question review</text></g>
 </svg>
 if(n===1)return <svg width="770" height="575" fontSize="28" fill={ivory}>
 <text x="0" y="37" fill={muted}>Illustration　 /　 Shared database</text>
 {colors.map((c,i)=><g key={c} transform={'translate('+(i*231+2)+' 83)'} opacity={sm((d-i*.15)*2)}>
 <rect width="209" height="71" rx="35" stroke={c} fill={c} fillOpacity={i===0?sm(d-2.3):0}/>
 <text x="105" y="45" textAnchor="middle" fill={!i&&d>2.8?dark:ivory}>Company {['A','B','C'][i]}</text></g>)}
 <Route path="M106 155V208H156V236" p={d-3}/>
 <rect x="2" y="235" width="307" height="278" rx="16" fill="#103e34" stroke={line}/>
 <rect x="438" y="235" width="254" height="278" rx="16" fill="none" stroke={line} opacity={sm(d-3)}/>
 <Route path="M317 366H423M410 352L424 366L410 380" p={d-3.85}/>
 {Array.from({length:24},(_,i)=>{
 const k=[0,2,1,0,1,0,2,1,2,1,0,2,0,1,2,1,2,0,1,0,1,2,0,2][i]
 const x=26+66*(i%4),y=258+41*Math.floor(i/4)
 const slot=[0,3,5,10,12,17,19,22].indexOf(i)
 const u=sm((d-4.32-slot*.23)/1.05)
 return <g key={i} opacity={sm((d-.48-.04*i)*3)}>
 <rect x={x} y={y} width="58" height="29" rx="6" fill={colors[k]} opacity={k?1-.67*sm(d-3.65):1}/>
 {!k&&<rect x={mix(x,465+106*(slot%2),u)} y={mix(y,263+60*Math.floor(slot/2),u)} width={58+34*u} height={29+11*u} rx="6" fill={jade}/>}</g>})}
 <text x="155" y="560" textAnchor="middle">All records</text>
 <g opacity={sm(d-4)}><text x="559" y="560" textAnchor="middle">Company A</text><Check x={675} y={550} d={d-7.1}/></g></svg>
 return <svg width="770" height="585" fontSize="29" fill={ivory}>
 <text y="37" fill={muted}>Illustration　 /　 Employee directory</text>
 {['Read records','Delete records'].map((text,i)=><g key={i} transform={'translate('+(2+360*i)+' 87)'} opacity={sm((d-.2-i*.35)*2)}>
 <rect width="328" height="84" rx="12" fill="#103e34" stroke={line}/>
 <text x="26" y="52">{text}</text>{!i?<Check x={281} y={42} d={d-.9}/>:<g opacity={sm((d-1.58)*2)}><circle cx={281} cy={42} r="19" fill="#f1b995"/><path d="M272 42h18" stroke={dark} strokeWidth="4"/></g>}</g>)}
 <Route path="M165 172V224" p={d-2.12}/>
 <g opacity={sm((d-2.35)*2)}><rect x="2" y="225" width="686" height="309" rx="14" fill="#103e34" stroke={line}/>
 <text x="27" y="277" fontWeight="600">Record</text><text x="312" y="277" fontWeight="600">Phone number</text>
 {[0,1,2].map(i=>{const k=sm((d-5.1-i*.46)/.92);return <g key={i} transform={'translate(0 '+(300+i*75)+')'}>
 <path d="M4 0H686" stroke={line}/><text x="27" y="49">Employee {['A','B','C'][i]}</text>
 <rect x="299" y="9" height="55" width="327" rx="6" fill={jade} opacity={.14*sm(d-3.9-i*.19)}/>
 {Array.from('000 000 000'+i).map((v,j)=><text key={j} x={316+j*25} y="49" fontSize="32" fill={k>j/15?jade:ivory}>{v===' '?' ':k>j/15?'•':v}</text>)}
 <Check x={650} y={37} d={d-6.1-i*.46}/></g>})}</g></svg>
}
function Detail({n,d}){
 if(n===3){
 const {table,forecast:f}=forecast[0].result
 const values=table.rows.slice(-12).map(r=>Number(r[1])),y=v=>438-v/1e9*172,x=i=>14+i*47
 const pts=values.map((v,i)=>x(i)+','+y(v))
 const path=[pts.at(-1),...f.rows.map((r,i)=>x(i+12)+','+y(r[2])),...f.rows.map((r,i)=>x(i+12)+','+y(r[3])).reverse()]
 return <div style={{...abs(0,0),width:730}}><div style={{fontSize:31}}>Monthly payroll in billions</div>
 <svg width={720} height={505}>
 {[1,1.5,2].map(v=><path key={v} d={'M14 '+y(v*1e9)+'h673'} stroke={line} strokeDasharray="5 6"/>)}
 <clipPath id="draw"><rect height={470} width={540*ease(d/3)+174*sm((d-4.3)/1.5)}/></clipPath>
 <g clipPath="url(#draw)"><polyline points={pts.join(' ')} fill="none" stroke={ivory} strokeWidth="4.5"/>
 <circle cx={x(5)} cy={y(values[5])} r={6+14*sm((d-1.9)/.7)} stroke={ivory} fill="none" opacity={sm(d-1)}/>
 <polygon points={path.join(' ')} fill="#99d8c1" opacity={sm((d-6.05)/1.1)*.6}/>
 <path d={'M'+x(11)+' '+y(values[11])+'H'+x(14)} stroke={ivory} strokeDasharray="8 7" strokeWidth="5"/>
 {f.rows.map((r,i)=><circle key={i} cx={x(i+12)} cy={y(r[1])} r="7" fill={ivory}/>)}</g>
 <g fill={ivory} fontSize="26"><text x={14} y={440}>Oct 2025</text><text x={x(11)} y={440} textAnchor="end">Sep 2026</text><text x={698} y={440} textAnchor="end">Dec 2026</text></g>
 </svg></div>}
 return <Drawing d={d} n={n}/>
}
function Insert({n,t}){
 const [start,stop,h,items,times]=tech[n],d=t-start
 const target=times.reduce((a,v,i)=>i? a+sm((d-v+.18)/.45)*95:a,0)
 return <AbsoluteFill style={{background:dark,clipPath:'inset(0 '+100*(1-sm(d/.42))+'% 0 '+100*sm((t-stop+.44)/.44)+'%)'}}>
 <div style={{...abs(124,87),fontSize:36,display:'flex',alignItems:'center',gap:15,fontWeight:600}}><Img src={staticFile(brand.icon)} style={{width:46,filter:'brightness(0) invert(1)'}}/>{brand.name}</div>
 <div style={{...abs(122,245),...lift(d-.12)}}><div style={{fontSize:83,fontWeight:550,letterSpacing:-3.5,marginBottom:62}}>{h}</div>
 <div style={{position:'relative'}}>{items.map((v,i)=><div key={v} style={{display:'flex',alignItems:'center',height:95,borderTop:'1px solid '+line,width:789,paddingLeft:42,fontSize:42,letterSpacing:-.7,...lift(d-.36-i*.09)}}>{v}</div>)}
 <div style={{...abs(0,36+target),height:26,width:6,background:'#a6dec9'}}/></div></div>
 <div style={{...abs(1050,246),...lift(d-.45)}}><Detail n={n} d={d}/></div>
 </AbsoluteFill>
}

const map=[[0,20],[4.3,26.1],[5.27,27.2],[6.25,28.98],[7.05,29.69],[8.58,31.58],[8.59,34.23],[11.85,38.6],[12.8,39.7],[16.6,41.3],[26.35,42.31],[26.9,43],[28.24,45.4],[29.08,46.48],[31.8,48.65],[31.81,0.22],[34.92,4.8],[35.97,5.92],[38.36,6.25],[38.37,15.49],[42.7,16.1],[42.71,27.18],[52.99,28.92],[53.68,29.68],[57.5,32.2],[57.51,51.27],[66.42,51.44],[69.79,57.1],[70.62,58.26],[71.58,60],[72.14,60.7],[73.23,62.22],[74.89,65.17],[76.23,67.2],[76.86,70.07],[77.6,71.2],[78.8,73.1],[80.5,75.38],[83.62,77],[83.63,80.36],[89.39,89.91],[90.37,91],[93.35,94.92],[94.1,95.8],[95.3,97.3],[96.26,98],[96.27,108.25],[106,111.9],[106.6,113.25],[107.3,114.3],[113.57,116.8],[120,119.95]]
const camera=[[0,1.07,560,350],[3.7,1.32,560,358],[4.3,1.32,560,358],[5.22,1,560,350],[7.1,1,560,350],[8.58,1.24,497,333],[8.59,1.15,560,350],[11.85,1.32,560,355],[12.78,1,560,350],[13.44,1,560,350],[14.76,1.6,445,395],[28.25,1.6,445,395],[29.08,1,560,350],[31.8,1.05,560,350],[31.81,1.26,560,350],[35,1.26,560,350],[35.95,1,560,350],[36.58,1,560,350],[37.6,1.89,310,282],[42.7,1.89,310,282],[42.71,1,560,350],[53.68,1,560,350],[54.93,1.54,373,309],[57.5,1.54,373,309],[57.51,1.18,560,352],[69.79,1.28,560,350],[70.59,1,560,350],[77.7,1,560,350],[78.75,1.25,560,357],[82.7,1.25,560,357],[83.62,1,560,350],[83.63,1.28,560,363],[89.45,1.28,560,363],[90.35,1,560,350],[91.15,1,560,350],[92.2,1.22,560,355],[93.15,1.22,560,355],[93.96,1,560,350],[96.26,1,560,350],[96.27,1.25,560,352],[105.8,1.25,560,352],[106.49,1,560,350],[108.5,1,560,350],[109.98,1.87,820,320],[112.38,1.87,820,320],[113.6,1,560,350],[121,1,560,350]]
function sample(arr,s,smooth){
 const i=arr.findIndex(k=>k[0]>s),a=arr[i-1],b=arr[i],u=(s-a[0])/(b[0]-a[0])
 return a.map((v,j)=>mix(v,b[j],smooth?sm(u):u))
}
function Film(){
const sec=useCurrentFrame()/24
const [,t]=sample(map,sec,false),[,z,x,y]=sample(camera,sec,true)
const [start,file]=take.shots.filter(k=>k[0]<=t).at(-1)
const role=sec<8.59||sec>=38.37&&sec<66.42?'Department manager':'HR administrator'
const n=tech.findIndex(([a,b])=>sec>=a&&sec<b)
const end=sm((sec-113.25)/.68)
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
<div style={{display:'flex',gap:28,alignItems:'center',fontWeight:650,fontSize:128,letterSpacing:-5,...lift(sec-113.46)}}><Img src={staticFile(brand.icon)} width={120}/>{brand.name}</div>
<div style={{marginTop:34,fontSize:43,letterSpacing:-1,...lift(sec-113.76)}}>Secure Multi-Tenant Natural Language Interface for Database Querying</div>
<div style={{marginTop:56,fontSize:29,...lift(sec-114.08)}}>SLIIT　 /　 J26-SE-347　 /　 IEEE R10 TENSYMP 2027</div></AbsoluteFill>}
</AbsoluteFill>}
registerRoot(()=> <Composition id="ExhibitV5" component={Film} durationInFrames={2880} fps={24} width={1920} height={1080}/>)
