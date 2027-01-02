"""Run the five reviewed SQL samples against inline synthetic data only."""
import json
import sys
from pathlib import Path
from datetime import date, timedelta
from collections import Counter

root = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(root / "nl-to-sql-service"))
import database
import sqlglot
from sqlglot import exp

def fixture(i):
    rows, expected = [], Counter()
    for n in range(62):
        d = date(2022+n//12, n%12+1, 1) if i != 2 else date(2026,11,3)+timedelta(days=n)
        for j in range(1+n%4):
            if i in (0,3,4):
                reason = "RETIREMENT" if j==3 else "VOLUNTARY_RESIGNATION"
                rows.append(f"SELECT {n*5+j} employee_id, DATE '{d}' hire_date, DATE '{d}' termination_date, '{reason}' termination_reason")
            else:
                status = "PRESENT" if j==3 else "ABSENT"
                rows.append(f"SELECT DATE '{d}' attendance_date, {10+j} overtime_minutes, '{status}' attendance_status")
            if d >= date(2027,1,2 if i==2 else 1) or (i==3 and d.year<2025) or (i in (2,3) and j==3):
                continue
            key = str(d) if i==2 else f"{d.year}-Q{1+(d.month-1)//3}" if i==4 else str(d)[:7]
            expected[key] += 10+j if i==1 else 1
    return " UNION ALL ".join(rows), sorted(expected.items())

conn = database.get_mysql_connection()
with conn.cursor() as cur:
    cur.execute("START TRANSACTION READ ONLY")
    results = []
    for line in Path(__file__).with_name("final-history.jsonl").read_text().splitlines()[:5]:
        i, _, sql, _, valid = json.loads(line)
        table = "attendance_records" if i in (1,2) else "employees"
        tree, = sqlglot.parse(sql, read="mysql")
        assert valid and isinstance(tree, exp.Select) and [t.sql() for t in tree.find_all(exp.Table)] == [table]
        data, expected = fixture(i)
        cur.execute(f"WITH {table} AS ({data}) {sql}")
        rows = [(str(k), int(v)) for k,v in cur.fetchall()]
        assert rows == expected, i
        results.append(dict(columns=[dict(name=c[0]) for c in cur.description], rows=rows, rowCount=len(rows), truncated=False, masking=dict(columns=[],maskedCells=0)))
        print(i,len(rows),"exact")
conn.close()
Path(__file__).with_name("synthetic.json").write_text(json.dumps(results))
