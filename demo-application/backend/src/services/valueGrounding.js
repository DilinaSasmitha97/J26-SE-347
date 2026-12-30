const { schemaAllowlists, databaseName } = require('./secureQueryService');
const { VERIFIED } = require('./tenantIsolationService');
const { bindSearch } = require('./directorySearch');

const { phrases, resolveLabels } = require('./labelResolution');

// For one edit, at least one half of the longest word is unchanged.
// Include the swapped prefix for a transposition across the split.
function searchTerms(segments,explicit) {
  const terms=new Set();
  for (const {words} of segments) {
    if (words.length===1 && !explicit) continue;
    const term=words.reduce((a,b)=>a.length>=b.length ? a : b);
    if (term.length<4) terms.add(term);
    else {
      const mid=Math.floor(term.length/2);
      terms.add(term.slice(0,mid));
      terms.add(term.slice(mid));
      terms.add(term.slice(0,mid-1)+term[mid]);
    }
  }
  return [...terms];
}

const ignored = new Set(('give show list all the who what are have find many how count from with for employees ' +
  'employee names me this our their and last month year today get details please number phone email').split(' '));

async function groundValues({question, policy, user, verify, execute, enhanced=false, selections,
  schema = schemaAllowlists[databaseName()] || {}}) {
  const words = [...new Set((question.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [])
    .filter(w => w.length >= 2 && w.length <= 40 && !ignored.has(w)))].slice(0,12);
  if (!words.length) return {status:'No terms', matches:[]};
  const denied = new Set((policy.deniedColumns || []).map(c=>c.toLowerCase()));
  const fields = [];
  const segments = enhanced ? phrases(question) : [];
  const candidates = [];
  let incompleteScore = -1;
  // Only confirm supplied contact keys. Never expand a name into contact data.
  const email = question.match(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i)?.[0];
  const phone = question.match(/(?:^|\s)(\+?\d[\d ()-]{5,}\d)(?=\s|[?.!,]|$)/)?.[1];
  const names = question.match(/\p{L}[\p{L}'’-]*/gu) || [];

  for (const table of policy.allowedTables) {
    if (!/^[a-z_]\w*$/i.test(table) || !Array.isArray(schema[table])) continue;
    for (const col of schema[table]) {
      if (denied.has((table+'.'+col).toLowerCase())) continue;
      if (table==='employees' && col==='work_email' && email)
        fields.push({table,col,score:5,key:email});
      if (table==='employee_contacts' && col==='contact_value' && phone &&
          schema[table].includes('contact_type') && !denied.has('employee_contacts.contact_type'))
        fields.push({table,col,score:5,key:phone,work:true});
      if (table==='employees' && /^(first_name|last_name|full_name)$/.test(col) &&
          /\b(employee|staff|named|name|mr|ms|mrs|dr|who)\b/i.test(question) && !email && !phone) {
        const keys = names.filter(n=>n.length>=3 && !ignored.has(n.toLowerCase()) &&
          !/^(named|name|staff|mrs|work|called|whose|starts|ends|contains)$/i.test(n));
        if (keys.length) fields.push({table,col,score:col==='full_name'?2:0,keys});
      }
      if (!/^(?:(?:position|job|product|role)_title|(?:department|team|category|location|project|product|division|branch)_name)$/i.test(col)) continue;
      const topic = col.split('_')[0];
      const score = words.some(w => w === topic || w === topic+'s') ? 2 : col.endsWith('_title') ? 1 : 0;
      if (score || words.length <= 4) {
        const explicit=score===2 || (col.endsWith('_title') && /\b(?:jobs?|positions?|titles?)\b/i.test(question));
        fields.push({table,col,score:enhanced && explicit ? 3 : score,explicit});
      }
    }
  }
  const matches = [];
  let searched = 0;
  let attempted = false;
  const selected=fields.sort((a,b)=>b.score-a.score).slice(0,3);
  for (const {table,col,key,keys,work,explicit,score} of selected) {
    const label=enhanced && !key && !keys;
    const limit=label ? 201 : 30; // Treat a full page as potentially incomplete.
    const tokens = label ? searchTerms(segments,explicit) : key ? [key] : keys ? keys.slice(0,4) : words.filter(w=>!col.includes(w) && w.length >= 3).slice(0,4);
    if (!tokens.length) continue;
    attempted = true;
    if (label && fields.some(f=>!selected.includes(f) && f.explicit !== undefined && f.score===score)) incompleteScore=Math.max(incompleteScore,score);
    const clauses = tokens.map((_,i)=>col+(key ? " = " : " LIKE ")+"'lookupValue"+i+"'");
    const sql = 'SELECT DISTINCT '+col+' FROM '+table+' WHERE '+(work ? "contact_type = 'WORK_PHONE' AND " : '')+'('+clauses.join(' OR ')+') LIMIT '+limit;
    try {
      const result = await verify({sql,policy,user,dialect:'mysql',repairTenant:true});
      const {execution,tenantRewrite} = result;
      if (!result.passed || !VERIFIED.has(tenantRewrite?.status) || tenantRewrite.finalVerification !== 'PASS'
          || !result.finalSql || !execution?.parameters?.length) {
        if (label) incompleteScore=Math.max(incompleteScore,score);
        continue;
      }
      const bound = bindSearch(execution,key ? tokens : tokens.map(w=>'%'+w+'%'));
      const {rows,truncated} = await execute(bound.sql,policy,user,{parameters:bound.parameters,maxRows:limit});
      if (label && (truncated || rows.length>=limit)) incompleteScore=Math.max(incompleteScore,score);
      searched++;
      for (const [value] of rows) {
        if (key || keys) {
          if (typeof value === 'string' && value.length <= 100 &&
              (key ? value.toLowerCase() === key.toLowerCase() :
                /^[\p{L} '’-]+$/u.test(value) && (' '+names.join(' ')+' ').toLowerCase().includes(' '+value.toLowerCase()+' ')))
            matches.push({table,column:col,value});
          continue;
        }
        if (typeof value !== 'string' || value.length > 100 || !/^[\p{L}\p{N} &()._-]+$/u.test(value)) continue;
        if (label) {
          candidates.push({table,column:col,value,explicit,priority:score});
          continue;
        }
        const parts = value.toLowerCase().split(/\s+/);
        if (parts.every(p=>words.some(w=>p.startsWith(w))) ||
            (parts.length > 1 && question.toLowerCase().includes(value.toLowerCase()))) {
          matches.push({table,column:col,value});
        }
      }
    } catch {
      // Never retry a failed lookup outside the policy pipeline.
      if (label) incompleteScore=Math.max(incompleteScore,score);
    }
  }
  if (enhanced) {
    const result=resolveLabels({question,segments,candidates,incompleteScore,selections,
      scope:[user.userId,user.tenantId,user.role,policy.policyId]});
    if (result.status) return result;
    matches.unshift(...result.matches);
    if (incompleteScore>=0 && !matches.length) return {status:'Incomplete lookup',matches:[]};
  }
  return {status: matches.length ? 'Matched' : enhanced && !attempted ? 'No terms' : searched ? 'No match' : fields.length ? 'Unavailable' : 'No eligible fields',
    matches:matches.slice(0,4)};
}

module.exports = {groundValues};
