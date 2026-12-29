import unittest
from datetime import datetime
from unittest.mock import patch

import main
from generation_context import build_context, format_context


class GenerationContextTests(unittest.TestCase):
    def test_matching_and_offset(self):
        now = datetime.fromisoformat("2027-01-01T00:01:00+05:30")
        custom = {"glossary": {"A": "Branch */ North"}, "currency": "LKR"}
        context = build_context(custom, now)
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
            _, stats = main.translate("List new hires today", schema, business_context={"region": "South"}, use_pruning=False,
                                      use_exemplars=False, use_relationship_mapping=False,
                                      use_entity_resolution=False)
        self.assertEqual(model.call_count, 2)
        self.assertEqual(stats["generation_context"]["business_context"], {"region": "South"})
        for call in model.call_args_list:
            self.assertIn(format_context(stats["generation_context"]), call.args[0])

    def test_write_includes_context(self):
        with patch.object(main.llm, "call_llm", return_value=("SET hire_date = NULL WHERE id = 5", {})) as model:
            _, stats = main.translate_write("Update new hires", "CREATE TABLE employees (id INT);",
                                            "UPDATE", business_context={"currency": "EUR"}, use_pruning=False, use_entity_resolution=False)
        self.assertIn("EUR", model.call_args.args[0])
