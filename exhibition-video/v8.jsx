import React from 'react'
import {AbsoluteFill,Composition,Img,registerRoot,staticFile,useCurrentFrame} from 'remotion'
const base={"shots":[[0,"take/0.jpg"],[0.5652173913043479,"take/1.jpg"],[0.7304347826086957,"take/2.jpg"],[0.8956521739130434,"take/3.jpg"],[1.0608695652173914,"take/4.jpg"],[1.2260869565217392,"take/5.jpg"],[1.391304347826087,"take/6.jpg"],[1.5565217391304347,"take/7.jpg"],[1.7217391304347824,"take/8.jpg"],[1.8869565217391302,"take/9.jpg"],[2.0521739130434784,"take/10.jpg"],[2.217391304347826,"take/11.jpg"],[2.3826086956521735,"take/12.jpg"],[2.5478260869565217,"take/13.jpg"],[2.7130434782608694,"take/14.jpg"],[2.878260869565217,"take/15.jpg"],[3.043478260869565,"take/16.jpg"],[3.2086956521739127,"take/17.jpg"],[3.3739130434782605,"take/18.jpg"],[3.5391304347826087,"take/19.jpg"],[3.7043478260869565,"take/20.jpg"],[3.869565217391304,"take/21.jpg"],[4.034782608695652,"take/22.jpg"],[4.2,"take/23.jpg"],[4.87,"take/24.jpg"],[5.85,"take/25.jpg"],[10.18,"take/26.jpg"],[10.866666666666665,"take/27.jpg"],[11.033333333333333,"take/28.jpg"],[11.2,"take/29.jpg"],[11.366666666666665,"take/30.jpg"],[11.533333333333333,"take/31.jpg"],[11.7,"take/32.jpg"],[11.866666666666665,"take/33.jpg"],[12.033333333333333,"take/34.jpg"],[12.2,"take/35.jpg"],[12.366666666666665,"take/36.jpg"],[12.533333333333333,"take/37.jpg"],[12.7,"take/38.jpg"],[12.866666666666665,"take/39.jpg"],[13.033333333333333,"take/40.jpg"],[13.2,"take/41.jpg"],[13.366666666666665,"take/42.jpg"],[13.533333333333333,"take/43.jpg"],[13.7,"take/44.jpg"],[14.37,"take/45.jpg"],[15.35,"take/46.jpg"],[34.18,"take/47.jpg"],[34.77,"take/48.jpg"],[34.940000000000005,"take/49.jpg"],[35.11,"take/50.jpg"],[35.28,"take/51.jpg"],[35.45,"take/52.jpg"],[35.620000000000005,"take/53.jpg"],[35.79,"take/54.jpg"],[35.96,"take/55.jpg"],[36.13,"take/56.jpg"],[36.300000000000004,"take/57.jpg"],[36.47,"take/58.jpg"],[36.64,"take/59.jpg"],[36.81,"take/60.jpg"],[36.980000000000004,"take/61.jpg"],[37.15,"take/62.jpg"],[37.32,"take/63.jpg"],[37.49,"take/64.jpg"],[37.660000000000004,"take/65.jpg"],[37.83,"take/66.jpg"],[38,"take/67.jpg"],[38.67,"take/68.jpg"],[39.65,"take/69.jpg"],[43.46111111111111,"take/70.jpg"],[43.62222222222222,"take/71.jpg"],[43.78333333333333,"take/72.jpg"],[43.94444444444444,"take/73.jpg"],[44.105555555555554,"take/74.jpg"],[44.266666666666666,"take/75.jpg"],[44.42777777777778,"take/76.jpg"],[44.58888888888889,"take/77.jpg"],[44.75,"take/78.jpg"],[45.42,"take/79.jpg"],[46.4,"take/80.jpg"],[51.18,"take/81.jpg"],[51.768965517241384,"take/82.jpg"],[51.93793103448276,"take/83.jpg"],[52.10689655172414,"take/84.jpg"],[52.275862068965516,"take/85.jpg"],[52.4448275862069,"take/86.jpg"],[52.61379310344828,"take/87.jpg"],[52.782758620689656,"take/88.jpg"],[52.95172413793104,"take/89.jpg"],[53.12068965517241,"take/90.jpg"],[53.289655172413795,"take/91.jpg"],[53.45862068965518,"take/92.jpg"],[53.62758620689655,"take/93.jpg"],[53.796551724137935,"take/94.jpg"],[53.96551724137931,"take/95.jpg"],[54.13448275862069,"take/96.jpg"],[54.30344827586207,"take/97.jpg"],[54.47241379310345,"take/98.jpg"],[54.64137931034483,"take/99.jpg"],[54.810344827586206,"take/100.jpg"],[54.97931034482759,"take/101.jpg"],[55.14827586206897,"take/102.jpg"],[55.317241379310346,"take/103.jpg"],[55.48620689655173,"take/104.jpg"],[55.6551724137931,"take/105.jpg"],[55.824137931034485,"take/106.jpg"],[55.99310344827586,"take/107.jpg"],[56.16206896551724,"take/108.jpg"],[56.331034482758625,"take/109.jpg"],[56.5,"take/110.jpg"],[57.17,"take/111.jpg"],[58.15,"take/112.jpg"],[60.07,"take/113.jpg"],[60.14,"take/114.jpg"],[60.21,"take/115.jpg"],[60.28,"take/116.jpg"],[60.35,"take/117.jpg"],[60.42,"take/118.jpg"],[60.49,"take/119.jpg"],[60.56,"take/120.jpg"],[60.63,"take/121.jpg"],[62.2,"take/122.jpg"],[65.1,"take/123.jpg"],[68.2,"take/124.jpg"],[70,"take/125.jpg"],[71.1,"take/126.jpg"],[73.51363636363635,"take/127.jpg"],[73.67727272727272,"take/128.jpg"],[73.84090909090908,"take/129.jpg"],[74.00454545454545,"take/130.jpg"],[74.16818181818181,"take/131.jpg"],[74.33181818181818,"take/132.jpg"],[74.49545454545454,"take/133.jpg"],[74.6590909090909,"take/134.jpg"],[74.82272727272726,"take/135.jpg"],[74.98636363636363,"take/136.jpg"],[75.14999999999999,"take/137.jpg"],[75.35,"take/138.jpg"],[80.18,"take/139.jpg"],[80.76730769230768,"take/140.jpg"],[80.93461538461538,"take/141.jpg"],[81.10192307692307,"take/142.jpg"],[81.26923076923076,"take/143.jpg"],[81.43653846153846,"take/144.jpg"],[81.60384615384615,"take/145.jpg"],[81.77115384615384,"take/146.jpg"],[81.93846153846154,"take/147.jpg"],[82.10576923076923,"take/148.jpg"],[82.27307692307691,"take/149.jpg"],[82.44038461538462,"take/150.jpg"],[82.6076923076923,"take/151.jpg"],[82.77499999999999,"take/152.jpg"],[82.94230769230768,"take/153.jpg"],[83.10961538461538,"take/154.jpg"],[83.27692307692307,"take/155.jpg"],[83.44423076923076,"take/156.jpg"],[83.61153846153846,"take/157.jpg"],[83.77884615384615,"take/158.jpg"],[83.94615384615383,"take/159.jpg"],[84.11346153846154,"take/160.jpg"],[84.28076923076922,"take/161.jpg"],[84.44807692307691,"take/162.jpg"],[84.61538461538461,"take/163.jpg"],[84.7826923076923,"take/164.jpg"],[84.94999999999999,"take/165.jpg"],[85.11730769230769,"take/166.jpg"],[85.28461538461538,"take/167.jpg"],[85.45192307692307,"take/168.jpg"],[85.61923076923077,"take/169.jpg"],[85.78653846153846,"take/170.jpg"],[85.95384615384614,"take/171.jpg"],[86.12115384615385,"take/172.jpg"],[86.28846153846153,"take/173.jpg"],[86.45576923076922,"take/174.jpg"],[86.62307692307692,"take/175.jpg"],[86.79038461538461,"take/176.jpg"],[86.9576923076923,"take/177.jpg"],[87.125,"take/178.jpg"],[87.29230769230769,"take/179.jpg"],[87.45961538461538,"take/180.jpg"],[87.62692307692308,"take/181.jpg"],[87.79423076923077,"take/182.jpg"],[87.96153846153845,"take/183.jpg"],[88.12884615384614,"take/184.jpg"],[88.29615384615384,"take/185.jpg"],[88.46346153846153,"take/186.jpg"],[88.63076923076923,"take/187.jpg"],[88.79807692307692,"take/188.jpg"],[88.96538461538461,"take/189.jpg"],[89.13269230769231,"take/190.jpg"],[89.3,"take/191.jpg"],[89.97,"take/192.jpg"],[90.95,"take/193.jpg"],[95.07,"take/194.jpg"],[95.14,"take/195.jpg"],[95.21,"take/196.jpg"],[95.28,"take/197.jpg"],[95.35,"take/198.jpg"],[95.42,"take/199.jpg"],[95.49,"take/200.jpg"],[95.56,"take/201.jpg"],[95.63,"take/202.jpg"],[97.2,"take/203.jpg"],[103.2,"take/204.jpg"],[104.45,"take/205.jpg"],[108.2,"take/206.jpg"],[113.1,"take/207.jpg"],[114.2,"take/208.jpg"]],"cursor":[[4.8,877.68,428.37125,true],[10,995.94875,36.83375,true],[14.299999999999999,877.68,428.37125,true],[34,995.94875,36.83375,true],[38.6,877.68,428.37125,true],[43,475.44,356.55875,true],[45.35,729.52,356.47875,true],[51,995.94875,36.83375,true],[57.1,877.68,428.37125,true],[62,962.6,109.386875,true],[65,115.434375,169.253125,true],[68,204.653125,169.253125,true],[69.8,1047.3975,127.2375,true],[71,349.8225,109.620625,true],[73,285.9,169.988125,true],[80,995.94875,36.83375,true],[89.89999999999999,877.68,440.37125,true],[97,962.6,109.355625,true],[103,1047.3975,106.175,true],[104.3,515.3740625,109.589375,true],[108,396.30625,109.589375,true],[113,262.6878125,117.589375,true],[114,962.6,117.355625,true]]}
const payroll={"shots":[[0,"payroll6/0.jpg"],[0.5675675675675675,"payroll6/1.jpg"],[0.7351351351351352,"payroll6/2.jpg"],[0.9027027027027028,"payroll6/3.jpg"],[1.0702702702702704,"payroll6/4.jpg"],[1.2378378378378379,"payroll6/5.jpg"],[1.4054054054054057,"payroll6/6.jpg"],[1.572972972972973,"payroll6/7.jpg"],[1.7405405405405405,"payroll6/8.jpg"],[1.9081081081081082,"payroll6/9.jpg"],[2.075675675675676,"payroll6/10.jpg"],[2.2432432432432434,"payroll6/11.jpg"],[2.410810810810811,"payroll6/12.jpg"],[2.5783783783783787,"payroll6/13.jpg"],[2.745945945945946,"payroll6/14.jpg"],[2.9135135135135135,"payroll6/15.jpg"],[3.081081081081081,"payroll6/16.jpg"],[3.2486486486486488,"payroll6/17.jpg"],[3.4162162162162164,"payroll6/18.jpg"],[3.5837837837837836,"payroll6/19.jpg"],[3.7513513513513512,"payroll6/20.jpg"],[3.9189189189189193,"payroll6/21.jpg"],[4.0864864864864865,"payroll6/22.jpg"],[4.254054054054054,"payroll6/23.jpg"],[4.421621621621623,"payroll6/24.jpg"],[4.58918918918919,"payroll6/25.jpg"],[4.756756756756758,"payroll6/26.jpg"],[4.924324324324325,"payroll6/27.jpg"],[5.091891891891892,"payroll6/28.jpg"],[5.25945945945946,"payroll6/29.jpg"],[5.4270270270270276,"payroll6/30.jpg"],[5.594594594594596,"payroll6/31.jpg"],[5.762162162162163,"payroll6/32.jpg"],[5.92972972972973,"payroll6/33.jpg"],[6.097297297297298,"payroll6/34.jpg"],[6.264864864864865,"payroll6/35.jpg"],[6.432432432432433,"payroll6/36.jpg"],[6.6000000000000005,"payroll6/37.jpg"],[7.2700000000000005,"payroll6/38.jpg"],[8.25,"payroll6/39.jpg"],[16.18,"payroll6/40.jpg"],[16.76666666666667,"payroll6/41.jpg"],[16.933333333333334,"payroll6/42.jpg"],[17.1,"payroll6/43.jpg"],[17.26666666666667,"payroll6/44.jpg"],[17.433333333333334,"payroll6/45.jpg"],[17.6,"payroll6/46.jpg"],[17.76666666666667,"payroll6/47.jpg"],[17.933333333333334,"payroll6/48.jpg"],[18.1,"payroll6/49.jpg"],[18.26666666666667,"payroll6/50.jpg"],[18.433333333333334,"payroll6/51.jpg"],[18.6,"payroll6/52.jpg"],[18.76666666666667,"payroll6/53.jpg"],[18.933333333333334,"payroll6/54.jpg"],[19.1,"payroll6/55.jpg"],[19.26666666666667,"payroll6/56.jpg"],[19.433333333333334,"payroll6/57.jpg"],[19.6,"payroll6/58.jpg"],[19.76666666666667,"payroll6/59.jpg"],[19.933333333333334,"payroll6/60.jpg"],[20.1,"payroll6/61.jpg"],[20.26666666666667,"payroll6/62.jpg"],[20.433333333333334,"payroll6/63.jpg"],[20.6,"payroll6/64.jpg"],[20.76666666666667,"payroll6/65.jpg"],[20.933333333333334,"payroll6/66.jpg"],[21.1,"payroll6/67.jpg"],[21.26666666666667,"payroll6/68.jpg"],[21.433333333333334,"payroll6/69.jpg"],[21.6,"payroll6/70.jpg"],[21.76666666666667,"payroll6/71.jpg"],[21.933333333333334,"payroll6/72.jpg"],[22.1,"payroll6/73.jpg"],[22.26666666666667,"payroll6/74.jpg"],[22.433333333333334,"payroll6/75.jpg"],[22.6,"payroll6/76.jpg"],[22.76666666666667,"payroll6/77.jpg"],[22.933333333333334,"payroll6/78.jpg"],[23.1,"payroll6/79.jpg"],[23.770000000000003,"payroll6/80.jpg"],[24.75,"payroll6/81.jpg"],[26.07,"payroll6/82.jpg"],[26.14,"payroll6/83.jpg"],[26.21,"payroll6/84.jpg"],[26.28,"payroll6/85.jpg"],[26.35,"payroll6/86.jpg"],[26.42,"payroll6/87.jpg"],[26.49,"payroll6/88.jpg"],[26.56,"payroll6/89.jpg"],[26.63,"payroll6/90.jpg"],[29.1,"payroll6/91.jpg"]],"cursor":[[7.2,877.68,440.37125,true],[16,995.94875,36.83375,true],[23.700000000000003,877.68,440.37125,true],[29,349.8225,109.4175,true]]}
import pay from './paid6.json'
import bank from './banks6.json'
const take={shots:[...base.shots,...payroll.shots.map(([t,file])=>[130+t,file])],cursor:[...base.cursor,...payroll.cursor.map(([t,...v])=>[130+t,...v])]}
const [payments,people]=pay[0].result.table.rows[0]
import brand from '../full-product/brand.json'
import forecast from './projection.json'
const sm=x=>x<0?0:x>=1?1:x*x*(3-2*x)
const mix=(a,b,k)=>a+(b-a)*k
const abs=(left,top)=>({position:'absolute',left,top})
const dark='#082c26',ivory='#f6f7f2',line='#53746a'
const ease=x=>1-(1-Math.min(1,Math.max(0,x)))**4
const lift=d=>({opacity:sm(d*2.6),transform:'translateY('+((1-ease(d*1.6))*35)+'px)'})
const tech=[
[26.4,37.54,'Query accuracy',['Schema mapping','Relationship checks','Query validation','Intent review'],[.32,2.8,5.05,7.2]],
[61.5,76.28,'Tenant isolation',['Verified identity','Tenant-aware queries','Row-level isolation','Final verification'],[.42,4.6,7.2,10.1]],
[47.25,56.65,'Security & privacy',['Query safety checks','Role-based access','Sensitive data detection','Data masking'],[.42,1.9,3.35,4.92]],
[94.25,102.15,'Visual analytics',['Dynamic visualization','Anomaly detection','Time-series forecasting','Prediction intervals'],[.25,1.85,4.6,6.6]]]
const jade='#ade5c8',pale='#e6f1eb',muted='#a8c7ba',face='Segoe UI'
function Route({path,p,color=jade}){return <path d={path} pathLength="1" strokeDasharray="1" strokeDashoffset={1-sm(p)} stroke={color} strokeWidth="3" fill="none" strokeLinecap="round"/>}
function Check({x,y,d}){return <g transform={'translate('+x+' '+y+')'} opacity={sm(d*3)}>
<circle r="19" fill={jade}/><g transform="translate(-10 -10)"><Route path="M1 10 L7 16 L19 3" p={d*2.35} color={dark}/></g></g>}
function Drawing({d,n}){
 const colors=[jade,'#a9cbea','#edc597']
 if(n===0){
 const u=sm((d-1.95)/1.13),num=x=>x.toLocaleString('en-US')
 return <svg width="768" height="630" fill={ivory} fontSize="31" style={{fontVariantNumeric:'tabular-nums'}}>
 <text x="0" y="40" fill={muted}>MySQL · March 2026 payroll</text>
 <text y="165" fontSize="89" letterSpacing="-3" fontWeight="600">{num(payments)}</text>
 <text y="221">Payments</text>
 <g opacity={u}><text x="407" y="165" fontSize="89" letterSpacing="-3" fontWeight="600">{num(people)}</text>
 <text x="408" y="221">People paid</text></g>
 <Route path="M268 137H364M348 121L364 137L348 153" p={d-1.55} color={muted}/>
 <defs><pattern id="p" x="0" y="0" width="7" height="7" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r="2.22" fill={jade}/></pattern>
 </defs>
 <g transform="translate(0 280)" clipPath="url(#counts)">
 <rect fill="url(#p)" width="700" height={Math.floor(people/100)*7}/>
 <rect fill="url(#p)" y={Math.floor(people/100)*7} width={(people%100)*7} height="7"/>
 {Array.from({length:payments-people},(_,i)=><circle key={i} cx={mix(((people+i)%100)*7+3,8+i*8,u)} cy={mix(Math.floor((people+i)/100)*7+3,295,u)} r={2.22+u*.75} fill={u>.12?'#efc484':jade}/>)}</g>
 <defs><clipPath id="counts"><rect width={709} height={310*ease(d/1.75)}/></clipPath></defs>
 <text x="260" y="585" fontSize="29" fill="#efc484" opacity={sm(d-2.82)}>{payments-people} additional payments</text></svg>}
 if(n===1)return <svg width="770" height="575" fontSize="28" fill={ivory}>
 <text x="0" y="37" fill={muted}>Shared database</text>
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
 <text x="155" y="560" textAnchor="middle">All companies</text>
 <g opacity={sm(d-4)}><text x="559" y="560" textAnchor="middle">Company A</text><Check x={675} y={550} d={d-7.1}/></g></svg>

 return <svg width="760" height="615" fill={ivory} fontSize="30">
 <text y="40" fill={muted}>Payroll statement</text>
 <rect x="1" y="92" width="695" height="435" rx="20" fill={ivory}/>
 <g transform="translate(40,132)" fill={dark}>
 <path d="M0 24L33 4L66 24Z M4 64H62 M12 32V56 M33 32V56 M54 32V56" stroke={dark} fill="none" strokeWidth="4"/>
 <text x="94" y="47" fontSize="37" fontWeight="600">{bank[0].result.table.rows[0][0]}</text>
 <path d="M0 99H612" stroke="#afc9c2"/>
 <text y="166" fill="#47635a">Pay period</text><text x="615" y="166" textAnchor="end">March 2026</text>
 <text y="253" fill="#47635a">Account number</text>
 {Array.from({length:12},(_,i)=><g key={i} transform={'translate('+(310+24*i+10*Math.floor(i/4))+' 244)'}>
 <path d="M-6 0H6" stroke="#849d94" strokeWidth="3" opacity={1-sm((d-2.2-i*.12)*3)}/>
 <circle r={7*sm((d-2.2-i*.12)*3)} fill={dark}/></g>)}
 <g opacity={sm(d-4.12)} transform="translate(0 291)">
 <rect width="616" height="69" rx="8" fill="#daeae1"/>
 <path d="M24 29V23A9 9 0 0 1 42 23V29M20 29H46V51H20Z" fill="none" stroke={dark} strokeWidth="3.5"/>
 <text x="67" y="44" fontSize="27" fontWeight="600">Account details restricted</text>
 </g></g></svg>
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
 return <Drawing d={d*(n===1?.68:n===0?.61:.86)} n={n}/>
}
function Insert({n,t}){
 const [start,stop,h,items,times]=tech[n],d=t-start
 const target=times.reduce((a,v,i)=>i? a+sm((d-v+.18)/.45)*95:a,0)
 return <AbsoluteFill style={{background:dark,clipPath:'inset(0 '+100*(1-sm(d/.42))+'% 0 '+100*sm((t-stop+.44)/.44)+'%)'}}>
 <div style={{...abs(124,87),fontSize:36,display:'flex',alignItems:'center',gap:15,fontWeight:600}}><Img src={staticFile('reverse.svg')} style={{width:46,}}/>{brand.name}</div>
 <div style={{...abs(122,245),...lift(d-.12)}}><div style={{fontSize:83,fontWeight:550,letterSpacing:-3.5,marginBottom:62}}>{h}</div>
 <div style={{position:'relative'}}>{items.map((v,i)=><div key={v} style={{display:'flex',alignItems:'center',height:95,borderTop:'1px solid '+line,width:789,paddingLeft:42,fontSize:42,letterSpacing:-.7,...lift(d-.36-i*.09)}}>{v}</div>)}
 <div style={{...abs(0,36+target),height:26,width:6,background:'#a6dec9'}}/></div></div>
 <div style={{...abs(1050,246),...lift(d-.45)}}><Detail n={n} d={d}/></div>
 </AbsoluteFill>
}

