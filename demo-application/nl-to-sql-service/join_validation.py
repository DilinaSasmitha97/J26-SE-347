"""Check flat SELECT joins against permitted schema keys, without reading rows."""
import re
from collections import defaultdict

from sqlglot import exp
from resolved_entity import conjuncts


def _links(left, right):
    """All declared mappings, oriented left to right, including self references."""
    for local, target, remote in left["meta"]["keys"]:
        if target.lower() == right["name"]:
            yield set(zip(local, remote))
    for local, target, remote in right["meta"]["keys"]:
        if target.lower() == left["name"]:
            yield set(zip(remote, local))


def _unique(table, columns):
    return any(key <= columns for key in table["meta"].get("unique", ()))


def _join_graph(query, catalog, report):
    schema = {name.lower(): data for name, data in catalog.tables.items()}
    aliases, edges = {}, defaultdict(set)
    source = query.args.get("from_")
    if not source:
        return None
    joins = query.args["joins"]
    for node in [source.this] + [j.this for j in joins]:
        alias = node.alias_or_name.lower()
        if not isinstance(node, exp.Table) or alias in aliases or node.name.lower() not in schema:
            report["skipped"].append("Join aliases could not be resolved against the permitted schema.")
            return None
        aliases[alias] = dict(name=node.name.lower(), meta=schema[node.name.lower()])

    prior = [source.this.alias_or_name.lower()]
    for join in joins:
        right = join.this.alias_or_name.lower()
        on = join.args.get("on")
        if not on:
            report["skipped"].append(f"Review the join to {right} without an explicit ON condition.")
            return None
        pairs = defaultdict(set)
        for term in conjuncts(on):
            if not isinstance(term, exp.EQ):
                continue
            a, b = term.left, term.right
            if not (isinstance(a, exp.Column) and isinstance(b, exp.Column)):
                continue
            if a.table.lower() == right:
                a, b = b, a
            if b.table.lower() == right and a.table.lower() in prior:
                pairs[a.table.lower()].add((a.name.lower(), b.name.lower()))

        alternatives = []
        connected = False
        for left, actual in pairs.items():
            for link in _links(aliases[left], aliases[right]):
                required = {(a.lower(), b.lower()) for a,b in link}
                if not required <= actual:
                    if actual & required:
                        alternatives.append(" AND ".join(f"{left}.{a} = {right}.{b}"
                                                         for a,b in sorted(required)))
                    continue
                connected = True
                # An arrow means each row at its origin can reach at most one
                # row at the destination. This is independent of SQL join order.
                if _unique(aliases[right], {b for a,b in actual}):
                    edges[left].add(right)
                if _unique(aliases[left], {a for a,b in actual}):
                    edges[right].add(left)
        if not connected:
            if alternatives and not on.find(exp.Or):
                options = " OR alternatively ".join(sorted(set(alternatives)))
                report["errors"].append(f"Incomplete join to {right}. Choose ONE complete relationship: {options}.")
                report["checked"].append(f"Join to {right}")
            else:
                report["skipped"].append(f"No complete declared relationship verified for {right}.")
            return None
        report["checked"].append(f"Join to {right}")
        prior.append(right)
    return aliases, edges


def _reachable(origin, edges):
    seen, todo = set(), [origin]
    while todo:
        item = todo.pop()
        if item not in seen:
            seen.add(item)
            todo.extend(edges[item])
    return seen


def _owners(expr, aliases):
    owners = set()
    for col in expr.find_all(exp.Column):
        if col.table:
            owners.add(col.table.lower())
        else:
            matches = [a for a,t in aliases.items() if col.name in t["meta"]["columns"]]
            if len(matches) != 1:
                return set()
            owners.update(matches)
    return owners


