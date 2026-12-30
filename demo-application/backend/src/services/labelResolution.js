// Business labels only. Record identity and contacts use their existing paths.
const { createHash } = require('node:crypto');
const { SecureQueryError } = require('./secureQueryService');

const boundary = new Set(('a an the of for as in at by from with and or to is are whose who all any my our across ' +
  'please give show tell list find me get count many how what which number employee employees staff people ' +
  'named called working work have has do does with title titles job jobs position positions department departments ' +
  'project projects team teams location locations product products branch division category role name names ' +
  'exact exactly literal equal equals during since between last this month year hired status statuses').split(' '));

function phrases(question) {
  const result = [];
  let segment = [];
  const flush = () => {
    if (segment.length) {
      const text = question.slice(segment[0].index,segment.at(-1).index+segment.at(-1)[0].length);
      if (text.length <= 100) result.push({text, words:segment.map(m=>m[0].toLowerCase())});
    }
    segment = [];
  };
  // Keep quoted labels intact even if they include words such as "and".
  const tokens = /"([^"]{1,100})"|\u201c([^\u201d]{1,100})\u201d|\u2018([^\u2019]{1,100})\u2019|(?<!\p{L})'([^']{1,100})'(?!\p{L})|[\p{L}\p{N}]+/gu;
  for (const m of question.matchAll(tokens)) {
    const quoted=m.slice(1).find(Boolean);
    if (quoted) {
      flush();
      result.push({text:quoted, words:quoted.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [], quoted:true});
      continue;
    }
    if (segment.length && /[,;?!]/.test(question.slice(segment.at(-1).index,m.index))) flush();
    if (boundary.has(m[0].toLowerCase())) flush();
    else segment.push(m);
  }
  flush();
  return result.filter(p=>p.words.some(w=>w.length>=2)).slice(0,12);
}

// Conservatively recognize one edit or adjacent transposition in longer words.
function near(a,b) {
  if (Math.min(a.length,b.length)<4 || Math.abs(a.length-b.length)>1) return false;
  if (a.length>b.length) return near(b,a);
  let i=0;
  while (i<a.length && a[i]===b[i]) i++;
  if (a.length!==b.length) return a.slice(i)===b.slice(i+1);
  return a.slice(i+1)===b.slice(i+1) ||
    (a[i]===b[i+1] && a[i+1]===b[i] && a.slice(i+2)===b.slice(i+2));
}

function rank({text,words},value) {
  if (text.toLowerCase()===value.toLowerCase()) return 4;
  const parts=value.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
  let best=0;
  for (let i=0;i<=parts.length-words.length;i++) {
    let edits=0;
    const fits=words.every((word,k)=>{
      const target=parts[i+k];
      if (target===word || (word.length>=2 && target.startsWith(word))) return true;
      return ++edits===1 && near(word,target);
    });
    if (fits) best=Math.max(best,parts.length===words.length ? (edits ? 2 : 3) : 1);
  }
  return best;
}

function invalidChoice() {
  throw new SecureQueryError('INVALID_VALUE_SELECTION','The value choices changed. Generate SQL again to refresh them.',400);
}

// Rebuild choices from authorized rows on every request. The client supplies
// only fingerprints, never replacement text, column names or SQL.
function resolveLabels({question,segments,candidates,incompleteScore,selections=[],scope}) {
  if (!Array.isArray(selections) || selections.length>4) invalidChoice();
  const matches=[];
  let index=0;
  const exact=/\b(exact|exactly|literal|literally|verbatim)\b/i.test(question);
  for (const segment of segments) {
    if (matches.length===4) break;
    const {text,words}=segment;
    const ranked=candidates.map(item=>({...item,score:rank(segment,item.value)}))
      .filter(item=>item.score && (words.length>1 || item.explicit && (text.length>=3 || item.score===4)))
      .sort((a,b)=>b.score-a.score || a.value.localeCompare(b.value));
    if (!ranked.length) continue;
    // Do not narrow a literal that already exists, even when longer titles contain it.
    const options=ranked[0].score===4 ? ranked.filter(r=>r.score===4) : ranked;
    const incomplete=incompleteScore>=options[0].priority;
    const literal=exact || segment.quoted;
    let chosen=options[0], mode='matched';
    if (options.length>1 || incomplete || chosen.score===1 || (literal && chosen.score!==4)) {
      const choices=options.slice(0,8).map(({table,column,value})=>({table,column,value}));
      choices.push({keep:true,value:text});
      for (const choice of choices) {
        choice.id=createHash('sha256').update(JSON.stringify([scope,question,index,text,choice])).digest('hex');
      }
      if (index===selections.length) return {
        status:'NEEDS_SELECTION', kind:'value', name:text, choices,
        message:incomplete ? 'Only part of the permitted list was available. Choose a value or refine your question.' :
          literal ? 'You requested an exact value. Keep it or choose a replacement?' : 'Which value did you mean?'
      };
      const selectedId=selections[index++];
      chosen=choices.find(c=>c.id===selectedId);
      if (!chosen) invalidChoice();
      if (chosen.keep) {
        const {table,column}=options[0];
        const sameField=options.every(item=>item.table===table && item.column===column);
        matches.push({source:text,value:text,mode:'literal',...(sameField ? {table,column} : {})});
        continue;
      }
      mode='selected';
    } else if (chosen.score!==4) mode='expanded';
    matches.push({table:chosen.table,column:chosen.column,value:chosen.value,source:text,mode});
  }
  if (index!==selections.length) invalidChoice();
  return {matches};
}

module.exports={phrases,resolveLabels,invalidChoice};
