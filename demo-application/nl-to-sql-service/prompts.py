"""
This file stores the prompt templates for the NL-to-SQL Engine 
using the Code Representation Prompt (CRP) strategy.
"""

def get_dialect_display_name(dialect: str = "sqlite") -> str:
    d = (dialect or "sqlite").lower().strip()
    if d in ["mssql", "sqlserver", "sql_server", "tsql"]:
        return "Microsoft SQL Server"
    elif d in ["sqlite", "sqlite3"]:
        return "SQLite"
    elif d in ["postgres", "postgresql"]:
        return "PostgreSQL"
    elif d in ["mysql"]:
        return "MySQL"
    return "SQL"

def generate_crp_prompt(
    schema_context: str, 
    user_request: str, 
    injected_rules: str = None, 
    dialect: str = "sqlite",
    value_groundings: str = None,
    join_paths: str = None,
    exemplars: str = None,
    context_block: str = "",
) -> str:
    """
    Constructs the exact string representation for the LLM based on Phase 1-4 rules.
    Combines strict formatting, SQL schema context in comment blocks, optional authorization/security 
    rules placeholder (reserved for Member 3 integration), dialect hint, entity value groundings,
    multi-hop join paths, dynamic few-shot exemplars, and the natural language request.
    """
    dialect_name = get_dialect_display_name(dialect)
    rules_block = ""
    if injected_rules and str(injected_rules).strip():
        rules_block = f"\n/* Injected Authorization & Security Rules:\n{injected_rules}\n*/\n"

    grounding_block = ""
    if value_groundings and str(value_groundings).strip():
        grounding_block = f"\n{value_groundings.strip()}\n"

    join_block = ""
    if join_paths and str(join_paths).strip():
        join_block = f"\n{join_paths.strip()}\n"

    exemplars_block = ""
    if exemplars and str(exemplars).strip():
        exemplars_block = f"\n{exemplars.strip()}\n"

    prompt = f"""Complete {dialect_name} query only and with no explanation.
-- Rule 1: Project ONLY the exact columns requested in the question. Do not include unrequested auxiliary counts or metrics in SELECT.

/* Given the following database schema:
{schema_context}
*/{rules_block}{context_block}{grounding_block}{join_block}{exemplars_block}

/* Answer the following: {user_request} */
SELECT"""

    return prompt


# Leading keywords the write prompt ends with; the model completes the statement.
WRITE_PROMPT_LEADS = {
    "UPDATE": "UPDATE",
    "DELETE": "DELETE FROM",
    "INSERT": "INSERT INTO",
}


def generate_write_prompt(
    schema_context: str,
    user_request: str,
    operation: str,
    injected_rules: str = None,
    dialect: str = "mysql",
    value_groundings: str = None,
    context_block: str = "",
) -> str:
    """
    Prompt for a data modification request (UPDATE / DELETE / INSERT).

    Kept apart from generate_crp_prompt so the read path is unchanged. The
    statement produced here is never executed by this service: the security
    gateway checks permissions, scopes it to the tenant, simulates it inside a
    rolled-back transaction and only runs it after a higher role approves.
    """
    operation = (operation or "").upper().strip()
    if operation not in WRITE_PROMPT_LEADS:
        raise ValueError(f"Unsupported write operation: {operation!r}")
    dialect_name = get_dialect_display_name(dialect)

    rules_block = ""
    if injected_rules and str(injected_rules).strip():
        rules_block = f"\n/* Injected Authorization & Security Rules:\n{injected_rules}\n*/\n"
    grounding_block = ""
    if value_groundings and str(value_groundings).strip():
        grounding_block = f"\n{value_groundings.strip()}\n"

    return f"""Complete a single {dialect_name} {operation} statement only and with no explanation.
-- Rule 1: Write exactly one {operation} statement that targets exactly one table. No JOINs, no subqueries, no INSERT ... SELECT.
-- Rule 2: UPDATE and DELETE must have a WHERE clause that matches only the rows the request identifies.
-- Rule 3: Use the literal values given in the request. Do not change columns the request does not mention.
-- Rule 4: Map business words to the real column names in the schema (for example "employee id" -> the employee primary key column).

/* Given the following database schema:
{schema_context}
*/{rules_block}{context_block}{grounding_block}

/* Perform the following data change: {user_request} */
{WRITE_PROMPT_LEADS[operation]}"""
