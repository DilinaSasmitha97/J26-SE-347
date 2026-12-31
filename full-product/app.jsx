import React,{useEffect,useRef,useState} from 'react'
import {createRoot} from 'react-dom/client'
import './app.css'
import brand from './brand.json'
document.title=brand.name+' · Ask a question'

const icons={
  chat:'M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6 4V6a2 2 0 0 1 2-2M8 9h8m-8 4h5',
  expand:'M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5',plus:'M5 12h14M12 5v14',
  send:'M12 20V4m-7 7 7-7 7 7',
  chart:'M3 20h18M6 16v-5m6 5V4m6 12V8',table:'M3 4h18v16H3zM3 9h18M3 14h18M10 9v11',
  prev:'M15 6l-6 6 6 6',next:'M9 6l6 6-6 6'
}
function Icon({name}){
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={icons[name]}/></svg>
}
function Mark(){return <img className="mark" alt="" src="/brand.svg"/>}
const display=v=>v==null?'—':typeof v==='number'?v.toLocaleString(undefined,{maximumFractionDigits:10}):String(v)
const title=s=>s.replaceAll('_',' ').replace(/^./,c=>c.toUpperCase())
const collator=new Intl.Collator(undefined,{numeric:true,sensitivity:'base'})
function Table({data:{columns,rows,confidence}}){
  const [search,filter]=useState(''),[page,go]=useState(0),[sort,order]=useState({})
  const matches=rows.filter(row=>row.some(v=>String(v??'').toLowerCase().includes(search.toLowerCase())))
  const {i,dir}=sort
  if(dir) matches.sort((a,b)=>dir*(Number.isFinite(a[i]) && Number.isFinite(b[i])?a[i]-b[i]:collator.compare(a[i],b[i])))
  const start=page*10
  return <>
    {confidence && <small>{Math.round(confidence*100)}% prediction range</small>}
    {rows.length>1 && <input type="search" placeholder="Find in results" aria-label="Find in results" value={search} onChange={e=>{filter(e.target.value);go(0)}}/>}
    <div className="scroll"><table><thead><tr>{columns.map((c,j)=><th key={j} aria-sort={i===j?dir===1?'ascending':'descending':'none'}>
      <button onClick={()=>{order({i:j,dir:i===j?-dir:1});go(0)}}>{title(c)} {i===j?dir===1?'↑':'↓':'↕'}</button>
    </th>)}</tr></thead><tbody>{matches.slice(start,start+10).map((row,k)=><tr key={k}>{row.map((v,j)=><td key={j}>{display(v)}</td>)}</tr>)}</tbody></table></div>
    <footer>{matches.length? (start+1)+'–'+Math.min(start+10,matches.length)+' of '+matches.length:'No matching rows'}
      {matches.length>10 && <><button aria-label="Previous page" disabled={!page} onClick={()=>go(page-1)}><Icon name="prev"/></button>
      <button aria-label="Next page" disabled={start+10>=matches.length} onClick={()=>go(page+1)}><Icon name="next"/></button></>}
    </footer>
  </>
}
function forecastGap(question,points){
  if(!points.length || !/\bnext (?:three|3) months\b/i.test(question))return
  const now=new Date()
  const months=[1,2,3].map(i=>new Date(now.getFullYear(),now.getMonth()+i,1))
  const keys=points.map(([label])=>{
    const iso=String(label).match(/^(\d{4})-(\d\d)(?:-\d\d)?$/)
    if(iso)return Number(iso[1])*12+Number(iso[2])-1
    if(!/^[a-z]+ \d{4}$/i.test(label))return null
    const d=new Date('1 '+label)
    return isNaN(d)?null:d.getFullYear()*12+d.getMonth()
  })
  if(keys.includes(null))return
  if(months.some(m=>!keys.includes(m.getFullYear()*12+m.getMonth()))){
    const fmt=d=>d.toLocaleDateString('en',{month:'short',year:'numeric'})
    return 'These estimates do not cover all of the next three months ('+fmt(months[0])+' to '+fmt(months[2])+') based on today’s date.'
  }
}
function layerName(layer){
  const m=layer.mark
  if(m?.type==='area' && layer.encoding?.y2)return 'Prediction range'
  if(m?.color==='#F58518')return 'Forecast'
  if(m?.color==='#D62728')return 'Unusual values'
  if(m?.color==='#4C78A8')return 'Observed'
}
function plotMarks(view){
  const points=[]
  function walk(node){
    if(node.role==='mark' && ['symbol','rect','arc','line'].includes(node.marktype)){
      for(const item of node.items){
        if(!item.datum || !Number.isFinite(item.x)||!Number.isFinite(item.y))continue
        const angle=(item.startAngle+item.endAngle)/2,r=(item.outerRadius+item.innerRadius)/2
        const x=item.x+(node.marktype==='arc'?Math.sin(angle)*r:(item.width||0)/2)
        const y=item.y+(node.marktype==='arc'?-Math.cos(angle)*r:(item.height||0)/2)
        points.push({x,y,label:item.description || Object.entries(item.datum)
          .filter(([k,v])=>!k.startsWith('_') && v!=null).map(([k,v])=>title(k)+': '+display(v)).join('; ')})
      }
    }else node.items?.forEach(walk)
  }
  walk(view.scenegraph().root)
  return points.sort((a,b)=>a.x-b.x||a.y-b.y).filter((p,i,arr)=>!i||p.x!==arr[i-1].x||p.y!==arr[i-1].y)
}

