"""Regenerate Phase 6 summary from saved data without any network access."""
import json
import statistics as stats
from pathlib import Path
from compare_tools import cases

folder = Path(__file__).parent
rows = list(map(json.loads, (folder/'phase6-results.jsonl').read_text().splitlines()))
index = {(r['id'],r['enhanced']):r for r in rows}
ids = range(1,31)
assert len(index)==len(rows)==60 and set(index)=={(n,e) for n in ids for e in (True,False)}
print("""# Phase 6 | HRMS demo | 2026-12-30

DeepSeek V4.1 Flash 1214 on OpenRouter, local MySQL, admin policy 101. Configuration B with only Enhanced Accuracy varied. Grounding and tools on, pruning off, no custom glossary. One paired run per question, alternating order with up to four concurrent pairs. These are the same 30 development questions as the tools comparison, not a held-out test or the controlled Qwen research benchmark.

Exact match compares sorted result rows via the secure gateway, ignoring aliases and retaining duplicate rows and column order. Blocked, unanswered and unavailable cases stay in the denominator. Assisted includes simulated confirmation of a matching full title for #25, #28 or #29 only if offered. Automatic excludes any result requiring a choice. Timings cover draft requests including lookups and reviews but exclude human thinking and execution. P95 uses nearest rank.

| Metric | OFF | ON |
|---|---:|---:|""")
def metric(name, fn):
    values=[str(fn([index[n,e] for n in ids])) for e in (False,True)]
    print('|', name,'|',' | '.join(values),'|')
def score(rows):
    return f"{sum(r['correct'] for r in rows)}/{len(rows)}"
metric('Exact match including assisted',score)
metric('Automatic matches',lambda rs: sum(r['correct'] and not r['choices'] for r in rs))
metric('Questions requiring selection',lambda rs:sum(bool(r['choices']) for r in rs))
for label,group in [('Scalar', [*range(1,7),*range(17,25)]),('Grouped',range(7,17)),('Job title joins',range(25,31))]:
    metric(label,lambda rs:score([r for r in rs if r['id'] in group]))
for key in ['seconds','tokens','tools','retries','reviews','corrections','review_tokens']:
    metric('Total '+key.replace('_',' '),lambda rs: f"{sum(r.get(key) or 0 for r in rs):,}")
for name,fn in [('Mean',stats.mean),('Median',stats.median),('P95',lambda t: sorted(t)[28])]:
    metric(name+' draft seconds',lambda rs:f"{fn([r['seconds'] for r in rs]):.3f}")
for wins in (True,False):
    print('\nOnly', 'ON' if wins else 'OFF', 'matched', [n for n in ids if index[n,wins]['correct'] and not index[n,not wins]['correct']])
print('\n| ID | Question | OFF | ON | ON choices | ON corrections |\n|---|---|---|---|---:|---:|')
for n in ids:
    a,b=index[n,False],index[n,True]
    print('|', n,'|',cases[n-1][0],'|',a['outcome'],'|',b['outcome'],'|',b['choices'],'|',b.get('corrections','-'),'|')
