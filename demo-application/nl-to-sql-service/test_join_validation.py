import sqlite3
import unittest
from unittest.mock import patch
import main
import read_catalog
from engine_settings import EngineSettings, effective
from semantic_validation import check_sql


class JoinTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(':memory:')
        self.addCleanup(self.db.close)
        self.db.executescript("""
            CREATE TABLE employees(tenant_id INT,id INT,salary INT,PRIMARY KEY(tenant_id,id));
            CREATE TABLE bonuses(tenant_id INT,id INT PRIMARY KEY,employee_id INT,amount INT,
                FOREIGN KEY(tenant_id,employee_id) REFERENCES employees(tenant_id,id));
            CREATE TABLE contacts(tenant_id INT,id INT PRIMARY KEY,employee_id INT,
                FOREIGN KEY(tenant_id,employee_id) REFERENCES employees(tenant_id,id));
            CREATE TABLE profiles(tenant_id INT,employee_id INT,UNIQUE(tenant_id,employee_id),
                FOREIGN KEY(tenant_id,employee_id) REFERENCES employees(tenant_id,id));
            INSERT INTO employees VALUES(1,1,200),(1,2,200);
            INSERT INTO bonuses VALUES(1,11,1,5),(1,12,1,10),(1,13,2,20);
        """)
        self.catalog = read_catalog.load(self.db,'sqlite',None,[],True,enhanced=True)[0]
        self.source = ' FROM employees e JOIN bonuses b ON b.employee_id=e.id AND e.tenant_id=b.tenant_id'

    def report(self, expr, question='Show the total salary', source=None):
        return check_sql('SELECT '+expr+(source or self.source),question,[],self.catalog,'sqlite')

    def test_composite_join(self):
        for suffix in ['', ' OR b.tenant_id=e.tenant_id']:
            r=self.report('e.id',source=self.source.split(' AND')[0]+suffix)
            self.assertNotEqual(r['status'],'Passed')
        self.assertIn('tenant_id',self.report('e.id',source=self.source.split(' AND')[0])['errors'][0])
        self.assertEqual(self.report('e.id,b.amount')['status'],'Passed')
        self.assertEqual(self.report('SUM(b.amount)')['status'],'Passed')
        self.assertEqual(self.report('SUM(e.salary)')['status'],'Mismatch')
        self.assertEqual(self.report('SUM(DISTINCT e.salary)')['status'],'Partial')
        self.assertEqual(self.report('SUM(e.salary)',source=self.source.replace('bonuses','profiles'))['status'],'Passed')

    def test_count_and_fanout(self):
        self.assertEqual(self.report('COUNT(*)','Count employees with bonuses')['status'],'Mismatch')
        self.assertEqual(self.report('COUNT(*)','Count bonuses for employees')['status'],'Passed')
        self.assertEqual(self.report('COUNT(DISTINCT e.id)','Count employees with bonuses')['status'],'Partial')
        self.assertEqual(self.report('COUNT(*)','How many rows?')['status'],'Partial')
        self.assertEqual(self.report('COUNT(DISTINCT b.id)','Count employees with bonuses')['status'],'Mismatch')
        scoped = self.source+' WHERE e.tenant_id=1'
        self.assertEqual(self.report('COUNT(DISTINCT e.id)','Count employees with bonuses',scoped)['status'],'Passed')
        reverse = ' FROM bonuses b JOIN employees e ON b.employee_id=e.id AND b.tenant_id=e.tenant_id'
        self.assertEqual(self.report('SUM(e.salary)',source=reverse)['status'],'Mismatch')
        both = reverse+' LEFT JOIN contacts c ON c.tenant_id=e.tenant_id AND c.employee_id=e.id'
        self.assertEqual(self.report('SUM(b.amount)',source=both)['status'],'Mismatch')

    def test_metadata_complete_and_scoped(self):
        base=read_catalog.load(self.db,'sqlite',None,[],True)[0]
        self.assertNotIn('unique',base.tables['employees'])
        self.assertEqual(base.compact,self.catalog.compact)
        reduced=read_catalog.load(self.db,'sqlite',None,['employees.tenant_id'],True,enhanced=True)[0]
        self.assertNotIn('unique',reduced.tables['employees'])
        self.assertFalse(reduced.tables['bonuses']['keys'])
        self.db.execute('CREATE UNIQUE INDEX partial_key ON bonuses(employee_id) WHERE amount=20')
        changed=read_catalog.load(self.db,'sqlite',None,[],True,enhanced=True)[0]
        self.assertNotIn(frozenset(['employee_id']),changed.tables['bonuses']['unique'])

    def test_repair_and_off(self):
        wrong='SELECT COUNT(*)'+self.source+' WHERE e.tenant_id=1'
        fixed='SELECT COUNT(DISTINCT e.id)'+self.source+' WHERE e.tenant_id=1'
        for enabled in (False,True):
            with patch("reviewer.request", return_value=('{"verdict":"pass"}', {})), patch("llm.call_llm",side_effect=[(wrong,{}),(fixed,{})]) as model:
                sql,stats=main.translate('Count employees with bonuses',self.catalog.render(self.catalog.tables,False),
                    db_conn=self.db,catalog=self.catalog,settings=effective(EngineSettings(enhancedAccuracy=enabled)))
            self.assertEqual(self.db.execute(sql).fetchone()[0],2 if enabled else 3)
            self.assertEqual(model.call_count,2 if enabled else 1)
            if enabled:
                self.assertIn('repeat rows', model.call_args_list[1].args[0])
                self.assertEqual(stats['semantic_validation']['status'],'Passed')
