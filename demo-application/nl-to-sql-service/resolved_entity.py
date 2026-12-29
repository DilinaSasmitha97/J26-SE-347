"""Conservative check for the selected record, independent of tenant authorization."""
from sqlglot import exp, parse
from sqlglot.errors import SqlglotError
from pydantic import BaseModel, Field


class ResolvedEntity(BaseModel):
    table: str = Field(pattern=r"^[A-Za-z_][A-Za-z0-9_]{0,63}$")
    key: str = Field(pattern=r"^[A-Za-z_][A-Za-z0-9_]{0,63}$")
    id: int = Field(gt=0, strict=True)


def conjuncts(node):
    node = node.unnest()
    if isinstance(node, exp.And):
        yield from conjuncts(node.left)
        yield from conjuncts(node.right)
    else:
        yield node


def matches_entity(sql, entity, dialect="mysql"):
    """Require a top-level equality on the actual selected table or its alias."""
    if not entity:
        return True
    try:
        statements = parse(sql, read=dialect)
    except (SqlglotError, ValueError, RecursionError):
        return False
    if len(statements) != 1 or not isinstance(statements[0], exp.Select):
        return False
    query = statements[0]
    where = query.args.get("where")
    source = query.args.get("from_")
    if not where or not source or query.args.get("with_") or query.find(exp.Subquery):
        return False
    tables = [source.this] + [join.this for join in query.args.get("joins", [])]
    targets = [t for t in tables if isinstance(t, exp.Table) and t.name.lower() == entity["table"].lower()]
    if len(targets) != 1:
        return False
    alias = targets[0].alias_or_name.lower()
    for term in conjuncts(where.this):
        if not isinstance(term, exp.EQ):
            continue
        for col, value in ((term.left, term.right), (term.right, term.left)):
            if (isinstance(col, exp.Column) and col.name.lower() == entity["key"].lower()
                    and (col.table.lower() == alias or (not col.table and len(tables) == 1))
                    and isinstance(value, exp.Literal) and value.this == str(entity["id"])):
                return True
    return False
