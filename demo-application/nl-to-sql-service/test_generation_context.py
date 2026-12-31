import unittest
from datetime import datetime
from unittest.mock import patch

import main
from generation_context import build_context, format_context


class GenerationContextTests(unittest.TestCase):
    def test_matching_and_offset(self):
        now = datetime.fromisoformat("2027-01-01T00:01:00+05:30")
        custom = {"glossary": {"A": "Branch */ North"}, "currency": "LKR"}
        context = build_context(custom, now, question="What is the currency for A today?")
        self.assertEqual(context["current_date"], "2027-01-01")
        self.assertEqual(context["utc_offset"], "+05:30")
        self.assertEqual(context["business_context"], custom)
        self.assertEqual(format_context(context).count("*/"), 1)
        self.assertNotIn("business_context", build_context())

    def test_retry_reuses_context(self):
        schema = "CREATE TABLE employees (id INT, hire_date DATE);"
        with patch.object(main.llm, "call_llm", side_effect=[
                ("SELECT bad FROM employees", {}), ("SELECT id FROM employees", {})]) as model, \
             patch.object(main.refinement_loop, "dry_run_validate", side_effect=[
                (False, "no such column: bad", "COLUMN_ERROR"), (True, "", "")]):
            _, stats = main.translate("List new hires by region today", schema, business_context={"region": "South"}, use_pruning=False,
                                      use_exemplars=False, use_relationship_mapping=False,
                                      use_entity_resolution=False)
        self.assertEqual(model.call_count, 2)
        self.assertEqual(stats["generation_context"]["business_context"], {"region": "South"})
        for call in model.call_args_list:
            self.assertIn(format_context(stats["generation_context"]), call.args[0])

    def test_write_includes_context(self):
        with patch.object(main.llm, "call_llm", return_value=("SET hire_date = NULL WHERE id = 5", {})) as model:
            _, stats = main.translate_write("Update currency", "CREATE TABLE employees (id INT);",
                                            "UPDATE", business_context={"currency": "EUR"}, use_pruning=False, use_entity_resolution=False)
        self.assertIn("EUR", model.call_args.args[0])

    def test_relevance(self):
        data = {"terminology": {"freshers": "Employees hired in the last 90 days",
                                "phone number": "Personal mobile", "OT": "Overtime"},
                "currency": "LKR", "calendar": {"last_month": "Previous complete month"}}
        phone = build_context(data, question="Show me Kasun Fernendo's phone number")
        self.assertEqual(phone["business_context"], {"terminology": {"phone number": "Personal mobile"}})
        self.assertNotIn("business_context", build_context(data, question="Total employees"))
        self.assertIn("Current date:", format_context(build_context(question="Show Kasun's phone number")))
        self.assertIn("current_date", build_context(data, question="Is Kasun a fresher?"))
        self.assertIn("current_date", build_context(question="Show last month's revenue"))
        overtime = build_context(data, question="Kasun's OT last month")
        self.assertEqual(overtime["business_context"]["terminology"], {"OT": "Overtime"})
        self.assertIn("last_month", overtime["business_context"]["calendar"])

    def test_date_depends_only_on_toggle(self):
        now = datetime.fromisoformat("2026-12-30T23:59:00+05:30")
        for question in ("Forecast our monthly payroll costs for the next three months",
                         "Next 3 months", "Total employees", "Today"):
            self.assertEqual(build_context(now=now, question=question),
                             {"current_date":"2026-12-30", "utc_offset":"+05:30"})
            self.assertEqual(build_context(now=now, question=question, include_date=False), {})

    def test_identity_validation(self):
        from resolved_entity import matches_entity
        person = {"table": "employees", "key": "employee_id", "id": 12}
        prefix = "SELECT e.work_email FROM employees e WHERE "
        self.assertTrue(matches_entity(prefix + "(e.employee_id=12) AND e.tenant_id=101", person))
        for condition in ["e.employee_id=11", "e.employee_id=12 OR 1=1", "e.tenant_id=12",
                          "other.employee_id=12", "1=1 /* employee_id=12 */",
                          "e.employee_id=12 UNION SELECT work_email FROM employees"]:
            self.assertFalse(matches_entity(prefix + condition, person), condition)

    def test_selected_record_retry_without_business_context(self):
        person = {"table": "employees", "key": "employee_id", "id": 12}
        schema = "CREATE TABLE employees (employee_id INT, work_email TEXT);"
        wrong = "SELECT work_email FROM employees WHERE employee_id = 11"
        right = "SELECT work_email FROM employees WHERE employee_id = 12"
        with patch.object(main.llm, "call_llm", side_effect=[(wrong, {}), (right, {})]) as model, \
             patch.object(main.refinement_loop, "dry_run_validate", return_value=(True, "", "")) as dry:
            sql, stats = main.translate("Email of Kasun", schema, resolved_entity=person,
                injected_rules="Only authorized rows", use_pruning=False, use_exemplars=False,
                use_relationship_mapping=False, dialect="mysql")
        self.assertEqual(sql, right)
        self.assertEqual(stats["generation_context"]["resolved_entity"], person)
        dry.assert_called_once_with(right, None)
        for call in model.call_args_list:
            prompt = call.args[0]
            self.assertIn("employees.employee_id = 12", prompt)
            self.assertIn("Only authorized rows", prompt)
            self.assertIn("Current date:", prompt)
            self.assertNotIn("WORK_PHONE", prompt)
        with patch.object(main.llm, "call_llm", return_value=(wrong, {})):
            with self.assertRaisesRegex(ValueError, "selected record"):
                main.translate("Email of Kasun", schema, resolved_entity=person, use_pruning=False,
                               enable_refinement=False, use_exemplars=False, use_relationship_mapping=False)

    def test_phone_prompt_with_schema_file_and_mock_model(self):
        from pathlib import Path
        schema = Path(__file__).with_name("multitenant_hr_schema.sql").read_text(encoding="utf8")
        person = {"table": "employees", "key": "employee_id", "id": 103634}
        query = "Show me Kasun Fernendo's phone number"
        sql = ("SELECT c.contact_value FROM employees e JOIN employee_contacts c "
               "ON e.employee_id=c.employee_id AND e.tenant_id=c.tenant_id "
               "WHERE e.employee_id=103634 AND c.contact_type='PERSONAL_MOBILE'")
        with patch.object(main.llm, "call_llm", return_value=(sql, {})) as model, \
             patch.object(main.entity_resolver, "resolve_grounded_entities", side_effect=AssertionError("No name search")):
            _, stats = main.translate(query, schema, resolved_entity=person, dialect="mysql",
                business_context={"terminology": {"phone number": "Personal mobile", "OT": "Irrelevant overtime definition"}},
                use_exemplars=False, enable_refinement=False)
        prompt = model.call_args.args[0]
        self.assertIn("employee_contacts", prompt)
        self.assertIn("contact_value", prompt)
        self.assertNotIn("CREATE TABLE `candidates`", prompt)
        self.assertEqual(prompt.count("CREATE TABLE"), 2)
        self.assertIn("employees.employee_id = 103634", prompt)
        self.assertIn(query, prompt)
        self.assertIn("Personal mobile", prompt)
        self.assertNotIn("Irrelevant overtime definition", prompt)
        self.assertIn("Current date:", prompt)
        self.assertEqual(stats["generation_context"]["resolved_entity"], person)
