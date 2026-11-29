"""Result-shape contract: the SQL fits the classified format, or stays unchanged; no provider requests."""
import sqlite3
import unittest
from unittest.mock import patch

import output_contract as oc
import refinement_loop

SCHEMA = """CREATE TABLE employees (
  employee_id INT PRIMARY KEY,
  tenant_id INT,
  department_id INT,
  first_name VARCHAR(50),
  salary DECIMAL(10,2),
  hire_date DATE
);
CREATE TABLE departments (
  department_id INT PRIMARY KEY,
  tenant_id INT,
  name VARCHAR(50)
);"""

FORECAST = {"intent": "TREND_ANALYSIS", "presentation_types": ["line_chart", "table"], "prediction_needed": True}
LINE = {"intent": "TREND_ANALYSIS", "presentation_types": ["line_chart"], "prediction_needed": False}
BAR = {"intent": "COMPARISON", "presentation_types": ["bar_chart", "table"], "prediction_needed": False}
SINGLE = {"intent": "KPI_SINGLE_VALUE", "presentation_types": ["single_value"], "prediction_needed": False}
TABLE = {"intent": "DETAIL_LOOKUP", "presentation_types": ["table"], "prediction_needed": False}


class FakeLLM:
    """Returns the queued answers in order and records every prompt."""

    def __init__(self, *answers):
        self.answers = list(answers)
        self.prompts = []

    def __call__(self, prompt, retries=2, profiler=None):
        self.prompts.append(prompt)
        return self.answers.pop(0), {"total_tokens": 10}


def always_valid(_sql):
    return True, "", ""


def run(sql, classification, llm=None, dialect="mysql", validate=always_valid):
    llm = llm or FakeLLM()
    out, meta = oc.enforce("question", sql, classification, SCHEMA, dialect,
                           call_llm=llm, validate=validate, clean_sql=refinement_loop.clean_sql_output,
                           injected_rules="Filter by tenant_id = 101")
    return out, meta, llm


class ContractMappingTests(unittest.TestCase):
    def test_classification_maps_to_shapes(self):
        self.assertEqual(oc.contract_from_classification(FORECAST), oc.Contract(oc.TIME_SERIES, True))
        self.assertEqual(oc.contract_from_classification(LINE), oc.Contract(oc.TIME_SERIES, False))
        self.assertEqual(oc.contract_from_classification(BAR).shape, oc.CATEGORY)
        self.assertEqual(oc.contract_from_classification(SINGLE).shape, oc.SINGLE_VALUE)

    def test_no_contract_for_table_missing_or_unknown_values(self):
        for value in (None, TABLE, {"intent": "NEW_INTENT", "presentation_types": ["heatmap"],
                                    "prediction_needed": False}, "not a dict"):
            self.assertIsNone(oc.contract_from_classification(value))

    def test_no_contract_returns_sql_untouched_without_llm(self):
        sql = "SELECT first_name FROM employees WHERE tenant_id = 101"
        out, meta, llm = run(sql, TABLE)
        self.assertEqual(out, sql)
        self.assertIsNone(meta)
        self.assertEqual(llm.prompts, [])


