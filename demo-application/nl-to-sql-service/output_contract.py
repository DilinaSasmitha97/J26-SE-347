"""
Result-shape contract: make the SQL return data in the shape the downstream
presentation and prediction layers need, without changing what it answers.

The intent classifier (presentation service, owned by another component)
decides how a result is shown and whether it is forecast. This module reads
that decision and checks the generated SQL against the shape it implies:

  TIME_SERIES   prediction_needed, or a line chart: one row per period
                (period keeps the year), one aggregated value, grouped by the
                period, ordered by it. A forecast also needs past data only and
                no LIMIT cutting the history.
  CATEGORY      bar or pie chart: a label column and a numeric measure.
  SINGLE_VALUE  single value: the result is guaranteed to be one row.

Safety rule: never worse than the SQL generated without the contract.
  1. The SQL is first generated exactly as before (the reference answer).
  2. If it already has the shape, it is returned unchanged.
  3. Otherwise safe, deterministic edits are tried first (ORDER BY the period,
     and for a forecast: drop a LIMIT, drop a filter that keeps only today or
     later). Then, if needed, the LLM is asked to reshape the reference SQL.
  4. Every reshaped candidate must compile, have the shape, and preserve the
     reference's tables, joins, WHERE/HAVING conditions, measure and
     breakdown columns. A candidate that fails any check is discarded.
  5. When no candidate passes, the reference SQL is returned unchanged and
     the unmet problems are reported in the metadata.

Without a classification nothing here runs, so benchmark runs are unaffected.
"""

import re
from dataclasses import dataclass
from typing import Any, Callable, Dict, List, Optional, Tuple

import sqlglot
from sqlglot import exp

TIME_SERIES = "TIME_SERIES"
CATEGORY = "CATEGORY"
SINGLE_VALUE = "SINGLE_VALUE"

# Status values reported in metadata["output_contract"]["status"].
MET = "MET"                # the reference SQL already had the shape; unchanged
RESHAPED = "RESHAPED"      # a checked, meaning-preserving rewrite is returned
NOT_MET = "NOT_MET"        # no safe rewrite found; reference SQL returned unchanged
UNCHECKED = "UNCHECKED"    # SQL could not be analysed (parse error, UNION, ...)
SKIPPED = "SKIPPED"        # the reference SQL did not compile; nothing attempted

_SQLGLOT_DIALECT = {"sqlite": "sqlite", "mysql": "mysql", "mssql": "tsql", "postgres": "postgres"}

_PERIOD_EXAMPLE = {
    "mysql": "DATE_FORMAT(<date column>, '%Y-%m-01')",
    "sqlite": "strftime('%Y-%m-01', <date column>)",
    "mssql": "DATEFROMPARTS(YEAR(<date column>), MONTH(<date column>), 1)",
    "postgres": "DATE_TRUNC('month', <date column>)",
}

_DATE_TYPES = r"(?:DATE|DATETIME2?|SMALLDATETIME|TIMESTAMP(?:TZ)?|DATETIMEOFFSET)"
_NUMERIC_TYPES = (r"(?:TINYINT|SMALLINT|MEDIUMINT|BIGINT|INTEGER|INT|DECIMAL|NUMERIC|FLOAT|DOUBLE|REAL|"
                  r"MONEY|SMALLMONEY|NUMBER)")
_COLUMN_DEF = r"^\s*[`\"\[]?(\w+)[`\"\]]?\s+{types}\b"
_DATE_NAME = re.compile(r"(?:^|_)(?:date|datetime|time|timestamp|at|on|month|year|period|day)$", re.IGNORECASE)
_NOW_FUNCS = {"NOW", "CURDATE", "CURRENT_DATE", "CURRENT_TIMESTAMP", "GETDATE", "SYSDATE",
              "SYSDATETIME", "UTC_DATE", "UTC_TIMESTAMP", "LOCALTIMESTAMP", "GETUTCDATE"}
_PART_ONLY = (exp.Month, exp.Quarter, exp.Week, exp.Day, exp.DayOfWeek, exp.DayOfMonth, exp.DayOfYear)


@dataclass
class Contract:
    shape: str
    forecast: bool = False


@dataclass
class Problem:
    code: str
    message: str


# ==========================================================================
# Classification -> contract
# ==========================================================================

