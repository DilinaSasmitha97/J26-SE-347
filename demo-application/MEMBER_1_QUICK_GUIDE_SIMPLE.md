# 🧠 Member 1 Quick Guide: Simple Concepts, Keywords & I/O
**Project:** Secure Multi-Tenant Natural Language Interface for Database Querying (J26-SE-347)  
**Lead Component:** Member 1 (Sasmitha A W D - IT23143418)  
**Component Title:** Schema-Aware NL-to-SQL Translation Engine  
**Port:** `:8000` | **Directory:** `demo-application/nl-to-sql-service/`  

---

## ⚡ 1. The 30-Second Elevator Pitch

> *"My component is the **translation brain** of the system.  
> It takes a user's natural language question and safely converts it into accurate, dialect-specific SQL.  
> To do this reliably on huge enterprise databases (100+ tables), it cuts out 80% of unused schema tables, matches question words to actual database values, finds hidden multi-hop join paths, and runs a zero-risk compiler dry-run (`EXPLAIN`) so the LLM can catch and fix its own syntax mistakes before returning the query."*

---

## 🔑 2. The 10 Essential Keywords for Member 1

Examiners will listen for these exact terms. Here is what they mean in plain English:

1. **Schema Pruning (Task 1):**  
   Automatically dropping irrelevant tables and columns from a huge database schema (e.g. 100 tables $\to$ 3 tables) so the prompt stays small, cheap, and hallucination-free.
2. **Contextual Entity & Value Grounding (Task 4A):**  
   Connecting words in the user's question (e.g. *"Engineering"*) to the exact database column and value (`departments.name = 'Engineering'`) so the LLM doesn't guess the wrong column.
3. **Multi-Hop Steiner Bridge (Task 4B):**  
   Using graph algorithms to find intermediate connector tables (e.g. joining `Employees` to `Projects` via `Employee_Projects`) when there is no direct foreign key.
4. **Lexical Intent Edge Weighting:**  
   Resolving competing foreign keys (e.g., choosing between `DestAirport` and `SourceAirport`) by checking which column name matches words in the user's question.
5. **Negation Intent Guarding:**  
   Spotting negative words (*"without"*, *"never"*, *"except"*) so the system doesn't accidentally force an `INNER JOIN` when an anti-join (`LEFT JOIN ... WHERE ... IS NULL`) is needed.
6. **Dynamic Few-Shot Exemplars (Task 2.5 - DAIL-SQL):**  
   Using fast local TF-IDF math ($<3\text{ms}$) to find the 2 most similar example questions from the Spider training dataset to guide the LLM.
7. **Code Representation Prompting (CRP v2):**  
   Formatting prompts like a real SQL code file wrapped in SQL comment blocks (`/* ... */`), rather than a conversational chat.
8. **`SELECT` Priming:**  
   Ending the prompt text with the word `SELECT`. This forces the LLM to complete only the SQL query without chatty filler like *"Sure! Here is your SQL query:"*.
9. **Compiler Dry-Run / Zero-Execution Validation (Task 3):**  
   Testing the generated query with `EXPLAIN` without executing it or touching real data. If the database engine returns a syntax error, the LLM self-heals.
10. **Rapid Cached Schema Expansion Fallback:**  
    If Task 1 accidentally prunes a table that was actually needed, the compiler dry-run catches the error, finds the table in the local DDL cache in $<1\text{ms}$, and injects it into the fix-it prompt.

---

## 📦 3. Inputs & Outputs (The Clean Contract)

### What goes in? (Inputs to `POST /api/v1/translate`)
```json
{
  "user_query": "Show the first name, last name and department of active employees",
  "db_id": "default",
  "injected_rules": "STRICT CONSTRAINT: Filter by tenant_id = 101"
}
```
* `user_query`: The user's question in plain English.
* `db_id`: `"default"` (for Multi-Tenant HR) or `"nemsuerp"` (for SQL Server ERP).
* `injected_rules`: Optional tenant security rules passed from Member 3 or Gateway.

### What comes out? (Outputs from `POST /api/v1/translate`)
```json
{
  "status": "SUCCESS",
  "predicted_sql": "SELECT T1.first_name, T1.last_name, T2.name AS department_name FROM employees AS T1 JOIN departments AS T2 ON T1.department_id = T2.id WHERE T1.is_active = 1;",
  "metadata": {
    "prompt_tokens": 1240,
    "completion_tokens": 38,
    "total_tokens": 1278,
    "execution_time_ms": 1150.2,
    "refinement_attempts": 0,
    "healed": false,
    "is_valid": true
  }
}
```
* `predicted_sql`: Syntactically valid, schema-grounded SQL query.
* `metadata`: Token consumption, latency, and whether compiler self-healing was needed.