class TimeSeriesTests(unittest.TestCase):
    def test_correct_series_is_returned_unchanged(self):
        sql = ("SELECT DATE_FORMAT(hire_date, '%Y-%m-01') AS period, COUNT(*) AS value FROM employees "
               "WHERE tenant_id = 101 GROUP BY period ORDER BY period")
        out, meta, llm = run(sql, FORECAST)
        self.assertEqual(out, sql)
        self.assertEqual(meta["status"], oc.MET)
        self.assertEqual(llm.prompts, [])

    def test_safe_fixes_without_llm(self):
        sql = ("SELECT DATE_FORMAT(hire_date, '%Y-%m-01') AS period, COUNT(*) AS value FROM employees "
               "WHERE tenant_id = 101 AND hire_date >= CURDATE() GROUP BY period ORDER BY period DESC LIMIT 3")
        out, meta, llm = run(sql, FORECAST)
        self.assertEqual(meta["status"], oc.RESHAPED)
        self.assertEqual(meta["method"], "deterministic")
        self.assertEqual(llm.prompts, [])
        self.assertIn("tenant_id = 101", out)
        self.assertNotIn("CURDATE", out.upper())
        self.assertNotIn("LIMIT", out.upper())
        self.assertTrue(out.rstrip().endswith("ORDER BY period ASC"), out)
        self.assertEqual(meta["reference_sql"], sql)

    def test_past_window_is_kept(self):
        sql = ("SELECT DATE_FORMAT(hire_date, '%Y-%m-01') AS period, COUNT(*) AS value FROM employees "
               "WHERE hire_date >= DATE_SUB(CURDATE(), INTERVAL 12 MONTH) GROUP BY period ORDER BY period")
        out, meta, _ = run(sql, FORECAST)
        self.assertEqual(meta["status"], oc.MET)
        self.assertEqual(out, sql)

    def test_line_chart_keeps_limit_and_date_filters(self):
        sql = ("SELECT DATE_FORMAT(hire_date, '%Y-%m-01') AS period, COUNT(*) AS value FROM employees "
               "WHERE hire_date >= CURDATE() GROUP BY period ORDER BY period LIMIT 6")
        out, meta, _ = run(sql, LINE)
        self.assertEqual(meta["status"], oc.MET)
        self.assertEqual(out, sql)

    def test_llm_reshape_that_preserves_meaning_is_accepted(self):
        sql = "SELECT COUNT(*) FROM employees WHERE tenant_id = 101 AND hire_date >= CURDATE()"
        good = ("DATE_FORMAT(hire_date, '%Y-%m-01') AS period, COUNT(*) AS value FROM employees "
                "WHERE tenant_id = 101 GROUP BY period ORDER BY period ASC")
        out, meta, llm = run(sql, FORECAST, FakeLLM(good))
        self.assertEqual(meta["status"], oc.RESHAPED)
        self.assertEqual(meta["method"], "llm")
        self.assertEqual(out, "SELECT " + good)
        self.assertEqual(len(llm.prompts), 1)
        prompt = llm.prompts[0]
        self.assertIn("tenant_id = 101", prompt)        # the reference SQL and the rules
        self.assertNotIn("CURDATE", prompt.split("This query answers the request:")[1].split("*/")[0])
        self.assertIn("never group by the month number alone", prompt)

    def test_reshape_that_drops_a_filter_is_rejected_and_reference_returned(self):
        sql = "SELECT COUNT(*) FROM employees WHERE tenant_id = 101 AND department_id = 4"
        dropped = ("DATE_FORMAT(hire_date, '%Y-%m-01') AS period, COUNT(*) AS value FROM employees "
                   "WHERE tenant_id = 101 GROUP BY period ORDER BY period")
        out, meta, llm = run(sql, FORECAST, FakeLLM(dropped, dropped))
        self.assertEqual(out, sql)
        self.assertEqual(meta["status"], oc.NOT_MET)
        self.assertEqual(len(llm.prompts), 2)
        self.assertTrue(all("WHERE conditions" in " ".join(r["reasons"]) for r in meta["rejected"]))

    def test_reshape_that_changes_the_measure_is_rejected(self):
        sql = "SELECT COUNT(*) FROM employees WHERE tenant_id = 101"
        other = ("DATE_FORMAT(hire_date, '%Y-%m-01') AS period, SUM(salary) AS value FROM employees "
                 "WHERE tenant_id = 101 GROUP BY period ORDER BY period")
        out, meta, _ = run(sql, FORECAST, FakeLLM(other, other))
        self.assertEqual(out, sql)
        self.assertEqual(meta["status"], oc.NOT_MET)
        self.assertIn("measures", " ".join(meta["rejected"][0]["reasons"]))

    def test_second_attempt_can_fix_the_first(self):
        sql = "SELECT COUNT(*) FROM employees WHERE tenant_id = 101"
        month_only = "MONTH(hire_date) AS period, COUNT(*) AS value FROM employees WHERE tenant_id = 101 GROUP BY period"
        good = ("DATE_FORMAT(hire_date, '%Y-%m-01') AS period, COUNT(*) AS value FROM employees "
                "WHERE tenant_id = 101 GROUP BY period ORDER BY period")
        out, meta, llm = run(sql, FORECAST, FakeLLM(month_only, good))
        self.assertEqual(meta["status"], oc.RESHAPED)
        self.assertEqual(meta["attempts"], 2)
        self.assertIn("without the year", " ".join(meta["rejected"][0]["reasons"]))
        self.assertIn("without the year", llm.prompts[1])

    def test_split_year_and_month_columns_are_not_a_series(self):
        sql = ("SELECT YEAR(hire_date) AS y, MONTH(hire_date) AS m, COUNT(*) AS c FROM employees "
               "GROUP BY YEAR(hire_date), MONTH(hire_date) ORDER BY y")
        select = oc._parse(sql, oc._Ctx("mysql", {"hire_date"}, set(), set()))
        codes = [p.code for p in oc.check_shape(select, oc.Contract(oc.TIME_SERIES), oc._Ctx("mysql", {"hire_date"}, set(), set()))]
        self.assertIn("SPLIT_PERIOD", codes)

    def test_raw_rows_are_not_aggregated(self):
        sql = "SELECT first_name, hire_date FROM employees WHERE tenant_id = 101"
        good = ("DATE_FORMAT(hire_date, '%Y-%m-01') AS period, COUNT(*) AS value FROM employees "
                "WHERE tenant_id = 101 GROUP BY period ORDER BY period")
        out, meta, llm = run(sql, FORECAST, FakeLLM(good))
        self.assertEqual(meta["status"], oc.RESHAPED)
        self.assertIn("no aggregated value", llm.prompts[0])

    def test_breakdown_is_kept(self):
        sql = ("SELECT department_id, MONTH(hire_date), COUNT(*) FROM employees WHERE tenant_id = 101 "
               "GROUP BY department_id, MONTH(hire_date)")
        lost = ("DATE_FORMAT(hire_date, '%Y-%m-01') AS period, COUNT(*) AS value FROM employees "
                "WHERE tenant_id = 101 GROUP BY period ORDER BY period")
        kept = ("department_id, DATE_FORMAT(hire_date, '%Y-%m-01') AS period, COUNT(*) AS value FROM employees "
                "WHERE tenant_id = 101 GROUP BY department_id, period ORDER BY period")
        out, meta, _ = run(sql, LINE, FakeLLM(lost, kept))
        self.assertEqual(meta["status"], oc.RESHAPED)
        self.assertIn("breaks the result down", " ".join(meta["rejected"][0]["reasons"]))
        self.assertIn("department_id", out)

    def test_candidate_that_does_not_compile_is_rejected(self):
        sql = "SELECT COUNT(*) FROM employees WHERE tenant_id = 101"
        good = ("DATE_FORMAT(hire_date, '%Y-%m-01') AS period, COUNT(*) AS value FROM employees "
                "WHERE tenant_id = 101 GROUP BY period ORDER BY period")
        out, meta, _ = run(sql, FORECAST, FakeLLM(good, good),
                           validate=lambda s: (s == sql, "Unknown column", "SCHEMA_ERROR"))
        self.assertEqual(out, sql)
        self.assertEqual(meta["status"], oc.NOT_MET)
        self.assertIn("does not compile", " ".join(meta["rejected"][0]["reasons"]))

    def test_llm_failure_keeps_reference(self):
        def broken(*_a, **_k):
            raise RuntimeError("provider down")
        sql = "SELECT COUNT(*) FROM employees"
        out, meta = oc.enforce("q", sql, FORECAST, SCHEMA, "mysql", call_llm=broken, validate=always_valid,
                               clean_sql=refinement_loop.clean_sql_output)
        self.assertEqual(out, sql)
        self.assertEqual(meta["status"], oc.NOT_MET)

    def test_sqlite_now_is_detected(self):
        sql = ("SELECT strftime('%Y-%m-01', hire_date) AS period, COUNT(*) AS value FROM employees "
               "WHERE hire_date > date('now') GROUP BY period ORDER BY period")
        out, meta, _ = run(sql, FORECAST, dialect="sqlite")
        self.assertEqual(meta["status"], oc.RESHAPED)
        self.assertNotIn("now", out.lower())

    def test_sqlite_past_window_is_kept_and_future_window_removed(self):
        base = ("SELECT strftime('%Y-%m-01', hire_date) AS period, COUNT(*) AS value FROM employees "
                "WHERE hire_date >= date('now', {}) GROUP BY period ORDER BY period")
        self.assertEqual(run(base.format("'-12 months'"), FORECAST, dialect="sqlite")[1]["status"], oc.MET)
        out, meta, _ = run(base.format("'+1 month'"), FORECAST, dialect="sqlite")
        self.assertEqual(meta["status"], oc.RESHAPED)
        self.assertNotIn("now", out.lower())

    def test_invalid_reference_is_skipped(self):
        sql = "SELECT COUNT(*) FROM employes"
        out, meta = oc.enforce("q", sql, FORECAST, SCHEMA, "mysql", call_llm=FakeLLM(), validate=always_valid,
                               clean_sql=refinement_loop.clean_sql_output, reference_valid=False)
        self.assertEqual((out, meta["status"]), (sql, oc.SKIPPED))

    def test_union_is_unchecked(self):
        sql = "SELECT 1 UNION SELECT 2"
        out, meta, llm = run(sql, FORECAST)
        self.assertEqual((out, meta["status"], llm.prompts), (sql, oc.UNCHECKED, []))


