"""Read-only checks against the question and gateway-confirmed label evidence.

No SQL is executed here. Unknown shapes are reported separately from provable
mismatches so the repair loop never guesses a different business value.
"""
import re
from join_validation import check_joins
from business_validation import check_business
from collections import defaultdict
from sqlglot import exp, parse
from sqlglot.errors import SqlglotError

COUNT = re.compile(r"^(?:please )?(?:(?:show|give|tell) (?:me )?)?(?:how many\b|count\b|(?:the )?(?:total )?number of\b)")
GROUPED = re.compile(r"\b(by|per|each|every|grouped|breakdown|distribution|alongside|along with|also|plus|and show)\b")


def _field_names(question, catalog):
    """Only infer explicitly named schema columns in the requested projection."""
    if not catalog:
        return set()
    request = re.match(r"^(?:please )?(?:show|give|list|return|display|get|select)\s+(?:me\s+)?(.+)", question)
    if not request:
        return set()
    prefix = re.split(r"\b(?:of|for|from|where|whose|in|with|having|when|by|who)\b", request[1])[0]
    return _named_columns(prefix, catalog)


def _named_columns(prefix, catalog):
    fields = set()
    for meta in catalog.tables.values():
        for column in meta["columns"]:
            name = column.lower()
            if "_" not in name:
                continue
            words = re.escape(name).replace("_", "[ _]+")
            if re.search(r"\b" + words + r"s?\b", prefix):
                fields.add(name)
    return fields


def _values(node, matches_column):
    """Return (required alternatives, unsupported) for a single column."""
    node = node.unnest()
    if isinstance(node, (exp.And, exp.Or)):
        a, unknown_a = _values(node.left, matches_column)
        b, unknown_b = _values(node.right, matches_column)
        if isinstance(node, exp.Or):
            if a is None or b is None:
                return None, unknown_a or unknown_b
            return a | b, unknown_a or unknown_b
        if a is None or b is None:
            return a if b is None else b, unknown_a or unknown_b
        return a & b, unknown_a or unknown_b
    if isinstance(node, exp.EQ):
        for col, value in ((node.left, node.right), (node.right, node.left)):
            if matches_column(col) and isinstance(value, exp.Literal) and value.is_string:
                return {value.this}, False
    if isinstance(node, exp.In) and matches_column(node.this) and node.expressions:
        if all(isinstance(v, exp.Literal) and v.is_string for v in node.expressions):
            return {v.this for v in node.expressions}, False
    if isinstance(node, (exp.NEQ, exp.Not)):
        return None, False
    return None, any(matches_column(c) for c in node.find_all(exp.Column))


def _check_label(query, catalog, table, column, expected):
    joins = query.args.get("joins", [])
    source = query.args.get("from_")
    tables = ([source.this] if source else []) + [j.this for j in joins]
    aliases = [t.alias_or_name.lower() for t in tables if t.name.lower() == table.lower()]
    if not table:
        # Without a field binding, a literal on another column proves nothing.
        return None
    if len(aliases) > 1:
        return None
    if not aliases:
        return False
    owners = [t for t in tables if column in catalog.tables.get(t.name, {}).get("columns", {})]

    def matches(col):
        if not isinstance(col, exp.Column):
            return False
        if col.name.lower() != column.lower():
            return False
        return col.table.lower() in aliases if col.table else len(tables) == 1 or len(owners) == 1

    where = query.args.get("where")
    clauses = [where.this] if where else []
    clauses.extend(j.args["on"] for j in joins if not j.side and j.args.get("on"))
    found, unknown = None, False
    for clause in clauses:
        values, unsure = _values(clause, matches)
        unknown |= unsure
        if values is not None:
            found = values if found is None else found & values
    if found is None and unknown:
        return None
    return found == expected


def check_sql(sql, question, labels, catalog, dialect, context=None):
    errors, skipped, checked = [], [], []
    result = {"errors": errors, "skipped": skipped, "checked": checked}
    try:
        statements = parse(sql, read="tsql" if dialect == "mssql" else dialect)
        query = statements[0] if len(statements) == 1 else None
        if (not isinstance(query, exp.Select) or query.args.get("with_")
                or len(list(query.find_all(exp.Select))) != 1 or query.find(exp.Subquery)):
            skipped.append("Only a single flat SELECT is supported.")
        else:
            _check_select(query, question, labels, catalog, errors, skipped, checked, context)
            check_joins(query, question, catalog, result)
            check_business(query, question, context or {}, catalog, result)
    except (SqlglotError, ValueError, RecursionError):
        skipped.append("Could not inspect this SQL structure.")
    result["status"] = ("Mismatch" if errors else "Partial" if checked and skipped else
                        "Passed" if checked else "Not checked")
    return result


