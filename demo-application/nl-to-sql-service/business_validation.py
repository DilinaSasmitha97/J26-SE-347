"""Conservative business checks on a parsed read draft. No database or model calls."""
import re
from datetime import date, timedelta
from collections import defaultdict

from sqlglot import exp
from resolved_entity import conjuncts
from generation_context import words

DAY = timedelta(days=1)
MONTH = re.compile(r"\b(?:last|previous)(?: complete)?(?: calendar)? month\b")
ROLLING = re.compile(r"\b(?:last|past|previous) (\d{1,4}) days?\b")


def _terms(mapping):
    for key, value in mapping.items():
        if isinstance(value, dict):
            yield from _terms(value)
        else:
            yield words(key), value


def _period(text, today):
    if MONTH.search(text):
        end = today.replace(day=1)
        yield (end - DAY).replace(day=1), end
    for count in ROLLING.findall(text):
        if int(count):
            yield today - DAY * (int(count) - 1), today + DAY
    if re.search(r"\byesterday\b", text):
        yield today - DAY, today
    if re.search(r"\btoday\b", text):
        yield today, today + DAY


def _bound(node, today):
    """Evaluate only known date constants, never arbitrary SQL."""
    node = node.unnest()
    if isinstance(node, exp.CurrentDate):
        return today
    if isinstance(node, exp.Literal) and node.is_string:
        return date.fromisoformat(node.this.removesuffix(" 00:00:00"))
    if isinstance(node, (exp.Date, exp.TsOrDsToDate, exp.TsOrDsToTimestamp)):
        return _bound(node.this, today)
    if isinstance(node, exp.TimeToStr) and node.text("format") == "%Y-%m-01":
        return _bound(node.this, today).replace(day=1)
    if isinstance(node, (exp.DateAdd, exp.DateSub, exp.Add, exp.Sub)):
        base = _bound(node.this, today)
        interval = node.expression
        if isinstance(interval, exp.Interval):
            amount, unit = interval.this, interval.text("unit")
        else:
            amount, unit = interval, node.text("unit")
        if isinstance(amount, exp.Literal) and amount.this.isdigit():
            n = int(amount.this) * (-1 if isinstance(node, (exp.DateSub, exp.Sub)) else 1)
            if unit.upper() == "DAY":
                return base + DAY * n
            if unit.upper() == "MONTH" and base.day == 1:
                year, month = divmod(base.year * 12 + base.month - 1 + n, 12)
                return date(year, month + 1, 1)
    raise ValueError("Unsupported date expression")


def _range(terms, column, today, date_only):
    lower, upper = [], []
    for term in terms:
        if not any(c.name.lower() == column for c in term.find_all(exp.Column)):
            continue
        if isinstance(term, exp.Between) and isinstance(term.this, exp.Column) and date_only:
            lower.append(_bound(term.args["low"], today))
            upper.append(_bound(term.args["high"], today) + DAY)
            continue
        if not isinstance(term, (exp.GT, exp.GTE, exp.LT, exp.LTE, exp.EQ)):
            raise ValueError
        col, value = term.left, term.right
        op = term.key
        if not isinstance(col, exp.Column) or col.name.lower() != column:
            col, value = value, col
            op = {"lt":"gt","gt":"lt","gte":"lte","lte":"gte","eq":"eq"}[op]
        if not isinstance(col, exp.Column) or col.name.lower() != column:
            raise ValueError
        bound = _bound(value, today)
        if not date_only and op not in {"gte","lt"}:
            raise ValueError
        if op in {"gt","gte","eq"}:
            lower.append(bound + DAY if op == "gt" else bound)
        if op in {"lt","lte","eq"}:
            upper.append(bound + DAY if op != "lt" else bound)
    return max(lower, default=None), min(upper, default=None)


# Date availability alone does not imply the user requested a calendar filter.
RELATIVE = re.compile(
    r"\b(today|yesterday|tomorrow|now|currently|recent(?:ly)?|ytd|mtd|qtd|"
    r"(?:this|previous|last|next|past|current|coming|within)(?:\s+(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve))?\s+"
    r"(?:(?:financial|fiscal|calendar|working|business|complete)\s+)*(?:day|week|month|quarter|year|hour)s?|"
    r"\d+\s+(?:day|week|month|year)s?\s+ago|age|tenure|years of service|to date)\b", re.I)