const map=[[0,34.23],[3.55,38.6],[4.65,39.7],[9.87,42.6],[10.2,43],[12.5,45.4],[13.52,46.48],[19,48.65],[19.01,130],[24.68,137.2],[25.6,138.4],[28,139.7],[34.9,143],[35,146.22],[39.62,153.72],[40.42,154.8],[41.5,156],[41.97,156.7],[43.05,159.2],[45.2,159.8],[52,160],[52.01,0],[62,0.25],[64.5,4.87],[65.3,5.92],[67.65,6.2],[67.66,15.49],[70.35,17.1],[70.36,51.27],[74.3,57.1],[75.18,58.26],[76,60],[76.7,60.7],[78.3,62.22],[80.05,65.17],[81.35,67.2],[82.2,70.07],[83.2,71.2],[84.3,73.1],[86.1,75.38],[89.38,77],[89.39,80.36],[95.1,89.91],[95.9,91],[97.65,94.92],[98.25,95.8],[99.2,97.3],[100,98],[100.01,108.25],[107.7,111.9],[108.45,113.25],[109.12,114.3],[114.33,116.8],[120,119.95]]
const camera=[[0,1.07,560,350],[3.45,1.32,560,355],[4.5,1,560,350],[5.25,1,560,350],[6.68,1.55,445,395],[12.5,1.55,445,395],[13.5,1,560,350],[16.2,1,560,350],[17.9,1,560,350],[19,1,560,350],[19.01,1.19,560,352],[24.55,1.29,560,352],[25.6,1,560,350],[26,1,560,350],[27.5,1,560,350],[34.9,1,560,350],[35,1.2,560,350],[39.6,1.26,560,353],[40.42,1,560,350],[43.25,1,560,350],[44.64,1.225,560,401],[52,1.225,560,401],[52.01,1.14,560,350],[64.5,1.27,560,350],[65.3,1,560,350],[66,1.89,304,293],[70.35,1.89,304,293],[70.36,1.18,560,352],[74.3,1.28,560,350],[75.18,1,560,350],[83.2,1,560,350],[84.4,1.21,560,401],[88,1.21,560,401],[89.38,1,560,350],[89.39,1.25,560,361],[95.1,1.25,560,361],[95.92,1,560,350],[100,1,560,350],[100.01,1.25,560,352],[107.7,1.25,560,352],[108.4,1,560,350],[109.7,1,560,350],[111.32,1.87,820,320],[113.46,1.87,820,320],[114.45,1,560,350],[121,1,560,350]]
function sample(arr,s,smooth){
 const i=arr.findIndex(k=>k[0]>s),a=arr[i-1],b=arr[i],u=(s-a[0])/(b[0]-a[0])
 return a.map((v,j)=>mix(v,b[j],smooth?sm(u):u))
}
function Film(){
const sec=useCurrentFrame()/24
const retime=[[0,0],[4.6,0],[8,4.6],[11,9.87],[13.15,13.55],[16,18.85],[16.01,19.01],[22,25.67],[27,28],[37,34.85],[37.01,35],[42.4,40.5],[44.85,43.13],[48,45.2],[50,51.6],[50.01,62],[56.2,65.45],[59.2,67.65],[59.21,67.66],[62,70.25],[75.86,70.35],[75.87,70.36],[79.2,75.2],[81.4,78.4],[82.6,80],[84.4,83.4],[86,86.5],[87.4,89.38],[87.41,89.39],[92.65,95.95],[94.5,98.9],[95,99.3],[95.01,100.1],[101,107.65],[102.4,109.4],[105,111.32],[108,113.46],[109.2,114.45],[121,119.99]]
const [,old]=sample(retime,sec,false)
const [,t]=sample(map,old,false),[,z,x,y]=sample(camera,old,true)
const [start,file]=take.shots.filter(k=>k[0]<=t).at(-1)
const role=old<67.66?'HR administrator':'Department manager'
const n=tech.findIndex(([a,b])=>sec>=a&&sec<b)
const end=sm((sec-109.8)/.68)
return <AbsoluteFill style={{background:'#082c26',fontFamily:'Segoe UI',color:ivory,overflow:'hidden'}}>
<div style={{...abs(128,20),width:1664,height:1040,borderRadius:20,overflow:'hidden'}}>
<div style={{...abs(0,0),transformOrigin:'0 0',transform:'translate(832px,520px) scale('+z*1664/1120+') translate('+(-x)+'px,'+(-y)+'px)',width:1120,height:700}}>
<Img src={staticFile(file)} style={{width:1120,height:700}}/>
{take.cursor.map(([when,cx,cy],j)=>{
 const d=t-when;if(d<-.7||d>.54)return null
 const v=sm((d+.7)/.64)
 return <div key={j} style={{position:'absolute',left:cx+((cx>600?-125:110)*(1-v)),top:cy+(cy>300?-55:74)*(1-v),opacity:sm((d+.7)*5)*(1-sm((d-.18)*3)),transform:'scale('+(1-.2*Math.exp(-d*d*230))+')'}}>
 {d>=0&&<div style={{width:50,height:50,position:'absolute',left:-25,top:-25,border:'2px solid #137756',borderRadius:'50%',opacity:1-sm(d*3),transform:'scale('+sm(d*3)+')'}}/>}
 <svg width="23" height="30" style={{filter:'drop-shadow(0 1px 2px #0004)'}}><path d="M2 2L3 24L9 18L14 28L19 25L14 16L22 15Z" fill="#111" stroke="white" strokeWidth="1.7"/></svg></div>})}
</div></div>
{old>=65.7&&old<70.35&&<div style={{...abs(440,142),color:dark,fontWeight:600,fontSize:47,letterSpacing:-1,opacity:sm((old-65.7)*3)*sm((70.35-old)*3)}}>{role}</div>}
{n>=0&&<Insert n={n} t={sec}/>}
<AbsoluteFill style={{background:dark,alignItems:'center',justifyContent:'center',opacity:1-sm((sec-4.05)/.92)}}><div style={{opacity:sm(sec/1.1),display:'flex',alignItems:'center',gap:28,color:ivory,fontWeight:650,fontSize:128,letterSpacing:-5}}><Img src={staticFile('reverse.svg')} style={{width:120,}}/>{brand.name}</div></AbsoluteFill>
{end>0&&<AbsoluteFill style={{background:dark,color:ivory,opacity:end,alignItems:'center',justifyContent:'center'}}>
<div style={{display:'flex',gap:28,alignItems:'center',fontWeight:650,fontSize:128,letterSpacing:-5,...lift(sec-110.2)}}><Img src={staticFile('reverse.svg')} width={120} style={{}}/>{brand.name}</div>
<div style={{marginTop:34,fontSize:43,letterSpacing:-1,...lift(sec-110.5)}}>Secure Multi-Tenant Natural Language Interface for Database Querying</div>
<div style={{marginTop:56,fontSize:29,...lift(sec-110.9)}}>SLIIT　 /　 J26-SE-347　 /　 IEEE R10 TENSYMP 2027</div></AbsoluteFill>}
</AbsoluteFill>}
registerRoot(()=> <Composition id="TrustQLV8" component={Film} durationInFrames={2880} fps={24} width={1920} height={1080}/>)