class CategoryAndSingleValueTests(unittest.TestCase):
    def test_label_and_measure_meet_bar(self):
        for sql in ("SELECT d.name, COUNT(*) FROM employees e JOIN departments d ON e.department_id = d.department_id GROUP BY d.name",
                    "SELECT first_name, salary FROM employees ORDER BY salary DESC LIMIT 5",
                    "SELECT * FROM employees"):
            with self.subTest(sql=sql):
                self.assertEqual(run(sql, BAR)[1]["status"], oc.MET)

    def test_single_number_is_reshaped_into_categories(self):
        sql = "SELECT COUNT(*) FROM employees WHERE tenant_id = 101"
        good = "department_id, COUNT(*) FROM employees WHERE tenant_id = 101 GROUP BY department_id"
        out, meta, _ = run(sql, BAR, FakeLLM(good))
        self.assertEqual(meta["status"], oc.RESHAPED)

    def test_text_only_has_no_measure(self):
        sql = "SELECT first_name FROM employees"
        _, meta, _ = run(sql, BAR, FakeLLM("first_name FROM employees", "first_name FROM employees"))
        self.assertEqual(meta["status"], oc.NOT_MET)

    def test_single_value(self):
        self.assertEqual(run("SELECT AVG(salary) FROM employees", SINGLE)[1]["status"], oc.MET)
        self.assertEqual(run("SELECT first_name, salary FROM employees ORDER BY salary DESC LIMIT 1", SINGLE)[1]["status"], oc.MET)

    def test_grouped_answer_is_not_collapsed_to_one_value(self):
        sql = "SELECT department_id, AVG(salary) FROM employees GROUP BY department_id"
        out, meta, llm = run(sql, SINGLE)
        self.assertEqual((out, meta["status"], llm.prompts), (sql, oc.NOT_MET, []))