def contract_from_classification(classification: Optional[Dict[str, Any]]) -> Optional[Contract]:
    """
    Map the intent classifier's decision to the result shape it needs.
    Unknown or missing values give no contract (the SQL is left as generated),
    so a new intent or format added upstream can never break generation.
    """
    if not isinstance(classification, dict):
        return None
    types = classification.get("presentation_types") or []
    if not isinstance(types, (list, tuple)):
        types = []
    types = {str(t).strip().lower() for t in types}
    if classification.get("prediction_needed") is True:
        return Contract(TIME_SERIES, forecast=True)
    if "line_chart" in types:
        return Contract(TIME_SERIES)
    if "bar_chart" in types or "pie_chart" in types:
        return Contract(CATEGORY)
    if "single_value" in types:
        return Contract(SINGLE_VALUE)
    return None


# ==========================================================================
# Schema facts (column types from the DDL text)
# ==========================================================================

def _columns_of_type(schema_meta: str, types: str) -> set:
    pattern = re.compile(_COLUMN_DEF.format(types=types), re.IGNORECASE | re.MULTILINE)
    return {m.group(1).lower() for m in pattern.finditer(schema_meta or "")}


@dataclass
class _Ctx:
    dialect: str
    date_columns: set
    numeric_columns: set
    all_columns: set

    @property
    def read(self) -> str:
        return _SQLGLOT_DIALECT.get(self.dialect, self.dialect)


def _is_date_column(col: exp.Column, ctx: _Ctx) -> bool:
    name = col.name.lower()
    return name in ctx.date_columns or bool(_DATE_NAME.search(name))


# ==========================================================================
# Expression helpers
# ==========================================================================

def _unalias(e: exp.Expression) -> exp.Expression:
    return e.this if isinstance(e, exp.Alias) else e


def _is_aggregate(e: exp.Expression) -> bool:
    return _unalias(e).find(exp.AggFunc) is not None


def _norm(e: Optional[exp.Expression], ctx: _Ctx) -> str:
    """Comparable text of an expression: table qualifiers removed, identifiers lower-cased."""
    if e is None:
        return ""
    stripped = e.copy().transform(
        lambda n: exp.column(n.name) if isinstance(n, exp.Column) and n.name else n)
    return stripped.sql(dialect=ctx.read, normalize=True)


def _sqlite_now_modifiers(e: exp.Expression) -> Optional[List[str]]:
    """For SQLite date('now', ...) / datetime('now', ...): the modifiers; None otherwise."""
    if isinstance(e, exp.Date):
        # sqlglot stores SQLite's second date() argument (the modifier) as `zone`.
        args = [e.this, *([e.args["zone"]] if e.args.get("zone") is not None else []), *(e.expressions or [])]
    elif isinstance(e, exp.Anonymous) and e.name.upper() in {"DATE", "DATETIME", "JULIANDAY"}:
        args = list(e.expressions)
    else:
        return None
    first = args[0] if args else None
    if not (isinstance(first, exp.Literal) and first.is_string and first.name.strip().lower() == "now"):
        return None
    return [a.name if isinstance(a, exp.Literal) else a.sql() for a in args[1:]]


def _is_now(e: Optional[exp.Expression]) -> bool:
    if e is None:
        return False
    if isinstance(e, exp.Paren):
        return _is_now(e.this)
    modifiers = _sqlite_now_modifiers(e)
    if modifiers is not None:
        return not modifiers  # date('now'); with modifiers see _now_or_later
    if isinstance(e, (exp.CurrentDate, exp.CurrentTimestamp, exp.CurrentDatetime, exp.CurrentTime)):
        return True
    if isinstance(e, exp.Anonymous) and e.name.upper() in _NOW_FUNCS:
        return True
    if isinstance(e, (exp.Date, exp.TsOrDsToDate, exp.Cast, exp.AtTimeZone, exp.Year, exp.Month,
                      exp.TsOrDsToTimestamp, exp.TimeStrToTime)):
        return _is_now(e.this)
    return False


def _negative(e: Optional[exp.Expression]) -> bool:
    text = e.sql() if e is not None else ""
    return text.strip().lstrip("'\"(").startswith("-")


