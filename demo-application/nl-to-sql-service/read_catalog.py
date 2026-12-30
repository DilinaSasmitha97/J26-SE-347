"""Request-local, permission-filtered schema for SELECT prompts and discovery."""
from collections import defaultdict, deque
from functools import lru_cache
import re
import sqlite3

HEADER = ("[table]\ntype:columns\nFK local_columns->table(remote_columns); "
          "omitted remote columns have the same names. Match all columns in order.\n")


def metadata(conn, dialect):
    cur = conn.cursor()
    try:
        if isinstance(conn, sqlite3.Connection):
            cur.execute("""SELECT m.name,c.name,c.type FROM sqlite_master m,
                        pragma_table_info(m.name) c WHERE m.type='table'
                        AND m.name NOT LIKE 'sqlite_%' ORDER BY m.name,c.cid""")
            columns = cur.fetchall()
            cur.execute("""SELECT m.name,f.id,f."from",f."table",f."to" FROM sqlite_master m,
                        pragma_foreign_key_list(m.name) f WHERE m.type='table'
                        ORDER BY m.name,f.id,f.seq""")
            return ('sqlite', tuple(columns), tuple(cur.fetchall()))
        if dialect == 'mysql':
            cur.execute("SELECT DATABASE(),CURRENT_USER(),@@hostname,@@port")
            identity = cur.fetchone()
            cur.execute("""SELECT TABLE_NAME,COLUMN_NAME,COLUMN_TYPE
                FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA=DATABASE()
                ORDER BY TABLE_NAME,ORDINAL_POSITION""")
            columns = cur.fetchall()
            cur.execute("""SELECT TABLE_NAME,CONSTRAINT_NAME,COLUMN_NAME,
                REFERENCED_TABLE_NAME,REFERENCED_COLUMN_NAME
                FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE
                WHERE TABLE_SCHEMA=DATABASE() AND REFERENCED_TABLE_SCHEMA=DATABASE()
                ORDER BY TABLE_NAME,CONSTRAINT_NAME,ORDINAL_POSITION""")
        else:
            cur.execute("SELECT DB_NAME(),CURRENT_USER,@@SERVERNAME")
            identity = cur.fetchone()
            cur.execute("""SELECT TABLE_NAME,COLUMN_NAME,DATA_TYPE FROM INFORMATION_SCHEMA.COLUMNS
                WHERE TABLE_SCHEMA='dbo' ORDER BY TABLE_NAME,ORDINAL_POSITION""")
            columns = cur.fetchall()
            cur.execute("""SELECT OBJECT_NAME(parent_object_id),constraint_object_id,
                COL_NAME(parent_object_id,parent_column_id),OBJECT_NAME(referenced_object_id),
                COL_NAME(referenced_object_id,referenced_column_id) FROM sys.foreign_key_columns
                WHERE OBJECT_SCHEMA_NAME(parent_object_id)='dbo'
                AND OBJECT_SCHEMA_NAME(referenced_object_id)='dbo'
                ORDER BY parent_object_id,constraint_object_id,constraint_column_id""")
        return (tuple(identity), tuple(map(tuple, columns)), tuple(map(tuple, cur.fetchall())))
    finally:
        cur.close()


def unique_indexes(conn, dialect):
    """Collect entire unique keys. Partial and expression indexes cannot prove uniqueness here."""
    cur = conn.cursor()
    try:
        if isinstance(conn, sqlite3.Connection):
            cur.execute("""SELECT m.name,'pk',c.name FROM sqlite_master m,
                pragma_table_info(m.name) c WHERE m.type='table' AND c.pk>0
                UNION ALL SELECT m.name,'idx:'||i.name,x.name FROM sqlite_master m,
                pragma_index_list(m.name) i,pragma_index_info(i.name) x
                WHERE m.type='table' AND i."unique"=1 AND i.partial=0""")
        elif dialect == 'mysql':
            cur.execute("""SELECT TABLE_NAME,INDEX_NAME,COLUMN_NAME FROM INFORMATION_SCHEMA.STATISTICS
                WHERE TABLE_SCHEMA=DATABASE() AND NON_UNIQUE=0""")
        else:
            cur.execute("""SELECT OBJECT_NAME(i.object_id),i.index_id,COL_NAME(i.object_id,c.column_id)
                FROM sys.indexes i JOIN sys.index_columns c
                ON i.object_id=c.object_id AND i.index_id=c.index_id
                WHERE OBJECT_SCHEMA_NAME(i.object_id)='dbo' AND i.is_unique=1
                AND i.has_filter=0 AND i.is_disabled=0 AND i.is_hypothetical=0 AND c.key_ordinal>0""")
        groups = defaultdict(set)
        for table, index, column in cur.fetchall():
            groups[table, index].add(column)
        return frozenset((table, frozenset(cols)) for (table, _), cols in groups.items() if None not in cols)
    finally:
        cur.close()


