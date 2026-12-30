import json
import sqlite3
import unittest
from unittest.mock import patch
from types import SimpleNamespace
import os

import main
import read_catalog
from engine_settings import EngineSettings, effective

GOOD = "SELECT COUNT(*) FROM jobs"
BAD = "SELECT missing FROM jobs"
PASS = '{"verdict":"pass"}'


def revise(sql):
    return json.dumps(dict(verdict="revise", issue="Wrong scope", question="Which jobs?", sql=sql))


class ReviewTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.execute("CREATE TABLE jobs(id INT)")
        self.catalog, _ = read_catalog.load(self.db, "sqlite", ["jobs"], [], False, enhanced=True)

    def cycle(self, responses, enabled=True, **options):
        with patch("llm.call_llm", side_effect=[r if isinstance(r, Exception) else
                   (r, {"total_tokens": 10}) for r in responses]) as model:
            sql, meta = main.translate("Count jobs", self.catalog.render(["jobs"], True),
                injected_rules="Only jobs", db_conn=self.db, catalog=self.catalog,
                settings=effective(EngineSettings(enhancedAccuracy=enabled, tools=False, **options)))
        self.assertEqual(model.call_count, len(responses))
        return sql, meta, model.call_args_list

    def test_simple_review_and_off(self):
        _, meta, calls = self.cycle([GOOD, PASS], validation=False)
        self.assertEqual(meta["review"]["status"], "Passed")
        self.assertIn("Independently", calls[1].kwargs["system"])
        for part in ("Count jobs", "Only jobs", "id", GOOD):
            self.assertIn(part, calls[1].args[0])
        self.assertNotIn("review", self.cycle([GOOD], False)[1])

    def test_tool_provider_uses_fresh_messages(self):
        def response(text):
            message = SimpleNamespace(content=text, tool_calls=[])
            choice = SimpleNamespace(message=message, finish_reason="stop")
            return SimpleNamespace(choices=[choice], usage=SimpleNamespace(total_tokens=12))

        with patch.dict(os.environ, LLM_PROVIDER="openrouter"), patch("llm.get_client") as client:
            complete = client.return_value.with_options.return_value.chat.completions.create
            complete.side_effect = [response(GOOD), response(PASS)]
            _, meta = main.translate("Count jobs", self.catalog.render(["jobs"], True),
                db_conn=self.db, catalog=self.catalog,
                settings=effective(EngineSettings(enhancedAccuracy=True, tools=True)))
        self.assertEqual(meta["total_tokens"], 24)
        messages = complete.call_args_list[1].kwargs["messages"]
        self.assertEqual([m["role"] for m in messages], ["system", "user"])
        self.assertIn("Independently", messages[0]["content"])
        self.assertIn(GOOD, messages[1]["content"])

    def test_shared_compiler_budget_and_recheck(self):
        sql, meta, _ = self.cycle([BAD, GOOD, revise(BAD), GOOD, revise(BAD), PASS])
        self.assertEqual(sql, BAD)
        self.assertEqual(meta["validation_status"], "Failed")
        self.assertEqual(meta["refinement_attempts"], 2)
        self.assertEqual(meta["review"]["corrections"], 2)
        self.assertEqual(meta["review"]["status"], "Needs clarification")
        self.assertEqual(meta["total_tokens"], 60)

    def test_repair_pass_and_exhaustion(self):
        correct = GOOD + " WHERE id > 0"
        sql, meta, _ = self.cycle([GOOD, revise(correct), PASS])
        self.assertEqual(sql, correct)
        self.assertEqual(meta["review"]["reviews"], 2)
        self.assertEqual(meta["review"]["status"], "Passed")
        self.assertEqual(meta["validation_status"], "Passed")
        sql, meta, _ = self.cycle([GOOD, revise(correct), revise(GOOD), revise(correct)])
        self.assertEqual(sql, GOOD)
        self.assertEqual(meta["review"]["question"], "Which jobs?")
        self.assertEqual(meta["review"]["corrections"], 2)

    def test_unusable_review_keeps_last_sql(self):
        for output in (RuntimeError("private"), "not json", revise("DELETE FROM jobs"),
                       revise(GOOD + "; DELETE FROM jobs"), '{"verdict":"pass","issue":"wrong"}'):
            sql, meta, _ = self.cycle([GOOD, output])
            self.assertEqual(sql, GOOD)
            self.assertEqual(meta["review"]["status"], "Unavailable" if isinstance(output, Exception) else "Invalid response")
            self.assertNotIn("private", str(meta))