def _now_or_later(e: Optional[exp.Expression]) -> bool:
    """True for today/now, or today plus a positive interval."""
    if _is_now(e):
        return True
    modifiers = _sqlite_now_modifiers(e) if e is not None else None
    if modifiers is not None:  # date('now', '+1 month') is later; '-12 months' or 'start of ...' is not
        return all(m.strip().startswith("+") for m in modifiers)
    if isinstance(e, (exp.DateAdd, exp.TsOrDsAdd, exp.TimestampAdd, exp.DatetimeAdd)):
        return _is_now(e.this) and not _negative(e.expression)
    if isinstance(e, exp.Add):
        return _is_now(e.this) and not _negative(e.expression)
    return False


def _is_future_only(cond: exp.Expression) -> bool:
    """A condition that keeps only rows dated today or later (no history)."""
    if isinstance(cond, (exp.GT, exp.GTE)):
        return _now_or_later(cond.expression) and cond.this.find(exp.Column) is not None
    if isinstance(cond, (exp.LT, exp.LTE)):
        return _now_or_later(cond.this) and cond.expression.find(exp.Column) is not None
    if isinstance(cond, exp.Between):
        return _now_or_later(cond.args.get("low"))
    return False


def _conjuncts(clause: Optional[exp.Expression]) -> List[exp.Expression]:
    if clause is None:
        return []
    body = clause.this
    return list(body.flatten()) if isinstance(body, exp.And) else [body]


def _period_issue(e: exp.Expression, ctx: _Ctx) -> Tuple[bool, str]:
    """(is a valid period, reason when it is a date part that drops the year)."""
    node = _unalias(e)
    if _is_aggregate(node):
        return False, ""
    for fmt_node in node.find_all(exp.TimeToStr):
        fmt = fmt_node.args.get("format")
        if fmt is not None and "%Y" in (fmt.name or ""):
            return True, ""
    if node.find(exp.DateTrunc, exp.TimestampTrunc, exp.DatetimeTrunc) is not None:
        return True, ""
    if node.find(exp.Year) is not None:
        return True, ""  # YEAR(x) alone (yearly) or combined with MONTH/QUARTER
    if isinstance(node, (exp.Date, exp.TsOrDsToDate)) or (
            isinstance(node, exp.Cast) and node.find(exp.Column) is not None
            and node.to.this in (exp.DataType.Type.DATE, exp.DataType.Type.DATETIME)):
        return True, ""
    if isinstance(node, exp.Column) and _is_date_column(node, ctx):
        return True, ""
    if node.find(*_PART_ONLY) is not None:
        return False, "MONTH/QUARTER/WEEK/DAY without the year merges the same month of different years"
    return False, ""


def _is_temporalish(e: exp.Expression, ctx: _Ctx) -> bool:
    node = _unalias(e)
    if _period_issue(node, ctx)[0] or node.find(*_PART_ONLY) is not None:
        return True
    return any(_is_date_column(c, ctx) for c in node.find_all(exp.Column))


def _group_refs(select: exp.Select, index: int) -> bool:
    """Does GROUP BY include projection `index` (by position, alias or expression)?"""
    group = select.args.get("group")
    if not group:
        return False
    proj = select.expressions[index]
    alias = proj.alias if isinstance(proj, exp.Alias) else ""
    target = _unalias(proj).sql(normalize=True)
    for g in group.expressions:
        if isinstance(g, exp.Literal) and not g.is_string and str(g.this) == str(index + 1):
            return True
        if alias and isinstance(g, exp.Column) and not g.table and g.name.lower() == alias.lower():
            return True
        if g.sql(normalize=True) == target:
            return True
    return False


def _order_ref(select: exp.Select, index: int) -> exp.Expression:
    proj = select.expressions[index]
    if isinstance(proj, exp.Alias) and proj.alias:
        return exp.column(proj.alias)
    return exp.Literal.number(index + 1)


def _orders_by(select: exp.Select, index: int, key: exp.Expression) -> bool:
    proj = select.expressions[index]
    alias = proj.alias if isinstance(proj, exp.Alias) else ""
    inner = key.this if isinstance(key, exp.Ordered) else key
    if isinstance(inner, exp.Literal) and not inner.is_string:
        return str(inner.this) == str(index + 1)
    if alias and isinstance(inner, exp.Column) and inner.name.lower() == alias.lower():
        return True
    return inner.sql(normalize=True) == _unalias(proj).sql(normalize=True)


# ==========================================================================
# Shape analysis
# ==========================================================================

@dataclass
class _Layout:
    periods: List[int]
    aggregates: List[int]
    dims: List[int]           # non-aggregate, non-period projections
    month_only_reason: str


