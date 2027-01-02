"""Convert only classified forecast reads into historical data requests."""
import re
from datetime import date, timedelta

_HORIZON = re.compile(
    r"\b(?:(?:for|over|in|during)\s+)?(?:the\s+)?(?:next|coming|upcoming)\s+"
    r"(?:(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+)?"
    r"(day|week|month|quarter|year)s?\b", re.I)

def history_request(question, rules, today=None, mysql=False, catalog=None):
    horizon = _HORIZON.search(question)
    subject = _HORIZON.sub("", question)
    subject = re.sub(r"\b(?:predict|forecast)(?:s|ing|ed)?\b", "", subject, flags=re.I)
    if horizon and not re.search(r"\b(?:daily|weekly|monthly|quarterly|yearly|annual|per\s+\w+|by\s+(?:day|month|week|quarter|year))\b", subject, re.I):
        subject += " per " + horizon[1].lower()
    contract = """Return historical observations only. Use actual event dates and observed values.
Return exactly two columns: chronological period_start and one numeric aggregate AS observed_value.
One row per completed period, ordered ascending. Exclude current incomplete and future periods.
Use all available history unless an explicit historical window is requested. No LIMIT, extrapolation or future rows.
Use ISO dates for period starts, YYYY-MM for months or YYYY-Qn for quarters. Never use %Q in MySQL."""
    today = today or date.today()
    bounds = {
        "day": today,
        "week": today - timedelta(days=today.weekday()),
        "month": today.replace(day=1),
        "quarter": today.replace(day=1, month=1 + (today.month - 1) // 3 * 3),
        "year": today.replace(day=1, month=1),
    }
    grain = next((unit for unit in bounds if re.search(
        rf"\b(?:(?:per|by|each)\s+{unit}|{unit}ly)\b", subject, re.I)), None)
    if re.search(r"\bdaily\b", subject, re.I):
        grain = "day"
    if re.search(r"\bannual(?:ly)?\b", subject, re.I):
        grain = "year"
    if grain:
        end = bounds[grain]
        window = re.search(r"\b(?:last|past)\s+(\d{1,3})\s+complete\s+months?\b", subject, re.I)
        if window and grain == "month":
            year, month = divmod(end.year * 12 + end.month - 1 - int(window[1]), 12)
            subject = subject.replace(window[0], f"dates >= '{date(year, month+1, 1)}'")
        subject += f" where event date < '{end}'"
        if mysql and grain == "quarter":
            contract += "\nGroup and project CONCAT(YEAR(event_date), '-Q', QUARTER(event_date)) using the actual date column."
    # Resolve ambiguous HR events only when the user mentions that metric.
    def available(table, *columns):
        return catalog and set(columns).issubset(catalog.tables.get(table, {}).get("columns", {}))

    if available("employees", "hire_date") and re.search(r"\b(?:hires?|hiring)\b", subject, re.I):
        subject += " (count employees by hire_date)"
    elif available("employees", "termination_date") and re.search(r"\bresignations?\b", subject, re.I):
        subject += " (count employees by termination_date)"
    elif available("attendance_records", "attendance_date", "overtime_minutes") and re.search(r"\bovertime minutes\b", subject, re.I) and not re.search(
            r"\b(?:paid|approved|claimed|payroll)\b", subject, re.I):
        subject += " (sum attendance_records.overtime_minutes by attendance_date)"
    return "Historical time series of " + " ".join(subject.split()), "\n".join(filter(None, [rules, contract]))