function Chart({spec,expanded}){
  const ref=useRef(),viewport=useRef(),viewRef=useRef(),drag=useRef()
  const [width,resize]=useState(0)
  useEffect(()=>{
    const observer=new ResizeObserver(([e])=>resize(Math.round(e.contentRect.width)))
    if(ref.current)observer.observe(viewport.current)
    return ()=>observer.disconnect()
  },[])
  const [hidden,hide]=useState([]),[tip,inspect]=useState(null),[selection,selectRange]=useState(null)
  const [ready,setReady]=useState(false),[exportError,setExportError]=useState(false)
  const series=spec.layer||[spec]
  const labels=[...new Set(series.map(layerName).filter(Boolean))]
  const temporal=series[0]?.encoding?.x?.type==='temporal'
  const [failed,fail]=useState(false),[zoom,setZoom]=useState(1)
  useEffect(()=>{
    if(!width)return
    let gone=false,view
    setReady(false);inspect(null)
    import('vega-embed').then(async({default:embed})=>{
      if(gone)return
      const grammar=structuredClone(spec)
      grammar.background='white'
      const plotWidth=Math.round(width*zoom)
      if(grammar.layer)grammar.layer=grammar.layer.filter(layer=>!hidden.includes(layerName(layer)))
      const style=layer=>{
        const mark=layer.mark
        if(mark && typeof mark==='object'){
          const colors={'#4C78A8':'#226e91','#F58518':'#7952c5','#D62728':'#ce543d'}
          if(colors[mark.color])mark.color=colors[mark.color]
          if(mark.type==='line'){
            mark.strokeWidth=2.5
            if(mark.point===true && mark.color)mark.point={filled:true,fill:mark.color,size:width<500?12:28}
          }
        }
        const y=layer.encoding?.y
        if(y?.type==='quantitative' && y.axis!==null)y.axis={...y.axis,format:'.3~s',labelExpr:"replace(datum.label, 'G', 'B')",...(width<500?{title:null}:{})}
        layer.layer?.forEach(style)
      }
      style(grammar)
      // A text bar made of hashes can be mistaken for a second category.
      // Drop only redundant visual grouping, never combine distinct rows.
      const enc=grammar.encoding,rows=grammar.data?.values
      const group=enc?.color?.field
      if((grammar.mark?.type||grammar.mark)==='bar' && group && enc.xOffset?.field===group &&
        enc.x?.field && rows?.length && rows.every(row=>/^#+$/.test(String(row[group]).trim())) &&
        new Set(rows.map(row=>row[enc.x.field])).size===rows.length){
        delete enc.color
        delete enc.xOffset
      }
      if(expanded)grammar.height=Math.max(300,innerHeight*.52)
      if((grammar.mark?.type || grammar.mark)==='bar' && !grammar.encoding?.color?.field){
        grammar.mark={...(typeof grammar.mark==='object'?grammar.mark:{}),type:'bar',color:'#226e91',fill:'#226e91'}
      }
      if(!grammar.facet && !grammar.concat){
        grammar.width=Math.max(155,grammar.autosize?.type==='fit'?plotWidth-2:plotWidth-(width<500?65:104))
        if(width<500 && typeof grammar.title==='string'){
          const lines=[]
          for(const word of grammar.title.split(/\s+/)){
            if(!lines.length || lines.at(-1).length+word.length>=Math.floor(grammar.width/8))lines.push(word)
            else lines[lines.length-1]+=' '+word
          }
          grammar.title={text:lines,anchor:'start',fontSize:13,offset:14}
        }
        else if(grammar.title && typeof grammar.title==='string')grammar.title={text:grammar.title,anchor:'start',fontSize:14,offset:20,limit:grammar.width}
        if(!expanded && width<500)grammar.height=grammar.autosize?.type==='fit'?310:240
      }
      const config={font:'Segoe UI',range:{category:['#237b83','#7655be','#cb7841','#5474ac','#be526b','#70934e','#9e6b58','#64768c']},bar:{color:'#137a4f',cornerRadiusEnd:4},axis:{domain:false,ticks:false,labelPadding:9,titlePadding:14,gridColor:'#e8eeec',labelLimit:width<500?80:145,labelColor:'#475850',labelFontSize:12},view:{stroke:null}}
      config.legend={orient:'bottom',direction:'horizontal',labelFontSize:11}
      const mount=document.createElement('div')
      ref.current.replaceChildren(mount)
      const result=await embed(mount,grammar,{config,actions:false,renderer:'svg',tooltip:false})
      view=result.view
      if(gone)view.finalize()
      else {viewRef.current=view;setReady(true)}
    }).catch(()=>{if(!gone)fail(true)})
    return ()=>{gone=true;view?.finalize()}
  },[spec,expanded,width,zoom,hidden])
  const marks=useRef([]),anchor=useRef(0)
  React.useLayoutEffect(()=>{
    if(!ready || !viewRef.current)return
    marks.current=plotMarks(viewRef.current)
    const el=viewport.current
    el.scrollLeft=anchor.current*el.scrollWidth
  },[ready])
  function focusRange(start,end){
    const el=viewport.current
    const fraction=Math.min(1,Math.max(.125,end-start))
    anchor.current=Math.max(0,Math.min(1-fraction,start))
    inspect(null)
    setZoom(1/fraction)
    el.scrollLeft=anchor.current*el.scrollWidth
  }
  function coordinates(){
    const svg=ref.current.querySelector('svg')
    const frame=svg?.querySelector('.role-frame > g')
    const matrix=frame?.getScreenCTM()
    if(!matrix)return
    const rect=viewport.current.getBoundingClientRect()
    return {left:matrix.e-rect.left,top:matrix.f-rect.top,s:matrix.a}
  }
  function pointAt(e){
    if(!ready)return
    const pos=coordinates()
    if(!pos)return
    const rect=viewport.current.getBoundingClientRect()
    const x=e.clientX-rect.left,y=e.clientY-rect.top
    if(drag.current!=null){
      selectRange([drag.current,x])
      return
    }
    const arc=e.target.closest('.mark-arc path')
    if(arc?.getAttribute('aria-label')){
      inspect({px:x,py:y,label:arc.getAttribute('aria-label')})
      return
    }
    let best=Infinity,match
    marks.current.forEach((p,index)=>{
      const px=pos.left+p.x*pos.s,py=pos.top+p.y*pos.s
      const distance=Math.abs(px-x)+Math.abs(py-y)*.18
      if(distance<best){best=distance;match={...p,index,px,py}}
    })
    inspect(best<105?match:null)
  }
  function navigate(e){
    if(e.key==='Escape')return inspect(null)
    if(!ready || !['ArrowRight','ArrowLeft'].includes(e.key)||!marks.current.length)return
    e.preventDefault()
    const index=Math.max(0,Math.min(marks.current.length-1,(tip?.index??-1)+(e.key==='ArrowRight'?1:-1)))
    const p=marks.current[index],el=viewport.current,pos=coordinates()
    if(!pos)return
    el.scrollLeft+=pos.left+p.x*pos.s-el.clientWidth/2
    const next=coordinates()
    inspect({...p,index,scroll:el.scrollLeft,px:next.left+p.x*next.s,py:next.top+p.y*next.s})
  }
  async function download(){
    try{
      setExportError(false)
      const link=document.createElement('a')
      link.href=await viewRef.current.toImageURL('png',2)
      link.download=brand.name+'-chart.png'
      link.click()
    }catch{setExportError(true)}
  }
  if(failed)return <p>This chart couldn’t be displayed. You can still view the table.</p>
  return <>
    <div className="plotTools">
      {temporal && <button onClick={()=>focusRange(.5,1)}>Latest half</button>}
      {expanded && [1,2,4].map(n=><button key={n} aria-pressed={zoom===n} onClick={()=>focusRange(0,1/n)}>{n}×</button>)}
      <button disabled={zoom===1&&!hidden.length} onClick={()=>{hide([]);focusRange(0,1)}}>Reset</button>
      <button disabled={!ready} onClick={download}>Download PNG</button>
    </div>
    {exportError && <p role="alert">The image couldn’t be saved. Please try again.</p>}
    <div className="plotBox">
      <div ref={viewport} className="plotViewport" tabIndex={0} aria-label="Chart. Use left and right arrows to explore values."
        onScroll={()=>{if(tip && tip.scroll!==viewport.current.scrollLeft)inspect(null)}} onKeyDown={navigate} onBlur={()=>inspect(null)}
        onPointerDown={e=>{
          if(e.button!==0)return
          pointAt(e)
          if(e.pointerType!=='touch'){
            drag.current=e.clientX-e.currentTarget.getBoundingClientRect().left
            e.currentTarget.setPointerCapture(e.pointerId)
          }
        }}
        onPointerMove={pointAt} onPointerLeave={e=>{if(e.pointerType!=='touch')inspect(null)}}
        onPointerCancel={()=>{drag.current=null;selectRange(null);inspect(null)}}
        onPointerUp={e=>{
          const el=e.currentTarget,x=e.clientX-el.getBoundingClientRect().left,start=drag.current
          drag.current=null;selectRange(null)
          if(start!=null && Math.abs(start-x)>20){
            focusRange((el.scrollLeft+Math.min(x,start))/el.scrollWidth,(el.scrollLeft+Math.max(x,start))/el.scrollWidth)
          }
        }}>
        <div style={{width:zoom*100+'%'}}><div className="chart" ref={ref}/></div>
      </div>
      {selection && <div className="brush" style={{left:Math.min(...selection),width:Math.abs(selection[1]-selection[0])}}/>}
      {tip && !selection && <div className="guide" aria-live="polite">
        <i style={{left:tip.px}}/><b style={{top:tip.py}}/>
        <span style={{left:Math.max(0,Math.min(width-232,tip.px-110)),...(tip.py<130?{bottom:12}:{top:10})}}>{tip.label}</span>
      </div>}
    </div>
    {labels.length>1 && <div className="series">{labels.map(label=>
      <button key={label} aria-pressed={!hidden.includes(label)} aria-label={'Show '+label} disabled={!hidden.includes(label) && hidden.length===labels.length-1}
        onClick={()=>hide(old=>old.includes(label)?old.filter(l=>l!==label):[...old,label])}>
        <i data-series={label}/>{label}
      </button>)}</div>}
    <div className="plotHint">Tap or hover for values · Drag to zoom · Use ← → to explore</div>
  </>
}
const compact=v=>new Intl.NumberFormat('en',{notation:'compact',maximumFractionDigits:2}).format(v)
function Recovery({message,onEdit,retry}){
  return <div className="recovery">
    <p>{message}</p>
    <div>{retry && <button onClick={retry}>Try again</button>}
      <button className="edit" onClick={onEdit}>Edit question</button></div>
  </div>
}

function Result({data,onEdit,question}){
  const [active,select]=useState(0),[expanded,expand]=useState(false)
  const dialog=useRef()
  const {answer,table,charts,forecast,unusual,notice,truncated}=data
  const analytical=!!(forecast||unusual||notice)
  const tabs=analytical?charts.slice(0,1):[...charts]
  if(forecast)tabs.push({label:'Estimates',data:forecast})
  tabs.push({label:analytical?'Past data':'Table',data:table})
  if(!analytical && table.rows.length===2 && !charts.length && !truncated && table.columns.length>1){
    tabs.unshift({label:'Compare',comparison:true})
  }
  const tab=tabs[active]
  const single=table.rows.length===1 && table.columns.length===1
  const points=forecast?.columns.length===4 ? forecast.rows : []
  const dates=points.length?[points[0][0],points.at(-1)[0]].filter((d,i,a)=>!i||d!==a[0]).join(' – '):''
  const gap=forecastGap(question,points)
  const record=!analytical && table.rows.length===1 && !truncated
  const empty=!analytical && !table.rows.length
  const sentences=!analytical && answer && answer.length>240 && typeof Intl.Segmenter==='function'
    ? Array.from(new Intl.Segmenter('en',{granularity:'sentence'}).segment(answer),s=>s.segment) : []
  const split=sentences.length>1 && sentences[0].length>=45
  const summary=split?sentences[0]:answer
  const details=analytical?answer:split?sentences.slice(1).join(''):null
  const lead=forecast?'Forecast estimates'+(dates?' for '+dates:''):
    notice?'Historical results':
    unusual? (unusual.rows.length ? unusual.rows.length+' unusual '+(unusual.rows.length===1?'observation':'observations')+' flagged':'No unusual observations found'):
    summary || (record ? '' : truncated?'Matching results':table.rows.length+' results')
  if(empty)return <Recovery message={answer || 'No matches found. Try a different name or date range.'} onEdit={onEdit}/>
  return <div className="result">
    {record && single ? <div className="metric">
      <span>{title(table.columns[0])}</span><strong>{table.rows[0][0]==null?'Not available':display(table.rows[0][0])}</strong>
      {summary && <p>{summary}</p>}
    </div> : lead && <p className={analytical || !answer?'headline':'summaryText'}>{lead}</p>}
    {record && !single && <dl className="facts">{table.columns.map((column,i)=>
      <div key={i}><dt>{title(column)}</dt><dd>{display(table.rows[0][i])}</dd></div>)}</dl>}
    {points.length>0 && <>
      <div className="estimates">{points.length<=6 && points.map(([date,value])=><div key={date}>{date}<strong title={display(value)}>{Number.isFinite(value)?compact(value):display(value)}</strong></div>)}</div>
      {gap?<p className="dateGap">{gap}</p>:<p className="hint">Check the forecast dates against the period you requested.</p>}
    </>}
    {notice && <div className="notice"><p>{notice} {table.rows.length?'You can still explore the available history.':''}</p><button className="edit" onClick={onEdit}>Edit question</button></div>}
    {truncated && <p>Only the first {table.rows.length} rows are shown.</p>}
    {!!table.rows.length && (!record || charts.length>0) && <section>
      <nav>{tabs.map((t,j)=><button aria-pressed={j===active} key={j} onClick={()=>select(j)}><Icon name={t.spec?'chart':'table'}/>{t.label}</button>)}
        {tab.spec && <button className="zoom" aria-label="Expand chart" title="Expand chart" onClick={()=>{expand(true);dialog.current.showModal()}}><Icon name="expand"/></button>}
      </nav>
      <div className="panel" key={active}>{tab.comparison?<div className="scroll"><table className="comparison">
        <thead><tr><th>Detail</th><th>First result</th><th>Second result</th></tr></thead>
        <tbody>{table.columns.map((column,i)=><tr key={i}><th scope="row">{title(column)}</th>
          {table.rows.map((row,j)=><td key={j}>{display(row[i])}</td>)}</tr>)}</tbody>
      </table></div>:tab.spec?<Chart spec={tab.spec}/>:<Table data={tab.data}/>}</div>
    </section>}
    {unusual && <details><summary>Unusual observations ({unusual.rows.length})</summary>{unusual.rows.length?<Table data={unusual}/>:<p>No unusual observations were found.</p>}</details>}
    {details && <details><summary>More details</summary><p>{details}</p></details>}
    <dialog ref={dialog} onClose={()=>expand(false)}><header>{tab.label}<button aria-label="Close chart" onClick={()=>dialog.current.close()}>×</button></header>{expanded && <Chart spec={tab.spec} expanded/>}</dialog>
  </div>
}
async function ask(payload,onProgress,signal){
  const response=await fetch('/ask',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/x-ndjson'},
    signal,body:JSON.stringify(payload)})
  if(!response.headers.get('content-type')?.includes('application/x-ndjson'))return response.json()
  const reader=response.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer=''
  while(true){
    const {done,value}=await reader.read()
    if(done)throw Error('Incomplete response')
    const lines=(buffer+value).split('\n')
    buffer=lines.pop()
    for(const line of lines){
      const event=JSON.parse(line)
      if(event.data)return event.data
      onProgress(event.progress)
    }
  }
}
function Clarification({data,choose,cancel,text,edit,box,onEdit}){
  const choices=data.options || []
  const limit=Math.max(0,data.maxReply)
  return <div className="clarify">
    <div className="caption"><Icon name="chat"/>{choices.length?'Choose a match':'One more detail'}</div>
    <p id="followup">{data.prompt}</p>
    {choices.length>0 && <div className="options" role="group" aria-labelledby="followup">
      {choices.map((label,i)=><button key={i} className="choice" onClick={()=>choose(i)}>
        <span>{label}{data.details?.[i] && <small>{data.details[i]}</small>}</span><Icon name="next"/>
      </button>)}
    </div>}
    {limit>0 ?
    <form className="inlineReply" onSubmit={e=>{e.preventDefault();choose()}}>
      <textarea autoComplete="off" ref={box} rows="1" aria-label="Your reply" aria-describedby="followup" placeholder={choices.length?'Or type your own answer…':data.kind==='name'?'Enter the full name…':'Type your answer…'}
        maxLength={limit} value={text} onChange={e=>edit(e.target.value)}
        onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();choose()}}}/>
      <button disabled={!text.trim()} aria-label="Send reply"><Icon name="send"/></button>
    </form> : <button className="edit" onClick={onEdit}>Shorten your question to add a reply</button>}
    <button className="cancel" onClick={cancel}>Start a new question</button>
  </div>
}
function Progress({steps}){
  return <div className="steps">
    {steps.slice(0,-1).map(step=><div key={step}><span aria-hidden="true">{'\u2713'}</span>{step.replace(/\u2026$/, '')}</div>)}
    <p className="loading">{steps.at(-1)||'Sending your question...'}</p>
  </div>
}