def _layout(select: exp.Select, ctx: _Ctx) -> _Layout:
    periods, aggregates, dims, reason = [], [], [], ""
    for i, proj in enumerate(select.expressions):
        if _is_aggregate(proj):
            aggregates.append(i)
            continue
        ok, why = _period_issue(proj, ctx)
        if ok:
            periods.append(i)
        else:
            dims.append(i)
            reason = reason or why
    return _Layout(periods, aggregates, dims, reason)


def _is_known_non_numeric(proj: exp.Expression, ctx: _Ctx) -> bool:
    """True only when the column is certainly not a number (typed in the DDL, or a string)."""
    node = _unalias(proj)
    if _is_aggregate(node):
        return False
    if isinstance(node, exp.Literal):
        return node.is_string
    if isinstance(node, exp.Column):
        name = node.name.lower()
        return name in ctx.all_columns and name not in ctx.numeric_columns
    return False


def check_shape(select: exp.Select, contract: Contract, ctx: _Ctx) -> List[Problem]:
    """Every way `select` fails the contract; empty when it has the shape."""
    problems: List[Problem] = []
    lay = _layout(select, ctx)
    has_group = bool(select.args.get("group"))

    if contract.shape == TIME_SERIES:
        if not lay.periods:
            problems.append(Problem("NO_PERIOD", "The result has no time-period column that keeps the year"
                                    + (f" ({lay.month_only_reason})." if lay.month_only_reason else ".")))
        elif len(lay.periods) > 1:
            problems.append(Problem("MULTIPLE_PERIODS", "The result has more than one time-period column; "
                                    "a series needs exactly one."))
        if not lay.aggregates:
            problems.append(Problem("NOT_AGGREGATED", "There is no aggregated value (such as COUNT or SUM) "
                                    "per period, so each period may hold many rows."))
        elif len(lay.aggregates) > 1:
            problems.append(Problem("MULTIPLE_MEASURES", "The result has more than one aggregated value; "
                                    "a series needs exactly one."))
        if len(lay.periods) == 1 and lay.aggregates and not _group_refs(select, lay.periods[0]):
            problems.append(Problem("PERIOD_NOT_GROUPED", "The time-period column is not in GROUP BY."))
        if lay.periods and any(_is_temporalish(select.expressions[i], ctx) for i in lay.dims):
            problems.append(Problem("SPLIT_PERIOD", "The period is split across several columns (such as YEAR "
                                    "and MONTH); a series needs one period column."))
        ungrouped = [i for i in lay.dims if not _group_refs(select, i)]
        if has_group and ungrouped:
            problems.append(Problem("EXTRA_COLUMNS", "Some selected columns are neither aggregated nor grouped."))
        if len(lay.periods) == 1:
            order = select.args.get("order")
            first = order.expressions[0] if order and order.expressions else None
            if first is None or not _orders_by(select, lay.periods[0], first) or first.args.get("desc"):
                problems.append(Problem("NOT_ORDERED", "Rows are not ordered by the period, oldest first."))
        if contract.forecast:
            if select.args.get("limit") is not None or select.args.get("offset") is not None:
                problems.append(Problem("LIMITED_HISTORY", "A LIMIT/OFFSET cuts the history a forecast needs."))
            if any(_is_future_only(c) for c in _conjuncts(select.args.get("where"))):
                problems.append(Problem("FUTURE_FILTER", "A filter keeps only today or later. SQL can only "
                                        "return past data; the forecast is computed from that history."))

    elif contract.shape == CATEGORY:
        projections = select.expressions
        if any(not _is_aggregate(p) and _unalias(p).find(exp.Star) is not None for p in projections):
            return problems  # SELECT *: the columns are unknown here, so nothing is claimed
        labels = [i for i, p in enumerate(projections) if not _is_aggregate(p)]
        if not labels:
            problems.append(Problem("NO_CATEGORY", "The result has no label column to put on the chart axis."))
        # Flag a missing measure only when every column is known to be non-numeric.
        if all(_is_known_non_numeric(p, ctx) for p in projections):
            problems.append(Problem("NO_MEASURE", "The result has no numeric value to size the bars or slices."))

    elif contract.shape == SINGLE_VALUE:
        limit = select.args.get("limit")
        one_by_limit = limit is not None and str(getattr(limit.expression, "this", "")) == "1"
        all_aggregate = bool(select.expressions) and all(_is_aggregate(p) for p in select.expressions)
        if not ((all_aggregate and not has_group) or one_by_limit):
            problems.append(Problem("NOT_ONE_ROW", "The result is not guaranteed to be exactly one row."))
    return problems


