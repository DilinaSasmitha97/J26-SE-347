import sqlite3
import unittest
from unittest.mock import patch

import main
import read_catalog
from engine_settings import EngineSettings, effective
from semantic_validation import check_sql


class MeaningTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.executescript("""
            CREATE TABLE jobs (id INTEGER PRIMARY KEY, position_title TEXT, tenant_id INT);
            CREATE TABLE staff (id INTEGER PRIMARY KEY, job INT REFERENCES jobs(id), work_email TEXT, first_name TEXT);
            INSERT INTO jobs VALUES (1,'Lead Data Engineer',101);
        """)
        self.catalog, _ = read_catalog.load(self.db, "sqlite", ["jobs","staff"], [], False, enhanced=True)
        self.question = "Count Lead Data Eng employees"
        self.label = ["Lead Data Eng","jobs","position_title","Lead Data Engineer"]
        self.fixed = "SELECT COUNT(*) FROM jobs j WHERE j.position_title='Lead Data Engineer'"
        self.wrong = self.fixed.replace("Engineer","Eng")

    def report(self, sql):
        return check_sql(sql,self.question,[self.label],self.catalog,"mysql")

    def test_confirmed_employee_phone_mapping(self):
        self.db.executescript("""
            CREATE TABLE candidates (phone_number TEXT);
            CREATE TABLE employee_contacts (employee_id INT, contact_value TEXT, contact_type TEXT);
        """)
        catalog, _ = read_catalog.load(self.db, "sqlite", ["candidates", "employee_contacts"], [], False, enhanced=True)
        context = {"resolved_entity": {"table": "employees", "id": 18, "key": "employee_id"}}
        base = "SELECT c.contact_value FROM employee_contacts c WHERE c.employee_id=18"
        for condition, valid in [("", False), (" AND c.contact_type='PERSONAL_EMAIL'", False),
                                 (" AND c.contact_type IN ('WORK_PHONE','PERSONAL_MOBILE')", True),
                                 (" AND c.contact_type='HOME_PHONE'", True),
                                 (" AND (c.contact_type='WORK_PHONE' OR c.employee_id=18)", False)]:
            report = check_sql(base + condition, "give Alex's phone number", [], catalog, "sqlite", context)
            self.assertEqual(not report["errors"], valid, report)

    def test_required_predicate(self):
        self.assertEqual(self.report(self.fixed)["status"],"Passed")
        join = "SELECT COUNT(s.id) FROM staff s JOIN jobs j ON j.id=s.job "
        for predicate in ["WHERE 'Lead Data Engineer'=j.position_title",
                          "WHERE position_title IN ('Lead Data Engineer') AND j.tenant_id=101",
                          "AND j.position_title='Lead Data Engineer'"]:
            self.assertEqual(self.report(join+predicate)["status"],"Passed")
        for sql in [self.wrong, self.fixed+" OR j.id=1",self.fixed+" AND j.position_title='other'",
                    join+"WHERE s.work_email='Lead Data Engineer'",
                    "SELECT COUNT(*) FROM jobs WHERE 'Lead Data Engineer'='Lead Data Engineer'",
                    self.fixed.replace("j.position_title=","NOT j.position_title="),
                    self.fixed.replace("='Lead Data Engineer'"," IN ('Lead Data Engineer','other')")]:
            self.assertEqual(self.report(sql)["status"],"Mismatch",sql)

    def test_scope_and_outputs(self):
        for question,sql,status in [
            ("How many jobs?", "SELECT position_title FROM jobs","Mismatch"),
            ("Count jobs", "SELECT position_title, COUNT(*) FROM jobs GROUP BY position_title","Mismatch"),
            ("Count jobs by position title","SELECT position_title, COUNT(*) FROM jobs GROUP BY position_title","Passed"),
            ("Show first names and work emails","SELECT first_name FROM staff","Mismatch"),
            ("List first names and work emails","SELECT first_name, work_email AS email FROM staff","Passed"),
            ("List employees","SELECT COUNT(*) FROM staff","Mismatch"),
            ("Show only work emails","SELECT work_email,id FROM staff","Mismatch"),
            ("Count jobs by position title","SELECT COUNT(*) FROM jobs","Mismatch"),
            ("What is helpful?", "SELECT 1","Not checked"),
            ("Count jobs", "SELECT COUNT(*) FROM (SELECT * FROM jobs) j","Not checked")]:
            self.assertEqual(check_sql(sql,question,[],self.catalog,"sqlite")["status"],status,question)
        self.assertEqual(self.report(self.fixed.replace("j.position_title","LOWER(j.position_title)"))["status"],"Partial")

    def run_model(self, outputs, mode="expanded", **opts):
        settings=effective(EngineSettings(**{"enhancedAccuracy":True,**opts}))
        match=dict(zip(("source","table","column","value"),self.label),mode=mode)
        if mode=="literal":
            match["value"]=match["source"]
        with patch("reviewer.request", return_value=('{"verdict":"pass"}', {})), patch("llm.call_llm",side_effect=[(sql,{}) for sql in outputs]) as model:
            sql,meta=main.translate(self.question,self.catalog.render(self.catalog.tables,False),
                db_conn=self.db,catalog=self.catalog,settings=settings,value_matches=[match])
        return sql,meta,[c.args[0] for c in model.call_args_list]

    def test_repair_executable_mismatch(self):
        self.assertEqual(self.db.execute(self.wrong).fetchone(),(0,))
        sql,meta,prompts=self.run_model([self.wrong,self.fixed])
        self.assertEqual(self.db.execute(sql).fetchone(),(1,))
        self.assertIn("SQL meaning mismatch",prompts[1])
        self.assertIn("Lead Data Engineer",prompts[1])
        self.assertEqual(meta["semantic_validation"]["status"],"Passed")
        self.assertEqual(meta["refinement_attempts"],1)

    def test_exhausted_is_separate_from_compiler(self):
        _,meta,prompts=self.run_model([self.wrong]*3)
        self.assertEqual(len(prompts),3)
        self.assertEqual(meta["validation_status"],"Passed")
        self.assertEqual(meta["semantic_validation"]["status"],"Mismatch")
        self.assertFalse(meta["healed"])

    def test_controls_and_original(self):
        for opts in [{"validation":False},{"refinement":False}]:
            _,meta,prompts=self.run_model([self.wrong],**opts)
            self.assertEqual(len(prompts),1)
            self.assertEqual(meta["semantic_validation"]["status"],"Mismatch")
        _,meta,_=self.run_model([self.wrong],enhancedAccuracy=False)
        self.assertNotIn("semantic_validation",meta)
        _,meta,_=self.run_model([self.wrong],mode="literal")
        self.assertEqual(meta["semantic_validation"]["status"],"Passed")
        _,meta,_=self.run_model([self.wrong],grounding=False)
        self.assertEqual(meta["semantic_validation"]["checked"],["Count output"])