def assemble(identity, columns, keys, allowed, denied, unique=()):
    tables = {}
    for name, col, kind in columns:
        if allowed is not None and name.lower() not in allowed:
            continue
        if (name+'.'+col).lower() in denied or col.lower() in denied:
            continue
        tables.setdefault(name, {'columns': {}, 'keys': []})['columns'][col] = kind or 'untyped'
    grouped = defaultdict(list)
    for name, constraint, col, target, remote in keys:
        grouped[name, constraint, target].append((col,remote))
    for (name, _, target), pairs in grouped.items():
        if name in tables and target in tables and all(
            a in tables[name]['columns'] and b in tables[target]['columns'] for a,b in pairs
        ):
            tables[name]['keys'].append((tuple(a for a,b in pairs), target, tuple(b for a,b in pairs)))
    for table, key in unique or ():
        if table in tables and key <= tables[table]["columns"].keys():
            tables[table].setdefault("unique", set()).add(frozenset(c.lower() for c in key))
    if not tables:
        raise ValueError("No permitted schema is available for this connection.")
    return tables


# The exact metadata snapshot acts as the version. Cache rendered definitions
# by connection, version and grants, never database rows or per-question order.
@lru_cache(maxsize=12)
def cached_catalog(*snapshot):
    return Catalog(assemble(*snapshot))


def load(conn, dialect, allowed, denied, cache, enhanced=False):
    snapshot = (*metadata(conn,dialect),
                None if allowed is None else frozenset(v.lower() for v in allowed),
                frozenset(v.lower() for v in denied or []),
                unique_indexes(conn, dialect) if enhanced else None)
    if not cache:
        return Catalog(assemble(*snapshot)), "Bypassed"
    hits = cached_catalog.cache_info().hits
    result = cached_catalog(*snapshot)
    return result, "Hit" if cached_catalog.cache_info().hits > hits else "Miss"


def identifier(value):
    if re.fullmatch(r'\w+', value):
        return value
    return chr(96) + value.replace(chr(96),chr(96)*2) + chr(96)


def names(seq):
    return ','.join(map(identifier,seq))


class Catalog:
    def __init__(self, tables):
        self.tables = tables
        self.compact = {}
        self.ddl = {}
        for name, data in tables.items():
            groups = defaultdict(list)
            fields = []
            for col, kind in data['columns'].items():
                groups[kind].append(col)
                fields.append(f"{identifier(col)} {kind}")
            lines = [f"[{name}]"] + [f"{k}:{names(cols)}" for k,cols in groups.items()]
            for local,target,remote in data['keys']:
                suffix = '' if local == remote else f"({names(remote)})"
                lines.append(f"FK {names(local)}->{identifier(target)}{suffix}")
                fields.append(f"FOREIGN KEY ({names(local)}) REFERENCES {identifier(target)} ({names(remote)})")
            self.compact[name] = '\n'.join(lines)
            self.ddl[name] = f"CREATE TABLE {identifier(name)} (\n  " + ',\n  '.join(fields) + '\n);'

    def inspect_error(self, error, sql, missing):
        """Return only permitted columns for a failed reference, including aliases."""
        import sqlglot
        from sqlglot import exp
        aliases = {}
        try:
            for table in sqlglot.parse_one(sql, read="mysql").find_all(exp.Table):
                aliases[table.alias_or_name.lower()] = table.name.lower()
        except sqlglot.errors.SqlglotError:
            pass
        qualifier = re.search(r"(?:unknown column '|no such column: )(\w+)\.", error, re.I)
        terms = {s.lower() for s in missing}
        if qualifier:
            name = qualifier[1].lower()
            terms.add(aliases.get(name,name))
        matches = [self.compact[t] for t in self.tables if t.lower() in terms]
        if not matches:
            matches = [self.compact[t] for t, data in self.tables.items()
                       if any(c.lower() in terms for c in data['columns'])]
        return matches[:3]

    def relationship_paths(self, question, anchors):
        """Connect named tables through intact foreign keys including composite keys."""
        words = set(re.findall(r"\w+", question.lower()))
        terminals = [t for t in self.tables if t in anchors or
                     t.lower() in words or t.lower().removesuffix("s") in words]
        if len(terminals) < 2:
            return set(), ""
        graph = defaultdict(list)
        for name, data in self.tables.items():
            for local, target, remote in data["keys"]:
                if name == target:
                    continue
                condition = " AND ".join(f"{name}.{a} = {target}.{b}" for a,b in zip(local,remote))
                graph[name].append((target,condition))
                graph[target].append((name,condition))
        connected = {terminals[0]}
        paths = []
        for goal in terminals[1:6]:
            queue = deque([(goal, [])])
            visited = {goal}
            while queue:
                node, path = queue.popleft()
                if node in connected:
                    connected.update(t for t,_ in path)
                    paths.extend(cond for _,cond in path)
                    break
                for nxt, cond in graph[node]:
                    if nxt not in visited:
                        visited.add(nxt)
                        queue.append((nxt,path+[(node,cond)]))
        return connected, ("/* Foreign keys: " + "; ".join(paths) + " */" if paths else "")

    def render(self, selected, compress):
        source = self.compact if compress else self.ddl
        return (HEADER if compress else '') + '\n'.join(source[t] for t in selected)