# ==========================================================================
# Deterministic, meaning-preserving edits
# ==========================================================================

def apply_safe_fixes(select: exp.Select, contract: Contract, ctx: _Ctx) -> Tuple[exp.Select, List[str]]:
    """
    Edits that need no LLM: order a series by its period (row order only), and
    for a forecast, drop a LIMIT and filters that keep only today or later.
    """
    tree = select.copy()
    changes: List[str] = []
    if contract.shape != TIME_SERIES:
        return tree, changes

    if contract.forecast:
        if tree.args.get("limit") is not None or tree.args.get("offset") is not None:
            tree.set("limit", None)
            tree.set("offset", None)
            changes.append("Removed LIMIT/OFFSET so the forecast sees the full history.")
        where = tree.args.get("where")
        kept = [c for c in _conjuncts(where) if not _is_future_only(c)]
        if where is not None and len(kept) != len(_conjuncts(where)):
            dropped = [c.sql(dialect=ctx.read) for c in _conjuncts(where) if _is_future_only(c)]
            tree.set("where", exp.Where(this=exp.and_(*kept)) if kept else None)
            changes.append("Removed the future-only filter " + "; ".join(dropped)
                           + " (SQL returns past data; the forecast projects forward).")

    lay = _layout(tree, ctx)
    if len(lay.periods) == 1:
        index = lay.periods[0]
        order = tree.args.get("order")
        keys = list(order.expressions) if order else []
        first = keys[0] if keys else None
        if first is None or not _orders_by(tree, index, first) or first.args.get("desc"):
            rest = [k for k in keys if not _orders_by(tree, index, k)]
            # State each dialect's own NULL placement for ASC, so the generator
            # does not emulate a NULLS clause (MySQL/T-SQL have none).
            new_first = exp.Ordered(this=_order_ref(tree, index), desc=False,
                                    nulls_first=ctx.dialect != "postgres")
            tree.set("order", exp.Order(expressions=[new_first, *rest]))
            changes.append("Ordered the rows by the period, oldest first.")
    return tree, changes


# ==========================================================================
# Meaning preservation between the reference SQL and a reshaped candidate
# ==========================================================================

def _tables(select: exp.Select) -> set:
    return {t.name.lower() for t in select.find_all(exp.Table) if t.name}


def _joins(select: exp.Select, ctx: _Ctx) -> set:
    out = set()
    for j in select.find_all(exp.Join):
        side = (j.args.get("side") or "").upper()
        kind = (j.args.get("kind") or "").upper()
        on = _norm(j.args.get("on"), ctx)
        using = ",".join(sorted(_norm(u, ctx) for u in (j.args.get("using") or [])))
        out.add(f"{side} {kind} {j.this.name.lower() if j.this else ''} ON {on} USING {using}")
    return out


def _clause_set(select: exp.Select, key: str, ctx: _Ctx) -> set:
    return {_norm(c, ctx) for c in _conjuncts(select.args.get(key))}


def _dims(select: exp.Select, ctx: _Ctx) -> set:
    """Breakdown columns: grouped, non-aggregate, non-temporal projections."""
    if not select.args.get("group"):
        return set()
    return {_norm(_unalias(p), ctx) for p in select.expressions
            if not _is_aggregate(p) and not _is_temporalish(p, ctx)}


def _aggregates(select: exp.Select, ctx: _Ctx) -> List[exp.Expression]:
    found = []
    for p in select.expressions:
        agg = _unalias(p).find(exp.AggFunc)
        if agg is not None:
            found.append(agg)
    return found


