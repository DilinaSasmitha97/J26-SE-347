"""Checks for the AI answer (POST /api/v4/answer)."""
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

import api
import llm
import natural_answer

URL = "/api/v4/answer"
STATS = {"model": "test-model"}


def result(columns, rows, **extra):
    return {"columns": [{"name": c} for c in columns], "rows": rows, "rowCount": len(rows),
            "truncated": False, "masking": {"columns": [], "maskedCells": 0}, **extra}


HR_COUNT = result(["employee_count"], [[13]])
GENDER = result(["gender", "headcount"], [["Female", 42], ["Male", "51.00"]])
EMAILS = result(["first_name", "work_email"], [["Ana", "a***@example.com"]],
                masking={"columns": [{"name": "work_email", "piiType": "EMAIL"}], "maskedCells": 1})


class AnswerTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(api.app)
        patcher = patch.object(llm, "is_available", return_value=True)
        patcher.start()
        self.addCleanup(patcher.stop)

    def ask(self, payload, question="How many employees are in the HR department?"):
        return self.client.post(URL, json={"member2_result": payload, "user_query": question}).json()

    def test_small_result_gets_a_friendly_verified_answer(self):
        with patch.object(llm, "call_llm_json", return_value=({"answer": "There are 13 employees in the HR department."}, STATS)) as call:
            body = self.ask(HR_COUNT)
        self.assertEqual(body["status"], "SUCCESS")
        self.assertTrue(body["answered"])
        self.assertEqual(body["answer"], "There are 13 employees in the HR department.")
        self.assertTrue(body["verification"]["passed"])
        self.assertEqual(body["model"], "test-model")
        prompt = call.call_args.args[1]
        self.assertIn("How many employees are in the HR department?", prompt)
        self.assertIn('"employee_count": 13', prompt)

    def test_totals_and_shares_count_as_traceable(self):
        text = "There are 93 employees: 51 men (about 54.8%) and 42 women."
        with patch.object(llm, "call_llm_json", return_value=({"answer": text}, STATS)):
            body = self.ask(GENDER, "Gender split?")
        self.assertTrue(body["verification"]["passed"], body["verification"])

    def test_invented_numbers_are_flagged(self):
        with patch.object(llm, "call_llm_json", return_value=({"answer": "There are 15 employees in HR."}, STATS)):
            body = self.ask(HR_COUNT)
        self.assertTrue(body["answered"])
        self.assertFalse(body["verification"]["passed"])
        self.assertEqual(body["verification"]["unverified_values"], [15.0])

    def test_more_than_the_row_limit_is_never_sent(self):
        big = result(["id"], [[i] for i in range(101)])
        with patch.object(llm, "call_llm_json") as call:
            body = self.ask(big)
        call.assert_not_called()
        self.assertFalse(body["answered"])
        self.assertEqual(body["skipped_reason"], "TOO_MANY_ROWS")

    def test_exactly_the_row_limit_is_sent(self):
        rows = result(["id"], [[i] for i in range(100)])
        with patch.object(llm, "call_llm_json", return_value=({"answer": "There are 100 IDs."}, STATS)) as call:
            body = self.ask(rows)
        call.assert_called_once()
        self.assertTrue(body["answered"])

    def test_row_limit_is_configurable(self):
        with patch.dict("os.environ", {"PRESENTATION_AI_ANSWER_MAX_ROWS": "1"}), \
                patch.object(llm, "call_llm_json") as call:
            body = self.ask(GENDER)
        call.assert_not_called()
        self.assertEqual(body["skipped_reason"], "TOO_MANY_ROWS")

    def test_truncated_result_is_never_sent(self):
        with patch.object(llm, "call_llm_json") as call:
            body = self.ask({**HR_COUNT, "truncated": True})
        call.assert_not_called()
        self.assertEqual(body["skipped_reason"], "TRUNCATED")

    def test_oversized_payload_is_never_sent(self):
        wide = result(["note"], [["x" * 290] for _ in range(100)])
        with patch.object(llm, "call_llm_json") as call:
            body = self.ask(wide)
        call.assert_not_called()
        self.assertEqual(body["skipped_reason"], "TOO_LARGE")

    def test_no_provider_skips_without_calling(self):
        with patch.object(llm, "is_available", return_value=False), patch.object(llm, "call_llm_json") as call:
            body = self.ask(HR_COUNT)
        call.assert_not_called()
        self.assertEqual(body["skipped_reason"], "LLM_UNAVAILABLE")

    def test_provider_failure_is_reported_not_raised(self):
        with patch.object(llm, "call_llm_json", side_effect=RuntimeError("timeout")):
            body = self.ask(HR_COUNT)
        self.assertEqual(body["status"], "SUCCESS")
        self.assertEqual(body["skipped_reason"], "LLM_FAILED")

    def test_masked_columns_are_named_in_the_prompt_and_only_masked_values_sent(self):
        with patch.object(llm, "call_llm_json", return_value=({"answer": "Ana's email is hidden."}, STATS)) as call:
            self.ask(EMAILS, "Show Ana's email")
        prompt = call.call_args.args[1]
        self.assertIn("work_email (EMAIL)", prompt)
        self.assertIn("a***@example.com", prompt)
        self.assertIn("Never guess", call.call_args.args[0])

    def test_empty_result_is_answered(self):
        with patch.object(llm, "call_llm_json", return_value=({"answer": "No employees matched."}, STATS)):
            body = self.ask(result(["id"], []))
        self.assertTrue(body["answered"])

    def test_request_rejects_extra_fields_and_needs_a_question(self):
        self.assertEqual(self.client.post(URL, json={"member2_result": HR_COUNT, "user_query": "q", "rows": []}).status_code, 422)
        self.assertEqual(self.client.post(URL, json={"member2_result": HR_COUNT, "user_query": ""}).status_code, 422)

    def test_malformed_result_is_an_input_error(self):
        body = self.ask({"columns": [], "rows": [[1]]})
        self.assertEqual(body["error_code"], "INPUT_FORMAT_ERROR")


if __name__ == "__main__":
    unittest.main()
