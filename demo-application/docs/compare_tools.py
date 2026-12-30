"""Run from demo root with the local gateway and HRMS fixture. --live incurs model charges."""
import json, sys, time, requests, concurrent.futures, pathlib
P=pathlib.Path
base={k:json.loads(P(f'docs/hrms-policy-variants/03-admin.{k}.json').read_text(encoding='utf-8-sig')) for k in ['user','policy','rules']}
settings=json.loads(P('engine-defaults.json').read_text())
cases=[]
def add(q,t='employees',where='',group=''):
    sql='SELECT '+(group+', ' if group else '')+'COUNT(*) FROM '+t+' WHERE tenant_id=101'
    if where: sql+=' AND '+where
    if group: sql+=' GROUP BY '+group
    cases.append((q,sql))
for q,w in [('How many employees are there across all statuses?',''),('Count employees with ACTIVE status',"employment_status='ACTIVE'"),('Count employees on probation by employment status',"employment_status='PROBATION'"),('How many employees were hired in 2023 regardless of status?', 'YEAR(hire_date)=2023'),('Count employees hired during Q2 of calendar year 2024',"hire_date BETWEEN '2024-04-01' AND '2024-06-30'"),('How many employees have no assigned manager?', 'manager_employee_id IS NULL')]: add(q,where=w)
for table,cols in [('employees',['gender','employment_status','employment_type_code','marital_status']),('candidates',['gender','candidate_source']),('projects',['project_status','project_type']),('departments',['department_type']),('job_positions',['job_level_code'])]:
    for col in cols: add(f'List each {col.replace("_"," ")} and its count of {table.replace("_"," ")} including all statuses',table,group=col)
for q,t,w in [('Count candidates with zero years of experience','candidates','years_experience=0'),('How many candidates came from referrals?','candidates',"candidate_source='REFERRAL'"),('Count candidates with at least five years of experience','candidates','years_experience>=5'),('How many active billable projects are there?','projects',"project_status='ACTIVE' AND is_billable=1"),('Count completed internal projects','projects',"project_status='COMPLETED' AND project_type='INTERNAL'"),('Count departments without a parent department','departments','parent_department_id IS NULL'),('Count active job positions','job_positions','is_active=1'),('How many job positions are at level L3?','job_positions',"job_level_code='L3'")]:add(q,t,w)
for label,title in [('Lead QA Eng','Lead QA Engineer'),('Senior Data Engineer','Senior Data Engineer'),('Cloud Engineer','Cloud Engineer'),('Principal Cloud Eng','Principal Cloud Engineer'),('Lead Data Eng','Lead Data Engineer'),('Senior Cloud Engineer','Senior Cloud Engineer')]:
    cases.append((f'Count employees with the exact job title {label} across all employment statuses',f"SELECT COUNT(*) FROM employees e INNER JOIN job_positions j ON e.position_id=j.position_id AND e.tenant_id=j.tenant_id WHERE e.tenant_id=101 AND j.tenant_id=101 AND j.position_title='{title}'"))
assert len(cases)==30
def post(route,**kwargs):
    return requests.post('http://127.0.0.1:5000/api/'+route,json={**base,**kwargs},timeout=155).json()
def execute(sql,q):
    x=post('secure-query',sql=sql,question=q,execute=True,engineSettings=settings)
    if x.get('status')!='COMPLETED': raise ValueError(x.get('code') or x.get('status'),x.get('executionError',{}).get('code'))
    return sorted(tuple(map(str,row)) for row in x['result']['rows'])
if __name__ == '__main__':
    refs=[execute(sql,q) for q,sql in cases]
    print('references',len(refs),flush=True)
    if '--live' not in sys.argv: sys.exit()
    out=P('tools-comparison.jsonl')
    done={(r['id'],r['tools']) for r in map(json.loads,out.read_text().splitlines())} if out.exists() else set()
    def run(i):
        q,sql=cases[i]
        for flag in [bool(i%2),not bool(i%2)]:
            if (i+1,flag) in done: continue
            r=dict(id=i+1,question=q,tools=flag,correct=False)
            start=time.perf_counter()
            try:
                x=post('generate-sql',question=q,engineSettings={**settings,'tools':flag})
                r['seconds']=round(time.perf_counter()-start,3)
                if not x.get('sql'): raise ValueError(x.get('code',x.get('status')))
                m=x['generation']['metadata']
                r.update(sql=x['sql'],tokens=m.get('total_tokens'),calls=m.get('tool_calls',0),ground=m['stages']['grounding'],retries=m.get('refinement_attempts'),tables=m.get('tables_sent'))
                assert m['settings']['tools']==flag and m['settings']['grounding']
                r['correct']=execute(x['sql'],q)==refs[i]
            except Exception as e: r['error']=str(e)[:120]
            with out.open('a') as f: print(json.dumps(r),file=f)
            print(i+1,flag,r.get('seconds'),r.get('error'),r['correct'],flush=True)
            if 'error' in r and i==0: break
    run(0)
    if any('error' in r for r in map(json.loads,out.read_text().splitlines()) if r['id']==1): sys.exit(1)
    with concurrent.futures.ThreadPoolExecutor(4) as pool: list(pool.map(run,range(1,30)))
