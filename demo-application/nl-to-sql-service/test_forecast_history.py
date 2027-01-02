from datetime import date
from types import SimpleNamespace
import unittest
from forecast_history import history_request


class HistoryTests(unittest.TestCase):
    def test_closed_window(self):
        text, rules = history_request("Forecast monthly resignations for the next six months using the last 24 complete months", "retain filters", date(2027, 1, 2))
        self.assertIn("2025-01-01", text)
        self.assertIn("2027-01-01", text)
        self.assertNotIn("next", text)
        self.assertIn("retain filters", rules)

    def test_quarter(self):
        text, rules = history_request("Predict quarterly hiring for next year", None, date(2026, 5, 2), mysql=True)
        self.assertIn("2026-04-01", text)
        self.assertIn("QUARTER(", rules)
        self.assertNotIn("hire_date", text)

    def test_authorized_metric(self):
        catalog = SimpleNamespace(tables={"attendance_records": {"columns": {"attendance_date", "overtime_minutes"}}})
        for qualifier in ["", "paid ", "approved "]:
            text, _ = history_request(f"Predict {qualifier}overtime minutes next month", None, catalog=catalog)
            self.assertEqual("attendance_records" in text, not qualifier)
            self.assertIn("per month", text)

    def test_flag_is_strict_and_opt_in(self):
        from api import TranslateRequest
        self.assertFalse(TranslateRequest(user_query="Next month's scheduled leave").forecast_history)
        with self.assertRaises(ValueError):
            TranslateRequest(user_query="hires", forecast_history="false")