function App(){
  const [current,save]=useState(null),[text,edit]=useState('')
  const id=current?.id
  const box=useRef(),feed=useRef(),origin=useRef(null)
  React.useLayoutEffect(()=>{
    const form=box.current?.form
    const top=origin.current
    origin.current=null
    if(form && top!=null && !matchMedia('(prefers-reduced-motion: reduce)').matches){
      const delta=top-form.getBoundingClientRect().top
      form.animate([{transform:'translateY('+delta+'px)'},{transform:'translateY(0)'}],
        {duration:390,easing:'cubic-bezier(.22,1,.36,1)'})
    }
  },[id])
  function stop(){
    current.controller.abort()
    save({id,turns:current.turns,data:{error:'Stopped.'}})
    box.current?.focus()
  }
  const ticket=current?.data?.ticket
  const options=current?.data?.options
  function reset(){
    current?.controller?.abort()
    save(null)
    edit('')
    requestAnimationFrame(()=>box.current?.focus())
  }
  function editOriginal(){reset();edit(current.turns[0])}
  async function submit(index,custom){
    const q=(custom??text).trim()
    if(current?.busy || (index==null&&!q)) return
    const key=ticket?id:crypto.randomUUID()
    const reply=index!=null ? [options[index],current.data.details?.[index]].filter(Boolean).join(' · ') : q
    if(!current)origin.current=box.current.form.getBoundingClientRect().top
    const controller=new AbortController()
    const entry={id:key,controller,steps:[],busy:true,turns:ticket?[...current.turns,current.data.prompt,reply]:[q]}
    save(entry)
    edit('')
    let data
    try{
      data=await ask(ticket?{ticket,index,reply:q}:{question:q},progress=>{
        save(x=>x?.controller===controller && progress && !x.steps.includes(progress)
          ? {...x,steps:[...x.steps,progress]} : x)
      },controller.signal)
    }catch{data={error:'I couldn’t reach '+brand.name+'. Please try again.'}}
    save(x=>x?.controller===controller?{id:key,turns:entry.turns,data}:x)
  }
  useEffect(()=>{
    if(box.current){box.current.style.height='auto';box.current.style.height=box.current.scrollHeight+'px'}
  },[text,id,options,ticket])
  useEffect(()=>{if(feed.current)feed.current.scrollTop=0},[id])
  useEffect(()=>{
    if(!ticket)return
    feed.current?.querySelector('.clarify')?.scrollIntoView({block:'nearest'})
    if(options?.length) feed.current?.querySelector('.choice')?.focus({preventScroll:true})
    else box.current?.focus({preventScroll:true})
  },[ticket])
  useEffect(()=>{
    if(current?.turns.length>1)feed.current?.querySelector('.response')?.scrollIntoView({block:'nearest'})
  },[current?.turns.length])
  return <div className="shell">
    <header className="topbar"><div>
      <span><Mark/>{brand.name}</span>
      <button className="new" disabled={!current&&!text} onClick={reset}><Icon name="plus"/>New question</button>
    </div></header>
    <main className={current?'reading':'welcome'}>
      {current?<article ref={feed}><div className="content" key={id}>
        {current.turns.map((line,k)=>k%2
          ? <div className="spoken" key={k}><Mark/><p>{line}</p></div>
          : <p key={k} className="bubble">{line}</p>)}
        <div className="response" aria-live="polite"><Mark/><div>
          {current.busy?<Progress steps={current.steps}/>:current.data.error?
            <Recovery message={current.data.error} onEdit={editOriginal}
              retry={current.turns.length===1 && /try again|stopped/i.test(current.data.error) ? ()=>submit(undefined,current.turns[0]) : undefined}/>:ticket?
            <Clarification onEdit={editOriginal} data={current.data} choose={submit} cancel={reset} text={text} edit={edit} box={box}/>:<Result question={current.turns[0]} onEdit={editOriginal} key={current.turns.length} data={current.data}/>}
        </div></div>
      </div></article>:<div className="intro"><Mark/><h1>What would you like to know?</h1></div>}
      {!ticket && <form className="composer" onSubmit={e=>{e.preventDefault();submit()}}>
        <textarea autoComplete="off" autoFocus={innerWidth>760} ref={box} rows="1" aria-label={ticket?'Your reply':'Ask a question'} placeholder={ticket?(current.data.kind==='name'?'Enter the full name…':'Type your answer…'):current?'Ask a new question…':'Ask a question…'} maxLength={ticket?Math.max(0,current.data.maxReply):2000} value={text} onChange={e=>edit(e.target.value)}
          onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();submit()}}}/>
        {current?.busy?<button type="button" className="stop" onClick={stop}><span/>Stop</button>:
          <button aria-label="Send question" disabled={!text.trim()}><Icon name="send"/></button>}
      </form>}
    </main>
  </div>
}
createRoot(document.getElementById('root')).render(<App/>)