def preservation_problems(reference: exp.Select, candidate: exp.Select, contract: Contract,
                          ctx: _Ctx) -> List[str]:
    """Ways the candidate changes what the reference SQL answers."""
    issues = []
    if _tables(candidate) != _tables(reference):
        issues.append(f"uses tables {sorted(_tables(candidate))} instead of {sorted(_tables(reference))}")
    if _joins(candidate, ctx) != _joins(reference, ctx):
        issues.append("changes the joins")
    for key, label in (("where", "WHERE"), ("having", "HAVING")):
        if _clause_set(candidate, key, ctx) != _clause_set(reference, key, ctx):
            issues.append(f"changes the {label} conditions")

    ref_aggs = {_norm(a, ctx) for a in _aggregates(reference, ctx)}
    if ref_aggs:
        for agg in _aggregates(candidate, ctx):
            if _norm(agg, ctx) not in ref_aggs:
                issues.append(f"measures {_norm(agg, ctx)} instead of {sorted(ref_aggs)}")
    else:
        projected = {c.name.lower() for p in reference.expressions for c in p.find_all(exp.Column)}
        for agg in _aggregates(candidate, ctx):
            used = {c.name.lower() for c in agg.find_all(exp.Column)}
            if used - projected:
                issues.append(f"aggregates columns {sorted(used - projected)} the reference did not select")

    ref_dims, cand_dims = _dims(reference, ctx), _dims(candidate, ctx)
    if contract.shape == CATEGORY:
        if not ref_dims <= cand_dims:
            issues.append("drops a breakdown column")
    elif cand_dims != ref_dims:
        issues.append(f"breaks the result down by {sorted(cand_dims)} instead of {sorted(ref_dims)}")
    return issues


# ==========================================================================
# LLM reshape prompt
# ==========================================================================

def _shape_instructions(contract: Contract, dialect: str) -> str:
    if contract.shape == TIME_SERIES:
        lines = [
            "Return one row per time period:",
            f"- Column 1: the period, named period, for example {_PERIOD_EXAMPLE.get(dialect, _PERIOD_EXAMPLE['sqlite'])}. "
            "Use months unless the question names another period (day, week, quarter, year). "
            "The period must keep the year: never group by the month number alone.",
            "- Column 2: one aggregated value named value. Keep the same aggregate the query already uses.",
            "- GROUP BY the period (and any breakdown column the query already groups by).",
            "- ORDER BY period ASC.",
        ]
        if contract.forecast:
            lines += ["- Return history only: past periods up to today, with no LIMIT. "
                      "A forecast is computed later from this history; do not filter for future dates."]
        return "\n".join(lines)
    if contract.shape == CATEGORY:
        return ("Return one label column (the category to show on the chart axis) and one numeric "
                "value per label, aggregated with GROUP BY the label when rows repeat.")
    return "Return exactly one row holding the single value the question asks for."


def build_reshape_prompt(nl_query: str, reference_sql: str, contract: Contract, problems: List[Problem],
                         schema_meta: str, dialect: str, injected_rules: Optional[str] = None) -> str:
    from prompts import get_dialect_display_name

    dialect_name = get_dialect_display_name(dialect)
    rules_block = ""
    if injected_rules and str(injected_rules).strip():
        rules_block = f"\n/* Injected Authorization & Security Rules:\n{injected_rules}\n*/\n"
    problem_lines = "\n".join(f"- {p.message}" for p in problems)
    return f"""Complete {dialect_name} query only with no explanation or markdown fences.

/* Given the following database schema:
{schema_meta}
*/{rules_block}

/* User Request: {nl_query} */

/* This query answers the request:
{reference_sql}
*/

/* Problems with its result shape:
{problem_lines}
*/

/* Rewrite the query so its result has this shape:
{_shape_instructions(contract, dialect)}
Keep exactly the same tables, joins and WHERE conditions: do not add, remove or change any filter.
Keep the same measured value. Change only the columns, grouping and ordering needed for the shape.
*/
SELECT"""


# ==========================================================================
# Orchestration
# ==========================================================================

def _parse(sql: str, ctx: _Ctx) -> Optional[exp.Select]:
    try:
        tree = sqlglot.parse_one(sql, read=ctx.read)
    except Exception:
        return None
    return tree if isinstance(tree, exp.Select) else None


def _render(tree: exp.Select, ctx: _Ctx) -> str:
    return tree.sql(dialect=ctx.read)


