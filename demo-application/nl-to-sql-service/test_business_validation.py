import sqlite3
import unittest
from datetime import datetime
from unittest.mock import patch

import main
import read_catalog
from engine_settings import EngineSettings, effective
from generation_context import build_context
from semantic_validation import check_sql


class BusinessTests(unittest.TestCase):
    def setUp(self):
        db = self.db = sqlite3.connect(":memory:")
        self.addCleanup(db.close)
        db.executescript("""
            CREATE TABLE employees (hire_date DATE, termination_date DATE, employment_status TEXT, salary INT);
            INSERT INTO employees VALUES ('2024-02-01',NULL,'ACTIVE',100),('2024-02-29',NULL,'ACTIVE',200),
                                         ('2024-03-19',NULL,'RESIGNED',400);
        """)
        self.catalog,_ = read_catalog.load(db,"sqlite",None,[],False,enhanced=True)
        self.now = datetime.fromisoformat("2024-03-15T00:01:00+05:30")
        self.question = "How many employees joined last month?"
        self.correct = "SELECT COUNT(*) FROM employees WHERE hire_date >= '2024-02-01' AND hire_date < '2024-03-01'"
        self.wrong = "SELECT COUNT(*) FROM employees WHERE hire_date >= '2024-02-15' AND hire_date < '2024-03-16'"
        self.glossary = {"terminology":{"freshers":"Employees who joined within the last 90 days",
            "active staff":"Employees with employment_status ACTIVE","OT":"Overtime"}}

    def report(self,sql,question=None,context=None):
        q = question or self.question
        if context is None:
            context=build_context(self.glossary,self.now,question=q)
        return check_sql(sql,q,[],self.catalog,"mysql",context)

    def test_calendar(self):
        self.assertEqual(self.report(self.correct)["status"],"Passed")
        for sql in [self.wrong,self.correct.replace("hire_date","termination_date"),
                    self.correct.replace("< ","<= "),self.correct+" OR salary=1",
                    "SELECT COUNT(*) FROM employees WHERE hire_date >= CURDATE() - INTERVAL 30 DAY"]:
            self.assertNotEqual(self.report(sql)["status"],"Passed")
        self.assertEqual(self.report("SELECT COUNT(*) FROM employees WHERE hire_date BETWEEN '2024-02-01' AND '2024-02-29'")["status"],"Passed")
        ctx=build_context({},datetime.fromisoformat("2025-01-01T00:00:00+00:00"),question=self.question)
        sql=self.correct.replace("2024-02-01","2024-12-01").replace("2024-03-01","2025-01-01")
        self.assertEqual(self.report(sql,context=ctx)["status"],"Passed")

    def test_rolling(self):
        q="Count freshers"
        sql="SELECT COUNT(*) FROM employees WHERE hire_date BETWEEN DATE_SUB(CURDATE(), INTERVAL 89 DAY) AND CURDATE()"
        self.assertEqual(self.report(sql,q)["status"],"Passed")
        self.assertEqual(self.report(sql.replace("89","90"),q)["status"],"Mismatch")
        self.assertEqual(self.report(self.correct,q)["status"],"Mismatch")
        self.assertEqual(self.report(self.correct,q,{})["checked"],["Count output"])

    def test_definitions_and_intent(self):
        sql="SELECT COUNT(*) FROM employees WHERE employment_status='ACTIVE'"
        self.assertEqual(self.report(sql,"Count active staff")["status"],"Passed")
        self.assertEqual(self.report(sql.replace("ACTIVE","RESIGNED"),"Count active staff")["status"],"Mismatch")
        self.assertEqual(self.report(sql,"Count active staff",{})["checked"],["Count output"])
        self.assertEqual(self.report("SELECT SUM(salary) FROM employees","Average salary")["status"],"Mismatch")
        self.assertEqual(self.report("SELECT AVG(salary) FROM employees","Average salary")["status"],"Passed")
        self.assertEqual(self.report(sql,"Count OT entries")["status"],"Partial")

    def test_custom_calendar_and_disabled_date(self):
        ctx=build_context({"calendar":{"last_month":"Last 30 days"}},self.now,question=self.question)
        self.assertEqual(self.report(self.wrong,context=ctx)["status"],"Passed")
        self.assertEqual(self.report(self.correct,context=ctx)["status"],"Mismatch")
        ctx=build_context(self.glossary,self.now,question="Count freshers",include_date=False)
        self.assertEqual(self.report(self.correct,"Count freshers",ctx)["status"],"Partial")

    def test_phone_mapping_and_missing_context(self):
        self.db.execute("CREATE TABLE employee_contacts (contact_type TEXT, contact_value TEXT)")
        self.catalog,_=read_catalog.load(self.db,"sqlite",None,[],False,enhanced=True)
        q="Show the phone number"
        ctx=build_context({"glossary":{"phone number":"Personal mobile"}},self.now,question=q)
        sql="SELECT contact_value FROM employee_contacts WHERE contact_type='WORK_PHONE'"
        self.assertEqual(self.report(sql,q,ctx)["status"],"Mismatch")
        self.assertFalse(self.report(sql,q,{})["errors"])
        join="SELECT contact_value FROM employee_contacts c JOIN employees e ON c.contact_type='PERSONAL_MOBILE'"
        self.assertFalse(self.report(join,q,ctx)["errors"])

    def test_repair(self):
        ctx=build_context({},self.now,question=self.question)
        for enabled in [True,False]:
            with patch("reviewer.request", return_value=('{"verdict":"pass"}', {})), patch("main.build_context",return_value=ctx), patch("llm.call_llm",side_effect=[
                (self.wrong,{}),(self.correct,{})]) as model:
                sql,stats=main.translate(self.question,self.catalog.render(self.catalog.tables,False),
                    db_conn=self.db,catalog=self.catalog,settings=effective(EngineSettings(enhancedAccuracy=enabled)))
            self.assertEqual(self.db.execute(sql).fetchone()[0],2 if enabled else 1)
            self.assertEqual(sql,self.correct if enabled else self.wrong)
            self.assertEqual(model.call_count,2 if enabled else 1)
            if enabled:
                self.assertIn("hire_date >= '2024-02-01'",model.call_args_list[1].args[0])
                self.assertEqual(stats["semantic_validation"]["status"],"Passed")