class TranslateIntegrationTests(unittest.TestCase):
    """main.translate without a classification behaves exactly as before."""

    def setUp(self):
        import main
        self.main = main

    def _translate(self, classification, answers):
        llm = FakeLLM(*answers)
        conn = sqlite3.connect(":memory:")
        conn.executescript("CREATE TABLE employees (employee_id INT, tenant_id INT, hire_date DATE);")
        with patch.object(self.main.llm, "call_llm", side_effect=llm), \
             patch.object(self.main.entity_resolver, "resolve_grounded_entities", return_value=([], set())), \
             patch.object(self.main.exemplar_selector, "retrieve", return_value=[]):
            sql, stats = self.main.translate(
                "Predict hires next quarter", "CREATE TABLE employees (employee_id INT, tenant_id INT, hire_date DATE);",
                db_conn=conn, use_relationship_mapping=False, result_classification=classification)
        return sql, stats, llm

    def test_without_classification_one_call_and_no_contract_metadata(self):
        sql, stats, llm = self._translate(None, [" COUNT(*) FROM employees WHERE hire_date >= date('now')"])
        self.assertEqual(len(llm.prompts), 1)
        self.assertNotIn("output_contract", stats)
        self.assertIn("date('now')", sql)

    def test_prompt_is_identical_with_and_without_classification(self):
        answer = " strftime('%Y-%m-01', hire_date) AS period, COUNT(*) AS value FROM employees GROUP BY period ORDER BY period"
        _, _, plain = self._translate(None, [answer])
        sql, stats, hinted = self._translate(FORECAST, [answer])
        self.assertEqual(plain.prompts[0], hinted.prompts[0])
        self.assertEqual(stats["output_contract"]["status"], oc.MET)

    def test_forecast_reshape_is_compiled_against_the_database(self):
        sql, stats, llm = self._translate(FORECAST, [
            " COUNT(*) FROM employees WHERE hire_date >= date('now')",
            "strftime('%Y-%m-01', hire_date) AS period, COUNT(*) AS value FROM employees GROUP BY period ORDER BY period",
        ])
        self.assertEqual(stats["output_contract"]["status"], oc.RESHAPED)
        self.assertNotIn("now", sql.lower())
        self.assertEqual(len(llm.prompts), 2)
        self.assertEqual(stats["output_contract"]["tokens"], 10)
        self.assertEqual(stats["total_tokens"], 20)