def _count_subject(question, aliases):
    # Match the noun before a qualifier such as "with bonuses". Never use
    # the first SQL table as a proxy for the subject of the question.
    text = " ".join(question.lower().split())
    match = re.search(r"\b(?:count|how many|number of)\s+(.+)", text)
    if not match:
        return None
    subject = re.split(r"\b(?:with|who|having|per|for|in|by|from|where|that|are|have|received)\b",
                       match[1])[0].strip(" ?.!")
    candidates = [a for a,t in aliases.items()
                  if re.search(r"\b" + re.escape(t["name"].replace("_"," ").removesuffix("s")) + r"s?$", subject)]
    return candidates[0] if len(candidates) == 1 else None


def _identity_columns(query, alias, aliases, agg):
    columns = {c.name.lower() for c in agg.this.expressions if isinstance(c, exp.Column)}
    where = query.args.get("where")
    if where:
        for term in conjuncts(where.this):
            if isinstance(term, exp.EQ):
                for col, value in [(term.left,term.right),(term.right,term.left)]:
                    if (isinstance(col, exp.Column) and isinstance(value, exp.Literal)
                            and _owners(col,aliases) == {alias}):
                        columns.add(col.name.lower())
    return columns


def check_joins(query, question, catalog, report):
    if not query.args.get("joins"):
        return
    if not catalog:
        report["skipped"].append("Join checks require live schema keys.")
        return
    graph = _join_graph(query, catalog, report)
    if not graph:
        return
    aliases, edges = graph
    group = query.args.get("group")
    grouped = defaultdict(set)
    if group:
        for col in group.expressions:
            if isinstance(col, exp.Column):
                for alias in _owners(col, aliases):
                    grouped[alias].add(col.name.lower())
    fixed = {a for a in aliases if _unique(aliases[a], grouped[a])}
    subject = _count_subject(question, aliases)
    for item in query.expressions:
        for agg in item.find_all(exp.Sum, exp.Avg, exp.Count):
            if agg.find_ancestor(exp.Window):
                report["skipped"].append("Review window aggregation separately.")
                continue
            count = isinstance(agg, exp.Count)
            distinct = isinstance(agg.this, exp.Distinct)
            owners = _owners(agg, aliases)
            if count and distinct:
                if subject and owners == {subject} and _unique(
                        aliases[subject], _identity_columns(query, subject, aliases, agg)):
                    report["checked"].append("Distinct entity count")
                elif subject and len(owners) == 1 and subject not in owners and all(
                        isinstance(c, exp.Column) for c in agg.this.expressions):
                    # A child FK can also identify its parent. Only flag a
                    # different unique row key when that side can repeat.
                    src = next(iter(owners))
                    if (src in aliases and src not in _reachable(subject, edges)
                            and _unique(aliases[src], _identity_columns(query, src, aliases, agg))):
                        report["checked"].append("Distinct entity count")
                        report["errors"].append(f"Count distinct keys of {subject}, not individual rows of {src}.")
                    else:
                        report["skipped"].append("Check that DISTINCT identifies the requested entity.")
                else:
                    report["skipped"].append("Check that DISTINCT identifies the requested entity.")
                continue
            if count and subject and not agg.find(exp.Case):
                owners = {subject}
            if len(owners) != 1 or not owners <= aliases.keys():
                report["skipped"].append(f"Review which rows {agg.key.upper()} should count or measure.")
                continue
            owner = next(iter(owners))
            if not all(t["meta"].get("unique") for t in aliases.values()):
                report["skipped"].append("Insufficient unique keys for aggregate checks.")
                continue
            reached = _reachable(owner, edges)
            for alias in fixed:
                reached.update(_reachable(alias, edges))
            extra = sorted(aliases.keys() - reached)
            label = f"{agg.key.upper()} on {owner}"
            if extra:
                reason = f"Joining {', '.join(extra)} can repeat rows of {owner} in {label}."
                if distinct or isinstance(agg, exp.Avg) or agg.find(exp.Case):
                    report["skipped"].append(reason + " Check the intended weighting.")
                    continue
                fix = ("Count distinct entity keys, not joined rows." if count else
                       "Aggregate each source row once. Do not use SUM(DISTINCT amount) to deduplicate rows.")
                report["errors"].append(reason + " " + fix)
            report["checked"].append(label)