def _dates(text, definitions, context, columns, terms, report):
    if not context.get("current_date"):
        return
    today = date.fromisoformat(context["current_date"])
    periods = set()
    descriptions = [text]
    for key, value in definitions:
        if not isinstance(value, str):
            continue
        if key in {"last month","previous month"} and MONTH.search(text):
            if not list(_period(words(value), today)):
                report["skipped"].append("Review the custom calendar definition.")
                return
            descriptions[0] = MONTH.sub("", text)
        descriptions.append(words(value))
    for description in descriptions:
        periods.update(_period(description, today))
    if not periods:
        if any(RELATIVE.search(description) for description in descriptions):
            report["skipped"].append("No supported calendar window to verify.")
        return
    combined = " ".join(descriptions)
    if len(periods) != 1 or re.search(r"\b(?:excluding|before|outside|not|except|until|compare|versus|business days)\b", combined):
        report["skipped"].append("Review the requested date periods.")
        return
    start, end = periods.pop()
    dates = {name for name, types in columns.items() if any(
        re.match(r"date|timestamp|datetime", kind.lower()) for kind in types)}
    named = {name for name in dates if re.search(r"\b"+re.escape(words(name))+r"\b", combined)}
    hiring = re.search(r"\b(?:hire[ds]?|joined|joining|hiring)\b", combined)
    if not named and hiring:
        named = dates & {"hire_date","joining_date","date_joined"}
    if not named and not hiring and len(dates) == 1:
        named = dates
    if len(named) != 1 or len(columns[next(iter(named))]) != 1:
        report["skipped"].append("Could not identify one date field for the requested period.")
        return
    column = named.pop()
    try:
        actual = _range(terms, column, today, columns[column][0].lower() == "date")
    except (ValueError, OverflowError, AttributeError):
        report["skipped"].append(f"Review {column} against {start} through {end - DAY}.")
        return
    report["checked"].append(f"{column}: {start} through {end - DAY}")
    if actual != (start,end):
        report["errors"].append(f"Use {column} >= '{start}' AND {column} < '{end}' for the requested period.")


def _definition_filter(value, columns):
    # Only bind unambiguous, permitted columns. Treat definitions as data.
    if re.search(r"\b(?:not|except|exclude|excluding|without|or|and|never)\b", value, re.I):
        return None
    for name, kinds in columns.items():
        if len(kinds) != 1:
            continue
        pattern = r"\b" + re.escape(name).replace("_", "[ _]+") + r"(?:\s*=\s*|\s+(?:(?:is|equals)\s+)?)['\"]?([A-Za-z0-9_]+)['\"]?[.]?$"
        match = re.search(pattern, value, re.I)
        if match and (match[1].isupper() or "=" in value):
            return name, match[1]
    if re.fullmatch(r"(?:personal mobile|work phone|home phone|personal email)", words(value)):
        if len(columns.get("contact_type", [])) == 1:
            return "contact_type", words(value).upper().replace(" ", "_")
    return None


def check_business(query, question, context, catalog, report):
    text = words(question)
    definitions = list(_terms(context.get("business_context", {})))
    outputs = [item.unalias().unnest() for item in query.expressions]
    intent = re.match(r"^(?:(?:show|give|tell|calculate|get) (?:me )?)?(?:the )?(average|mean|sum|minimum|maximum)\b", text)
    if intent and not re.search(r"\b(?:and|or|median|rolling|moving)\b", text):
        expected = {"average":exp.Avg, "mean":exp.Avg, "sum":exp.Sum,
                    "minimum":exp.Min, "maximum":exp.Max}[intent[1]]
        if not any(item.find(exp.AggFunc) and not isinstance(item, exp.AggFunc) for item in outputs):
            report["checked"].append("Requested " + intent[1])
            if not any(isinstance(item,expected) for item in outputs):
                report["errors"].append(f"Return the requested {intent[1]} using {expected.key.upper()}.")
    if not catalog:
        return
    columns = defaultdict(list)
    for table in query.find_all(exp.Table):
        for col, kind in catalog.tables.get(table.name, {}).get("columns", {}).items():
            columns[col.lower()].append(kind)
    where = query.args.get("where")
    terms = list(conjuncts(where.this)) if where else []
    for join in query.args.get("joins", []):
        if join.args.get("on") and not join.side:
            terms.extend(conjuncts(join.args["on"]))
    _dates(text, definitions, context, columns, terms, report)
    bindings = defaultdict(set)
    for _, definition in definitions:
        if isinstance(definition, str):
            pair = _definition_filter(definition, columns)
            if pair:
                bindings[pair[0]].add(pair[1])
    for key, value in definitions:
        if isinstance(value, str) and (MONTH.search(words(value)) or ROLLING.search(words(value))):
            if not context.get("current_date"):
                report["skipped"].append("Dynamic date disabled for " + key + ".")
            continue
        binding = _definition_filter(value, columns) if isinstance(value, str) else None
        if not binding or re.search(r"\b(?:not|excluding|except|or|without)\b", text):
            report["skipped"].append("Review business definition: " + key[:80])
            continue
        name, expected = binding
        if len(bindings[name]) > 1 or any(
                join.side and join.args.get("on") and any(
                    col.name.lower() == name for col in join.args["on"].find_all(exp.Column))
                for join in query.args.get("joins", [])):
            report["skipped"].append("Review competing or outer join filters on " + name)
            continue
        found = set()
        for term in terms:
            if isinstance(term, exp.EQ):
                for col, literal in ((term.left,term.right),(term.right,term.left)):
                    if isinstance(col, exp.Column) and col.name.lower()==name and isinstance(literal, exp.Literal):
                        found.add(literal.this)
        if not found and any(
                c.name.lower()==name for t in terms for c in t.find_all(exp.Column)):
            report["skipped"].append("Review complex filter on " + name)
            continue
        report["checked"].append("Business filter: " + name)
        if found != {expected}:
            report["errors"].append(f"Apply the supplied business definition using {name} = '{expected}'.")