def enforce(
    nl_query: str,
    sql: str,
    classification: Optional[Dict[str, Any]],
    schema_meta: str,
    dialect: str,
    *,
    call_llm: Callable[..., Tuple[str, Dict[str, Any]]],
    validate: Callable[[str], Tuple[bool, str, str]],
    clean_sql: Callable[[str], str],
    injected_rules: Optional[str] = None,
    type_schema: Optional[str] = None,
    reference_valid: bool = True,
    max_attempts: int = 2,
    profiler=None,
) -> Tuple[str, Optional[Dict[str, Any]]]:
    """
    Return (sql, metadata). metadata is None when no contract applies, so a
    request without a classification behaves exactly as before.
    `validate(sql)` is the compiler dry run; `call_llm(prompt, ...)` the LLM.
    `schema_meta` goes into the reshape prompt; column types are read from
    `type_schema` (the full schema) when given.
    """
    contract = contract_from_classification(classification)
    if contract is None:
        return sql, None

    types_from = type_schema or schema_meta
    ctx = _Ctx(dialect=dialect or "sqlite",
               date_columns=_columns_of_type(types_from, _DATE_TYPES),
               numeric_columns=_columns_of_type(types_from, _NUMERIC_TYPES),
               all_columns=_columns_of_type(types_from, r"\w+"))
    meta: Dict[str, Any] = {
        "shape": contract.shape, "forecast": contract.forecast,
        "classification": {k: classification.get(k) for k in ("intent", "presentation_types", "prediction_needed")},
        "status": UNCHECKED, "method": None, "reference_sql": sql,
        "changes": [], "problems": [], "rejected": [], "attempts": 0, "tokens": 0,
    }
    if not reference_valid:
        meta["status"] = SKIPPED
        meta["problems"] = ["The generated SQL did not compile, so its result shape was not changed."]
        return sql, meta

    reference = _parse(sql, ctx)
    if reference is None:
        meta["problems"] = ["The SQL could not be analysed (parse error or a compound query such as UNION)."]
        return sql, meta

    problems = check_shape(reference, contract, ctx)
    if not problems:
        meta["status"] = MET
        return sql, meta

    if contract.shape == SINGLE_VALUE and reference.args.get("group"):
        # Collapsing a grouped answer to one value would change what it means.
        meta["status"] = NOT_MET
        meta["problems"] = [p.message for p in problems] + [
            "The query groups its rows; reducing it to one value would change its meaning."]
        return sql, meta

    # The reference used for preservation checks: the original with the safe
    # edits applied (for a forecast, without its future-only filter or LIMIT).
    fixed, changes = apply_safe_fixes(reference, contract, ctx)
    remaining = check_shape(fixed, contract, ctx)
    if not remaining:
        candidate = _render(fixed, ctx)
        ok, error, _ = validate(candidate)
        if ok:
            meta.update(status=RESHAPED, method="deterministic", changes=changes)
            return candidate, meta
        meta["rejected"].append({"sql": candidate, "reasons": [f"does not compile: {error}"]})

    base_for_llm = _render(fixed, ctx)
    last_problems = remaining or problems
    for attempt in range(1, max_attempts + 1):
        meta["attempts"] = attempt
        prompt = build_reshape_prompt(nl_query, base_for_llm, contract, last_problems, schema_meta,
                                      ctx.dialect, injected_rules)
        try:
            raw, stats = call_llm(prompt, retries=2, profiler=profiler)
        except Exception as error:  # the reference SQL still stands
            meta["rejected"].append({"sql": None, "reasons": [f"LLM call failed: {error}"]})
            break
        meta["tokens"] += (stats or {}).get("total_tokens", 0) if isinstance(stats, dict) else 0
        candidate_sql = clean_sql(raw)
        candidate = _parse(candidate_sql, ctx)
        if candidate is None:
            meta["rejected"].append({"sql": candidate_sql, "reasons": ["could not be parsed"]})
            continue
        candidate, cand_changes = apply_safe_fixes(candidate, contract, ctx)
        reasons = [p.message for p in check_shape(candidate, contract, ctx)]
        reasons += preservation_problems(fixed, candidate, contract, ctx)
        # Keep the LLM's own text unless a safe edit changed it.
        rendered = _render(candidate, ctx) if cand_changes else candidate_sql
        if not reasons:
            ok, error, _ = validate(rendered)
            if not ok:
                reasons.append(f"does not compile: {error}")
        if not reasons:
            meta.update(status=RESHAPED, method="llm",
                        changes=changes + ["Reshaped by the LLM and checked: same tables, joins, "
                                           "filters and measure as the reference SQL."])
            return rendered, meta
        meta["rejected"].append({"sql": rendered, "reasons": reasons})
        last_problems = [Problem("PREVIOUS_ATTEMPT", r) for r in reasons]

    meta["status"] = NOT_MET
    meta["problems"] = [p.message for p in problems]
    return sql, meta