---

## 🛠️ 4. The 4 Core Tasks Explained Simply

Member 1's work is divided into 4 major scientific tasks:

```
[ User Question ]
       │
       ├─► Task 4A: Entity Grounding ───► Finds 'Engineering' = departments.name
       │
       ├─► Task 4B: Steiner Joins ──────► Finds Employee_Projects bridge table
       │
       ├─► Task 1: Schema Pruning ──────► Cuts 100 tables down to 3 relevant tables
       │
       ├─► Task 2.5: Exemplars ────────► Grabs 2 similar Spider examples (<3ms)
       │
       ▼
[ CRP v2 Prompt ] ──► [ LLM Generation ] ──► [ Task 3: Compiler Dry-Run (EXPLAIN) ]
                                                           │
                                                           └──► Passes? Return SQL!
                                                           └──► Fails? Self-heal & retry!
```

---

### ✂️ Task 1: Minimal-Context Schema Pruning (`schema_extractor.py`)
* **What it does:** Reduces a huge database schema down to only the few tables needed for this specific question.
* **Why it matters:** Feeding 100+ tables into an LLM causes severe hallucinations, exceeds token limits, and costs money.
* **How it works:**
  1. Scores each table using exact keyword matches.
  2. Runs a super-fast, pure-Python N-gram cosine similarity ($<1\text{ms}$) comparing question words to column names.
  3. Automatically protects tables found by Entity Grounding and Multi-Hop Joins.
  4. Expands foreign keys by 1 hop so join partners are never left behind.
* **Input:** Full 100-table DDL schema + Question.
* **Output:** Clean 3-to-5 table pruned DDL ($70\text{–}85\%$ token reduction).

---

### 🎯 Task 4A: Contextual Entity & Value Grounding (`entity_resolver.py`)
* **What it does:** Matches words in the user's question to actual database cell values and columns.
* **Why it matters:** If the user asks for *"employees in Colombo"*, the LLM doesn't know if *"Colombo"* is in `city`, `branch_name`, or `work_location`.
* **How it works:**
  1. Extracts proper nouns, quoted strings, and abbreviations (*"active"* $\to$ `'1'`).
  2. Checks a fast in-memory index of text columns.
  3. If needed, runs a lightning-fast database check (`SELECT col WHERE col = ? LIMIT 1`).
  4. Injects explicit hints into the prompt: `-- Value Grounding: Use 'Colombo' for offices.city`.
* **Input:** Question text.
* **Output:** Exact column grounding hints + Protected table names.

---

### 🌉 Task 4B: Steiner Tree Relational Bridges (`relationship_mapper.py`)
* **What it does:** Connects distant tables across complex database relationships.
* **Why it matters:** If a question needs `Employees` and `Projects`, they don't share a direct foreign key. They connect through `Employee_Projects`. Without this task, the join breaks.
* **How it works:**
  1. Builds a graph of all database tables and foreign key edges.
  2. Runs Breadth-First Search (BFS) to find the shortest bridge path between tables.
  3. Uses **Lexical Intent Edge Weighting** to pick the right foreign key when multiple exist (e.g. `DestAirport` vs `SourceAirport`).
  4. Checks for negative words (*"without"*, *"no"*) so it doesn't force an `INNER JOIN` when an anti-join is needed.
* **Input:** Target tables + Foreign keys.
* **Output:** Bridge tables to protect + exact join hints (`ON tableA.id = tableB.fk_id`).

---

### 🩺 Task 3: Compiler Dry-Run & Self-Correction Loop (`refinement_loop.py`)
* **What it does:** Tests the generated SQL against the database compiler without running it, and tells the LLM to fix any syntax errors.
* **Why it matters:** LLMs occasionally make typos, invent columns, or forget `GROUP BY`. This catches mistakes before anyone executes the query.
* **How it works:**
  1. Runs `EXPLAIN <sql>` on SQLite/MySQL, or `SET NOEXEC ON` on SQL Server.
  2. Because it uses `EXPLAIN`, **zero data is read, locked, or changed**.
  3. If the compiler returns an error (e.g., *"Unknown column 'salary'"*):
     - It categorizes the error (Schema Linking, Syntax, or Aggregation).
     - If a column was missing, it grabs that table's DDL from the local cache in $<1\text{ms}$.
     - It feeds the compiler error back into the LLM and asks for a corrected version (up to 2 retries).
* **Input:** Generated SQL query + Database connection.
* **Output:** Validated SQL + `healed: true/false` status.

---

## 📝 5. Prompt Engineering: The Power of CRP v2

The prompt sent to the LLM looks like this:

