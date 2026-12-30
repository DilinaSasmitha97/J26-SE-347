"""Phase 6 demo run. Execute from demo root. --live incurs charges for generation and reviews."""
import concurrent.futures
import json
import threading
import time
import sys
from pathlib import Path
import requests
from compare_tools import base, cases, settings, execute

# Simulated user choices, fixed before running. Never send reference SQL to the model.
titles = {25:'Lead QA Engineer', 28:'Principal Cloud Engineer', 29:'Lead Data Engineer'}
output = Path('docs/phase6-results.jsonl')
lock = threading.Lock()


def trial(number, enabled, reference):
    question = cases[number-1][0]
    options = dict(settings, enhancedAccuracy=enabled)
    rec = dict(id=number, enhanced=enabled, correct=False, choices=0)
    start = time.perf_counter()
    try:
        body = dict(base, question=question, engineSettings=options)
        while True:
            response = requests.post('http://127.0.0.1:5000/api/generate-sql', json=body, timeout=255)
            data = response.json()
            if data.get('status') != 'NEEDS_SELECTION':
                break
            rec['choices'] += 1
            choice = [c for c in data['choices'] if c.get('value') == titles.get(number)
                      and c.get('table') == 'job_positions' and c.get('column') == 'position_title']
            if len(choice) != 1 or rec['choices'] > 1:
                return dict(rec, outcome='selection')
            body['valueSelections'] = [choice[0]['id']]
        rec['seconds'] = round(time.perf_counter()-start, 3)
        if not data.get('sql'):
            return dict(rec, outcome=data.get('code') or 'no_draft')
        meta = data['generation']['metadata']
        review = meta.get('review', {})
        rec.update(sql=data['sql'], tokens=meta.get('total_tokens'), tools=meta.get('tool_calls'),
                   retries=meta.get('refinement_attempts'), compiler=meta.get('validation_status'),
                   meaning=meta.get('semantic_validation', {}).get('status'),
                   review=review.get('status'), reviews=review.get('reviews',0),
                   corrections=review.get('corrections',0), review_tokens=review.get('tokens',0),
                   review_ms=review.get('elapsed_ms',0))
        if meta['settings'] != options or (not enabled and review):
            return dict(rec, outcome='configuration_error')
        if enabled and rec['review'] != 'Passed':
            return dict(rec, outcome=rec['review'] or 'missing_review')
        rec['correct'] = execute(data['sql'], question) == reference
        rec['outcome'] = 'match' if rec['correct'] else 'wrong_result'
    except ValueError as err:
        rec['outcome'] = str(err.args[0])[:60] if err.args else 'execution_error'
    except Exception as err:
        rec['outcome'] = type(err).__name__
    return rec


def main():
    health = requests.get('http://127.0.0.1:8000/api/v1/health', timeout=10).json()
    assert health['active_model'] == 'deepseek/deepseek-v4.1-flash-1214' and health['llm_provider']=='openrouter'
    refs = [execute(sql, q) for q, sql in cases]
    print('References verified:',len(refs),flush=True)
    if '--live' not in sys.argv:
        return
    done = {(r['id'],r['enhanced']) for r in map(json.loads,output.read_text().splitlines())} if output.exists() else set()

    def pair(n):
        for enabled in [n%2==0, n%2!=0]:
            if (n,enabled) in done:
                continue
            rec = trial(n, enabled, refs[n-1])
            with lock, output.open('a', encoding='utf-8') as f:
                print(json.dumps(rec),file=f)
                print(n,enabled,rec['outcome'],rec.get('seconds'),flush=True)
            if rec['outcome'] in ('configuration_error','missing_review') or (n==1 and not rec.get('tokens')):
                raise RuntimeError('Inspect benchmark setup before continuing')

    pair(1)
    with concurrent.futures.ThreadPoolExecutor(4) as pool:
        list(pool.map(pair,range(2,len(cases)+1)))


if __name__ == '__main__':
    main()