def _employee_phone(query, outputs, catalog):
    # Only accept the confirmed employee's contact value with a required
    # phone-type predicate. An email or unfiltered contact is not a phone.
    tables = [t for t in query.find_all(exp.Table) if t.name.lower() == "employee_contacts"]
    if len(tables) != 1:
        return False
    alias = tables[0].alias_or_name.lower()
    def owns(col, name):
        if not isinstance(col, exp.Column) or col.name.lower() != name:
            return False
        if col.table:
            return col.table.lower() == alias
        return sum(name in catalog.tables.get(t.name.lower(), {}).get("columns", {})
                   for t in query.find_all(exp.Table)) == 1
    if not any(owns(col, "contact_value") for col in outputs):
        return False
    clauses = [query.args["where"].this] if query.args.get("where") else []
    clauses.extend(j.args["on"] for j in query.args.get("joins", []) if j.args.get("on") and not j.side)
    for clause in clauses:
        values, _ = _values(clause, lambda col: owns(col, "contact_type"))
        if values and values <= {"WORK_PHONE", "HOME_PHONE", "PERSONAL_MOBILE"}:
            return True
    return False


def _check_select(query, question, labels, catalog, errors, skipped, checked, context=None):
    text = " ".join(question.lower().strip(" ?.!").split())
    outputs = [item.unalias().unnest() for item in query.expressions]
    counts = [item for item in outputs if isinstance(item, exp.Count)]
    projected = {c.name.lower() for item in outputs for c in item.find_all(exp.Column)}
    if COUNT.search(text):
        checked.append("Count output")
        if not counts:
            errors.append("Return the requested count using COUNT.")
        elif not GROUPED.search(text) and not re.search(r"\b(and|or)\b|,", text):
            if len(outputs) != 1 or query.args.get("group"):
                errors.append("Return one overall count without extra columns or GROUP BY.")
        split = re.search(r"\b(?:by|per|for each) (.+)$", text)
        if split and catalog:
            grouping = _named_columns(re.split(r"\b(?:where|with|for|during)\b", split[1])[0], catalog)
            if grouping:
                checked.append("Requested grouping fields")
                if not grouping.issubset(projected) or not query.args.get("group"):
                    errors.append("Show separate counts grouped by " + ", ".join(sorted(grouping)) + ".")
    else:
        requested = _field_names(text, catalog)
        contact_fields = catalog.tables.get("employee_contacts", {}).get("columns", {}) if catalog else {}
        if ({"contact_value", "contact_type"} <= set(contact_fields)
                and ((context or {}).get("resolved_entity") or {}).get("table") == "employees"
                and re.search(r"\bphone numbers?\b", text)):
            requested.discard("phone_number")
            requested.add("contact_value")
            if not _employee_phone(query, outputs, catalog):
                errors.append("Return employee_contacts.contact_value restricted to the requested phone contact types.")
        if requested:
            checked.append("Requested fields")
            if re.search(r"\bonly\b", text) and projected - requested:
                errors.append("Remove extra output fields beyond the explicitly requested columns.")
            if any(item.is_star for item in outputs):
                errors.append("Project the requested fields explicitly instead of SELECT *.")
            missing = requested - projected
            if missing:
                errors.append("Include requested output fields: " + ", ".join(sorted(missing)) + ".")
        elif re.match(r"^(list|show|give me|display)\b", text) and not re.search(
                r"\b(counts?|how many|number of|totals?|summary|breakdown|distribution)\b", text):
            checked.append("Detail output")
            if counts and len(counts) == len(outputs):
                errors.append("Return the requested details instead of only a count.")

    grouped = defaultdict(set)
    for _, table, column, value in labels:
        grouped[table or "", column or ""].add(value)
    for (table, column), expected in grouped.items():
        field = f"{table}.{column}" if table else "kept literal"
        if re.search(r"\b(except|excluding|exclude|not|without|contains|starts with|ends with)\b", text):
            skipped.append(f"Review the non-equality filter for {field}.")
            continue
        ok = _check_label(query, catalog, table, column, expected)
        if ok is None:
            skipped.append(f"Could not verify the filter for {field}.")
        else:
            checked.append("Filter " + field)
            if not ok:
                errors.append(f"Use the resolved literal(s) for {field} in a required equality or IN filter.")