class TranslateApiTests(unittest.TestCase):
    def _post(self, body):
        from fastapi.testclient import TestClient
        import api
        with patch.object(api.database, "get_cached_or_live_schema", return_value=SCHEMA), \
             patch.object(api.database, "get_db_connection", return_value=None), \
             patch.object(api.main, "translate", return_value=("SELECT 1", {"total_tokens": 1})) as engine:
            response = TestClient(api.app).post("/api/v1/translate", json=body)
        return response, engine

    def test_classification_is_passed_to_the_engine(self):
        response, engine = self._post({"user_query": "q", "result_classification": FORECAST})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(engine.call_args.kwargs["result_classification"], FORECAST)

    def test_without_classification_the_engine_gets_none(self):
        response, engine = self._post({"user_query": "q"})
        self.assertEqual(response.status_code, 200)
        self.assertIsNone(engine.call_args.kwargs["result_classification"])

    def test_unknown_values_are_accepted_and_non_boolean_prediction_rejected(self):
        unknown = {"intent": "NEW_INTENT", "presentation_types": ["heatmap"], "prediction_needed": False}
        self.assertEqual(self._post({"user_query": "q", "result_classification": unknown})[0].status_code, 200)
        bad = {**FORECAST, "prediction_needed": "yes"}
        response, engine = self._post({"user_query": "q", "result_classification": bad})
        self.assertEqual(response.status_code, 422)
        engine.assert_not_called()


if __name__ == "__main__":
    unittest.main()