```sql
Complete MySQL query only and with no explanation.
-- Rule 1: Project ONLY the exact columns requested in the question.

/* Given the following database schema:
CREATE TABLE employees (id INT, first_name VARCHAR(50), department_id INT);
CREATE TABLE departments (id INT, name VARCHAR(50));
*/

/* Injected Authorization & Security Rules:
STRICT CONSTRAINT: Filter by tenant_id = 101.
*/

-- Value Grounding: Use 'Sales' for departments.name
-- Discovered Join Paths: employees.department_id = departments.id

/* Similar Examples:
-- Q: Which employees are in Finance?
SELECT first_name FROM employees JOIN departments ON employees.department_id = departments.id WHERE departments.name = 'Finance';
*/

/* Answer the following: Show employees in Sales department */
SELECT
```

### Why end the prompt with `SELECT`?
By putting `SELECT` at the very end of the prompt, the LLM is primed to immediately output column names (`first_name, last_name...`). It completely prevents the LLM from writing conversational junk like:  
❌ *"Here is the SQL query you asked for:"*  
❌ *"\`\`\`sql SELECT ... \`\`\`"*

---

## 📂 6. Member 1 Code File Quick Reference

| File Name | Key Function | What it does in 5 words |
|---|---|---|
| [`api.py`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/nl-to-sql-service/api.py) | `translate_query()` | The FastAPI `/api/v1/translate` endpoint |
| [`main.py`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/nl-to-sql-service/main.py) | `translate()` | Orchestrates all 4 tasks |
| [`schema_extractor.py`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/nl-to-sql-service/schema_extractor.py) | `extract_minimal_schema()` | Prunes 80% of tables (Task 1) |
| [`entity_resolver.py`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/nl-to-sql-service/entity_resolver.py) | `resolve_grounded_entities()` | Matches words to cell values (Task 4A) |
| [`relationship_mapper.py`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/nl-to-sql-service/relationship_mapper.py) | `resolve_multi_hop_bridges()` | Finds join bridge tables (Task 4B) |
| [`exemplar_selector.py`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/nl-to-sql-service/exemplar_selector.py) | `retrieve()` | Gets 2 Spider examples in $<3\text{ms}$ (Task 2.5) |
| [`prompts.py`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/nl-to-sql-service/prompts.py) | `generate_crp_prompt()` | Builds the CRP v2 prompt |
| [`refinement_loop.py`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/nl-to-sql-service/refinement_loop.py) | `execute_refinement_loop()` | Runs `EXPLAIN` and self-heals (Task 3) |
| [`database.py`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/nl-to-sql-service/database.py) | `get_cached_or_live_schema()` | In-memory schema cache |

---

## 🎯 7. Top 7 Viva Questions for Member 1 (Spoken Answers)

When the examiner looks at you and asks:

1. **"What is your individual contribution to the team?"**  
   👉 *"I built the Schema-Aware NL-to-SQL Translation Engine (Member 1). I handle minimal schema pruning to drop token bloat, contextual entity grounding to match cell values, multi-hop relationship mapping, CRP v2 prompt engineering, and compiler dry-run self-correction."*

2. **"Why did you build your own cosine similarity instead of using OpenAI embeddings?"**  
   👉 *"Remote vector embeddings add 300 to 500 milliseconds of network latency and cost money per call. My pure-Python N-gram cosine similarity runs on the local CPU in less than 1 millisecond with zero external dependencies."*

3. **"How does your compiler dry-run work without modifying data?"**  
   👉 *"We run `EXPLAIN <sql>` in SQLite and MySQL, and `SET NOEXEC ON` in SQL Server. The database compiler parses the syntax and checks column names against the catalog, but zero rows are read, locked, or updated."*

4. **"What happens if Schema Pruning accidentally removes a table that was needed?"**  
   👉 *"Our Rapid Cached Schema Expansion handles it. The `EXPLAIN` dry-run catches the missing column error, my code searches our local schema cache in under 1 millisecond, finds which table owns that column, and adds that table's DDL to the self-healing prompt."*

5. **"What is Multi-Hop Steiner Bridge Resolution?"**  
   👉 *"When a user asks a question that requires joining two tables that don't have a direct foreign key, my code uses a Breadth-First Search over the database relational graph to find the intermediate junction table so the query doesn't fail."*

6. **"Why do you prime the prompt with the word `SELECT`?"**  
   👉 *"Because it stops conversational filler. If an LLM sees a prompt ending in `SELECT`, its next token must be the column list. It cannot say 'Here is your SQL query' or put markdown backticks."*

7. **"What foundation model do you use for research control?"**  
   👉 *"Our scientific benchmark baseline is standardized on `Qwen/Qwen-2.5-Coder-32B-Instruct` via OpenRouter. For fast real-time demonstrations, our engine also supports Groq and Cerebras."*
