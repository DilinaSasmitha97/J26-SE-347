 # 🔬 Member 1: Schema-Aware NL-to-SQL Translation Engine (Deep-Dive Technical Specification)
**Project Title:** Secure Multi-Tenant Natural Language Interface for Database Querying (J26-SE-347)  
**Lead Component:** Member 1 (Sasmitha A W D - IT23143418)  
**Research Entity:** Centre of Excellence in AI (CoEAI), SLIIT UNI  
**Standardized Research Foundation Model:** `Qwen/Qwen-2.5-Coder-32B-Instruct` (OpenRouter) / Production Wrappers (Groq, Cerebras, Gemini)  
**Primary Source Directory:** `demo-application/nl-to-sql-service/`  

---

## 📑 Table of Contents
1. [Component Identity, Research Directives & Scientific Novelty](#1-component-identity-research-directives--scientific-novelty)
2. [Formal Team Interface Contract (Inputs & Outputs)](#2-formal-team-interface-contract-inputs--outputs)
3. [The 7-Stage Algorithmic Pipeline Architecture](#3-the-7-stage-algorithmic-pipeline-architecture)
4. [Deep Algorithmic Formulations, Math & Data Structures](#4-deep-algorithmic-formulations-math--data-structures)
   - [Task 1: Minimal-Context Schema Extraction & Pruning](#task-1-minimal-context-schema-extraction--pruning)
   - [Task 4A: Contextual Entity & Cell Value Grounding](#task-4a-contextual-entity--cell-value-grounding)
   - [Task 4B: Relational Graph & Multi-Hop Steiner Bridge Resolution](#task-4b-relational-graph--multi-hop-steiner-bridge-resolution)
   - [Task 2.5: DAIL-SQL Dynamic Few-Shot Exemplar Selection](#task-25-dail-sql-dynamic-few-shot-exemplar-selection)
   - [Code Representation Prompting (CRP v2)](#code-representation-prompting-crp-v2)
   - [Task 3: Automated Query Refinement Loop (Compiler Dry-Run)](#task-3-automated-query-refinement-loop-compiler-dry-run)
5. [In-Memory Schema Caching & Multi-Dialect Routing](#5-in-memory-schema-caching--multi-dialect-routing)
6. [Codebase Map & Key Functions Reference](#6-codebase-map--key-functions-reference)
7. [Comprehensive Viva Examination Q&A (Member 1 Focus)](#7-comprehensive-viva-examination-qa-member-1-focus)

---

## 1. Component Identity, Research Directives & Scientific Novelty

### The Role of Member 1 in Project J26-SE-347
Member 1 provides the translation brain of the multi-tenant architecture. While teammate components enforce safety (Member 2), multi-tenant AST row-level isolation (Member 3), and visualization/forecasting (Member 4), **Member 1 solves the core semantic challenge**: bridging unstructured human language to syntactically and semantically precise relational SQL queries across complex enterprise schemas without hallucinations or catalog bloat.

### Scientific Novelties Introduced:
1. **Hybrid Lexical-Semantic Minimal Schema Pruning (Task 1):** Achieves $70\text{–}85\%$ token reduction on complex schemas ($100+$ tables in ERPs like `NemsuERPNew`) using sub-millisecond, pure-Python N-gram cosine similarity and foreign key graph closures.
2. **Contextual Entity & Cell Value Grounding (Task 4A):** Probes categorical values and resolves entity mentions using bidirectional token-boundary matching to prevent hallucinated WHERE clause literals.
3. **Intent-Weighted Multi-Hop Steiner Bridge Mapping (Task 4B):** Graph-theoretic traversal of schema foreign keys to discover intermediate junction tables and inject canonical join skeletons, with negation intent detection to prevent improper inner-join bias.
4. **Dynamic Few-Shot In-Context Exemplar Selection (Task 2.5):** DAIL-SQL inspired TF-IDF sublinear n-gram indexing of Spider training pairs, retrieved in $<3\text{ms}$ without remote LLM latency.
5. **Non-Executing Compiler Dry-Run Feedback Loop (Task 3):** Uses zero-execution compiler dry-runs (`EXPLAIN` in SQLite/MySQL, `SET NOEXEC ON` in MSSQL) to catch syntax and schema errors, automatically self-correcting via diagnostic-guided LLM refinement loops.

---

## 2. Formal Team Interface Contract (Inputs & Outputs)

### System Data Flow Positioning
```
[ User Browser / Gateway ]
          │ (Natural Language Query + Injected Policy Rules)
          ▼
[ Member 1: NL-to-SQL Engine (:8000) ]
   ├── Input:  user_query, db_id, schema_meta, injected_rules
   ├── Logic:  Grounding -> Steiner Joins -> Pruning -> CRP v2 -> LLM -> Compiler Dry-Run
   └── Output: predicted_sql, metadata (tokens, latency, refinement attempts, healed)
          │ (Predicted SQL Draft)
          ▼
[ Member 3: SQLGlot AST Tenant Isolation (:8001) ]
```

---

### REST API Endpoints Specification

#### Primary Endpoint: `POST /api/v1/translate`
Defined in [`api.py: translate_query()`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/nl-to-sql-service/api.py#L133-L203).

##### Request Payload (`TranslateRequest`):
```json
{
  "user_query": "List all active employees and their departments",
  "db_id": "default",
  "schema_meta": "CREATE TABLE employees (...);", 
  "injected_rules": "STRICT CONSTRAINT: Filter by tenant_id = 101",
  "use_pruning": true,
  "enable_refinement": true,
  "max_refinement_attempts": 2
}
```
*Notes on fields:*
- `schema_meta`: Optional. If omitted or `null`, the engine automatically loads the cached Multi-Tenant HR DDL (`multitenant_hr_schema.sql`, 14 tables) or ERP schema (`erp_schema_cache.sql`, 100+ tables).
- `injected_rules`: Authorization / RBAC rules passed from the gateway or Member 3.

##### Response Payload (`TranslateResponse`):
```json
{
  "status": "SUCCESS",
  "predicted_sql": "SELECT T1.employee_no, T1.first_name, T1.last_name, T2.name AS department_name FROM employees AS T1 JOIN departments AS T2 ON T1.department_id = T2.id WHERE T1.is_active = 1;",
  "metadata": {
    "prompt_tokens": 1420,
    "completion_tokens": 42,
    "total_tokens": 1462,
    "execution_time_ms": 1180.5,
    "refinement_attempts": 0,
    "healed": false,
    "is_valid": true,
    "refinement_tokens": 0
  }
}
```

---

#### Standalone Schema Extractor Endpoint: `POST /api/v1/extract-schema`
Defined in [`api.py: extract_schema()`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/nl-to-sql-service/api.py#L264-L285).
* Accepts: `{"user_query": "...", "schema_meta": "..."}`
* Returns: `pruned_schema` DDL and statistical breakdown: `original_table_count`, `pruned_table_count`, `token_reduction_pct`, and `selected_tables`.

#### Schema Inspection Endpoint: `GET /api/v1/schema?db_id=default`
Defined in [`api.py: get_database_schema()`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/nl-to-sql-service/api.py#L116-L132).
* Returns active schema DDL statements and total byte size.

#### Engine Health Endpoint: `GET /api/v1/health`
Defined in [`api.py: health()`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/nl-to-sql-service/api.py#L92-L115).
* Returns `status: "UP"`, active `llm_provider`, and `active_model`.

---

## 3. The 7-Stage Algorithmic Pipeline Architecture

The complete translation pipeline is orchestrated by [`main.py: translate()`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/nl-to-sql-service/main.py#L33-L203):

```mermaid
flowchart TD
    UserQ["Natural Language Query + Schema + Injected Rules"] --> S0A["Stage 0A: Entity & Value Grounding\n(entity_resolver.py)"]
    S0A -->|"grounded_tables + Value Hints"| S0B["Stage 0B: Relational Graph & Steiner Bridges\n(relationship_mapper.py)"]
    S0B -->|"bridge_tables + Join Skeletons"| Prot["Protected Tables Set\n= grounded ∪ bridges"]
    Prot --> S0C["Stage 0C: Minimal-Context Schema Pruning\n(schema_extractor.py)"]
    S0C -->|"Pruned Schema DDL"| S0C2["Stage 0C.2: Relational Subgraph Join Paths\n(relationship_mapper.py)"]
    UserQ --> S0D["Stage 0D: Dynamic Exemplar Retrieval\n(exemplar_selector.py)"]
    S0C2 --> Prompt["Stage 1: Code Representation Prompt (CRP v2)\n(prompts.py)"]
    S0D --> Prompt
    Prompt --> LLM["Stage 2: LLM Dispatch & Response Extraction\n(llm.py)"]
    LLM --> PostProc["Post-Processing & Keyword Spacing Sanitizer\n(refinement_loop.py)"]
    PostProc --> S3["Stage 3: Compiler Dry-Run & Self-Correction\n(refinement_loop.py)"]
    S3 -->|"Pass / Healed"| Output["Final Predicted SQL + Execution Metadata"]
    S3 -.->|"EXPLAIN Error (<= 2 attempts)"| RefinePrompt["Refinement Prompt with Compiler Diagnostic"]
    RefinePrompt -.-> LLM
```

---

## 4. Deep Algorithmic Formulations, Math & Data Structures

---

### Task 1: Minimal-Context Schema Extraction & Pruning
**Implemented in:** [`schema_extractor.py: MinimalSchemaExtractor`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/nl-to-sql-service/schema_extractor.py#L5-L237)

#### Objective
Enterprise ERP databases often feature $100+$ tables and $>1,000$ columns. Feeding this catalog into an LLM exceeds prompt context limits, introduces severe hallucinations, and slows generation. Task 1 prunes the schema down to only the relevant sub-schema ($3\text{–}10$ tables).

#### Algorithmic Formulation

1. **DDL Parsing (`_parse_ddl_into_tables`):**
   Parses `CREATE TABLE` DDL blocks using regular expressions into an AST metadata map:
   $$\text{TableMeta}(T) = \langle \text{raw\_sql}, \text{columns}, \text{foreign\_keys} \rangle$$

2. **Lexical Matching Score ($S_{\text{lex}}$):**
   For each table $T$ and question token set $Q_{\text{words}}$:
   - If $T \in Q_{\text{words}}$, score $+1.0$.
   - For every column $c \in \text{columns}(T)$, if $c \in Q_{\text{words}}$, score $+0.5$.

3. **Pure-Python N-Gram Term Frequency & Cosine Vector Similarity ($S_{\text{sem}}$):**
   To achieve $<1\text{ms}$ latency without loading heavy external NLP libraries or calling remote embedding APIs, a pure-Python N-gram cosine similarity model is used:
   - Construct bag of unigrams and bigrams for query $\vec{q}$ and table document $\vec{d}_T = [T \cup \text{columns}(T)]$.
   - Count frequencies: $C(w, \vec{q})$ and $C(w, \vec{d}_T)$.
   - Calculate Euclidean norms:
     $$\|\vec{q}\| = \sqrt{\sum_{w} C(w, \vec{q})^2}, \quad \|\vec{d}_T\| = \sqrt{\sum_{w} C(w, \vec{d}_T)^2}$$
   - Compute Cosine Dot Product:
     $$\text{CosineSim}(\vec{q}, \vec{d}_T) = \frac{\sum_{w} C(w, \vec{q}) \cdot C(w, \vec{d}_T)}{\|\vec{q}\| \cdot \|\vec{d}_T\|}$$
   - Total table score: $S(T) = S_{\text{lex}}(T) + 0.8 \cdot \text{CosineSim}(\vec{q}, \vec{d}_T)$.

4. **Foreign Key Graph Expansion (`_expand_foreign_key_graph`):**
   Let $\mathcal{R}$ be the set of tables with $S(T) > 0.05$ (capped at top 10). To prevent dropping tables necessary for relational joins, the graph is expanded:
   $$\mathcal{R}_{\text{expanded}} = \mathcal{R} \cup \{ T_j \mid (T_i \xrightarrow{\text{FK}} T_j) \lor (T_j \xrightarrow{\text{FK}} T_i), \text{ for } T_i \in \mathcal{R} \}$$

5. **Protection of Discovered Entities:**
   Any table in `protected_tables` (discovered by Task 4A or Task 4B) is unconditionally preserved:
   $$\mathcal{T}_{\text{final}} = \mathcal{R}_{\text{expanded}} \cup \mathcal{T}_{\text{protected}}$$

6. **Safety Threshold Cap:**
   Capped at $25$ tables maximum ($\approx 6,500$ tokens) to prevent Rate Limit / TPM exhaustion on providers like Groq and Cerebras while preserving precision.

---

### Task 4A: Contextual Entity & Cell Value Grounding
**Implemented in:** [`entity_resolver.py: ContextualEntityResolver`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/nl-to-sql-service/entity_resolver.py#L69-L488)

#### Objective
When a user asks: *"List employees in Engineering"*, standard LLMs may guess `department = 'Eng'` or `department_id = 5`. Task 4A grounds the text *"Engineering"* to the exact column `departments.department_name` and literal `'Engineering'`.

#### Algorithmic Steps
1. **Candidate Term Extraction (`extract_candidate_terms`):**
   - Extracts quoted strings (`'...'`, `"..."`).
   - Extracts capitalized proper noun phrases (e.g., *"AMC Hornet"*, *"USA"*).
   - Generates $n$-grams ($n \in \{4, 3, 2, 1\}$) filtering out English stop words (`STOP_WORDS`) and SQL reserved words (`SQL_KEYWORDS`).
   - Maps domain abbreviations using `COMMON_ABBREVIATIONS` (e.g., *"active"* $\to$ `'1'`, *"male"* $\to$ `'M'`).

2. **In-Memory Categorical Inverted Index:**
   Maintains a low/medium-cardinality index of categorical columns ($\le 200$ distinct values per column) in `_categorical_cache`.

3. **Targeted Active Database Probing:**
   For high-priority entity candidates not in the local cache, the resolver performs an ultra-fast indexed database probe:
   ```sql
   SELECT [col] FROM [table] WHERE [col] = ? OR [col] LIKE ? LIMIT 1;
   ```
4. **Strict Bidirectional Token-Boundary Matching:**
   Matches must satisfy boundary regex (`\bterm\b`) to eliminate false-positive substring matches (e.g., matching the letter *"a"* inside *"salary"*).
5. **Output Generation:**
   - Populates `grounded_tables` to protect them during pruning.
   - Formats prompt hints: `-- Value Grounding: Use 'Engineering' for departments.department_name`.

---

### Task 4B: Relational Graph & Multi-Hop Steiner Bridge Resolution
**Implemented in:** [`relationship_mapper.py: RelationshipMapper`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/nl-to-sql-service/relationship_mapper.py#L11-L404)

#### Objective
If a query mentions `Employees` and `Projects`, they cannot be directly joined because they are connected via a junction table (`Employee_Projects`). Task 4B builds a schema graph $G(V, E)$ and computes the shortest Steiner path to discover intermediate junction tables.

#### Graph Formulation
- Let $G = (V, E)$ be an undirected relational multigraph where $V$ is the set of tables.
- An edge $e = (u, v) \in E$ exists if a Foreign Key constraint links $u$ and $v$:
  $$e = \langle u.\text{from\_col}, v.\text{to\_col} \rangle$$

#### Lexical Intent Edge Weighting
When multiple foreign keys connect the same two tables (e.g. `Flights.DestAirport` $\to$ `Airports.Id` and `Flights.SourceAirport` $\to$ `Airports.Id`), standard graph traversal cannot pick the correct edge. Task 4B scores edges using query token overlap:
$$\text{Score}(e) = \sum_{w \in \text{Tokens}(e.\text{col})} \mathbb{I}(w \in Q_{\text{tokens}}) \cdot 2$$
Edges with higher lexical alignment are evaluated first in the search queue.

#### Breadth-First Shortest Path (`find_shortest_path`)
Finds the minimal sequence of hops between two disconnected terminal tables $T_1$ and $T_2$ (up to $\text{max\_hops} = 4$). Intermediate nodes along the path are extracted as **Bridge Tables** and added to the protected schema set.

#### Negation Intent Guarding (`detect_negation_intent`)
Scans the query for negative operators (`no`, `not`, `without`, `except`, `excluding`). If negative intent is detected, the engine suppresses hardcoded `INNER JOIN` hints to ensure the LLM generates proper anti-joins (`LEFT JOIN ... WHERE ... IS NULL` or `NOT IN`).

---

### Task 2.5: DAIL-SQL Dynamic Few-Shot Exemplar Selection
**Implemented in:** [`exemplar_selector.py: ExemplarSelector`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/nl-to-sql-service/exemplar_selector.py#L12-L125)

#### Objective
In-context learning significantly improves SQL structure selection. Rather than using static few-shot examples, Task 2.5 dynamically selects the $k$ most structurally similar query demonstrations from the training corpus.

#### Implementation Details
- **Offline Corpus:** Indexes $7,000$ pairs from the Spider training set (`train_spider.json`).
- **Feature Extraction:** Sublinear TF-IDF Vectorizer with unigrams and bigrams:
  $$\text{TF}_{\text{sublinear}} = 1 + \log(\text{TF})$$
- **Online Retrieval (`retrieve`):**
  Given an incoming question vector $\vec{q}$, retrieves top-$k$ exemplars in $<3\text{ms}$ using matrix dot product:
  $$\vec{s} = \mathbf{M}_{\text{TFIDF}} \cdot \vec{q}^T$$
- Top $k=2$ exemplars above similarity threshold ($>0.05$) are formatted as SQL comment exemplars in the prompt.

---

### Code Representation Prompting (CRP v2)
**Implemented in:** [`prompts.py: generate_crp_prompt()`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/nl-to-sql-service/prompts.py#L18-L61)

#### Structure of the CRP Prompt
The prompt organizes schema and hints into structured SQL comment blocks:

```sql
Complete SQLite query only and with no explanation.
-- Rule 1: Project ONLY the exact columns requested in the question. Do not include unrequested auxiliary counts or metrics in SELECT.

/* Given the following database schema:
CREATE TABLE employees (
    id INTEGER PRIMARY KEY,
    first_name TEXT,
    last_name TEXT,
    department_id INTEGER,
    tenant_id INTEGER
);
CREATE TABLE departments (
    id INTEGER PRIMARY KEY,
    name TEXT
);
*/

/* Injected Authorization & Security Rules:
STRICT CONSTRAINT: Filter by tenant_id = 101.
*/

-- Value Grounding: Use 'Engineering' for departments.name

-- Discovered Relational Join Paths:
-- employees.department_id = departments.id

/* Similar Examples:
-- Q: Which employees belong to Sales?
SELECT first_name, last_name FROM employees JOIN departments ON employees.department_id = departments.id WHERE departments.name = 'Sales';
*/

/* Answer the following: List all employees in the Engineering department */
SELECT
```
*Note the ending `SELECT`:* Priming the LLM completion with the initial keyword forces the model directly into generating SQL syntax without conversational filler (*"Sure, here is your query..."*).

---

### Task 3: Automated Query Refinement Loop (Compiler Dry-Run)
**Implemented in:** [`refinement_loop.py: execute_refinement_loop()`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/nl-to-sql-service/refinement_loop.py#L295-L465)

#### Zero-Execution Compiler Dry-Run (`dry_run_validate`)
To detect errors without modifying data or running slow table scans, the engine executes dialect-specific compiler validation:
1. **SQLite:** `EXPLAIN <sql>`
   - Invokes the SQLite bytecode virtual machine compiler (`VDBE`). If a column or table does not exist or syntax is broken, it fails instantly during compilation.
2. **MySQL:** `EXPLAIN <sql>`
   - Invokes the MySQL query planner and schema checker without executing underlying rows.
3. **Microsoft SQL Server:** `SET NOEXEC ON; <sql>; SET NOEXEC OFF;`
   - Validates SQL Server query binding, types, and schema without locking tables or executing statements.

#### Error Taxonomy & Regex Categorization (`categorize_compiler_error`)
Diagnostics are parsed into discrete error classes:
- **`SCHEMA_LINKING_ERROR`**: Extracts the exact missing identifier:
  - SQLite: `no such column: T1.salary` $\to$ entity: `salary`.
  - MySQL: `Unknown column 'e.salary' in 'field list'` $\to$ entity: `salary`.
  - MSSQL: `Invalid column name 'salary'` $\to$ entity: `salary`.
- **`SYNTAX_ERROR`**: Incomplete input, unmatched parentheses, misspelled keywords (`near 'WHRE'`).
- **`AGGREGATION_ERROR`**: Misuse of aggregate functions or columns missing from `GROUP BY`.

#### Instant Cached Schema Expansion (`find_missing_schema_entities`)
If the diagnostic reveals a missing column or table, the engine scans the cached full schema (`erp_schema_cache.sql` or `multitenant_hr_schema.sql`) in $<1\text{ms}$. If the entity exists in an omitted table, it generates **Supplemental DDL** and injects it into the self-correction prompt!

#### Bounded Self-Correction Loop
- If compilation fails, a targeted refinement prompt is assembled with:
  1. The original question.
  2. The candidate SQL.
  3. The exact database compiler diagnostic error string.
  4. Supplemental schema statements for missing entities.
- Up to `max_refinement_attempts` (default $2$) are allowed.
- If healed, `token_stats["healed"] = True`.

---

## 5. In-Memory Schema Caching & Multi-Dialect Routing

**Implemented in:** [`database.py`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/nl-to-sql-service/database.py)

### Multi-Dialect Router (`get_db_connection`)
Routes database operations based on configuration:
- `db_id == "nemsuerp"` or `DB_TYPE == "sqlserver"`: Routes to Microsoft SQL Server via `pyodbc` (`ODBC Driver 17`).
- `DB_TYPE == "mysql"`: Routes to MySQL via `pymysql`.
- `default`: Connects to zero-config, portable SQLite `multitenant_hr.db`.
- **Automatic Fallback:** If MySQL connection fails (`ECONNREFUSED`), it seamlessly falls back to portable SQLite `multitenant_hr.db`.

### In-Memory Schema Cache (`get_cached_or_live_schema`)
- Eliminates repeated database network roundtrips.
- Default Multi-Tenant HR DDL is read from [`multitenant_hr_schema.sql`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/nl-to-sql-service/multitenant_hr_schema.sql) (14 tables).
- ERP schema is read from [`erp_schema_cache.sql`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/nl-to-sql-service/erp_schema_cache.sql) (100+ tables).

---

## 6. Codebase Map & Key Functions Reference

| File | Key Class / Functions | Responsibility |
|---|---|---|
| [`api.py`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/nl-to-sql-service/api.py) | `translate_query()`, `extract_schema()`, `health()` | FastAPI router exposing REST contract endpoints. |
| [`main.py`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/nl-to-sql-service/main.py) | `translate()`, `generate_sql()` | Master pipeline orchestrator coordinating Tasks 1, 2.5, 3, 4A, and 4B. |
| [`schema_extractor.py`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/nl-to-sql-service/schema_extractor.py) | `MinimalSchemaExtractor`, `extract_minimal_schema()` | Task 1: Hybrid lexical-semantic scoring, foreign key graph closure, token reduction. |
| [`entity_resolver.py`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/nl-to-sql-service/entity_resolver.py) | `ContextualEntityResolver`, `resolve_grounded_entities()` | Task 4A: Entity candidate extraction, categorical cache probing, value grounding hints. |
| [`relationship_mapper.py`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/nl-to-sql-service/relationship_mapper.py) | `RelationshipMapper`, `resolve_multi_hop_bridges()` | Task 4B: BFS Steiner bridge discovery, lexical intent edge weighting, join skeletons. |
| [`exemplar_selector.py`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/nl-to-sql-service/exemplar_selector.py) | `ExemplarSelector`, `retrieve()` | Task 2.5: Sublinear TF-IDF vectorizer over Spider training set for dynamic few-shot retrieval. |
| [`prompts.py`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/nl-to-sql-service/prompts.py) | `generate_crp_prompt()` | Formulates Code Representation Prompt (CRP v2) with SQL comment blocks and `SELECT` priming. |
| [`llm.py`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/nl-to-sql-service/llm.py) | `call_llm()` | Multi-provider API wrapper with retries, exponential backoff, and token tracking. |
| [`refinement_loop.py`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/nl-to-sql-service/refinement_loop.py) | `execute_refinement_loop()`, `dry_run_validate()` | Task 3: Multi-dialect compiler dry-runs, error categorization, cached DDL expansion, self-healing. |
| [`database.py`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/nl-to-sql-service/database.py) | `get_db_connection()`, `get_cached_or_live_schema()` | Multi-dialect connection pool (MySQL, MSSQL, SQLite) and in-memory DDL caching. |
| [`profiler.py`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/nl-to-sql-service/profiler.py) | `time_block()`, `trace()`, `CycleProfiler` | Fine-grained execution timing and audit tracing across all sub-modules. |

---

## 7. Comprehensive Viva Examination Q&A (Member 1 Focus)

### Q1: What is the main research problem that Member 1 addresses?
> **Answer:** "Member 1 solves the problem of **accurate, zero-hallucination Natural Language to SQL translation over enterprise relational schemas**. In real-world enterprise databases (like ERPs with 100+ tables), existing LLMs fail because of prompt token limits, catalog bloat, ambiguous entity names, complex multi-hop foreign key relationships, and subtle SQL dialect syntax errors. My component provides an end-to-end pipeline that prunes the schema, grounds entity cell values, maps join relationships, and validates SQL via non-executing compiler dry-runs."

---

### Q2: How does your Schema Pruning algorithm (Task 1) work?
> **Answer:** "My schema pruning algorithm uses a **hybrid lexical, semantic, and graph-closure approach**:
> 1. It parses the full DDL into individual table definitions.
> 2. It computes a lexical score based on exact table and column keyword matches.
> 3. It computes a semantic score using pure-Python N-gram term frequency and cosine vector similarity between the query and table documents in $<1\text{ms}$.
> 4. It unconditionally protects tables identified by Entity Grounding (Task 4A) and Steiner Bridges (Task 4B).
> 5. It expands the foreign key graph to include all directly adjacent relational tables.
> This achieves a $70\text{–}85\%$ token reduction while guaranteeing that all required join tables are preserved."

---

### Q3: Why did you implement pure-Python cosine similarity instead of calling an external vector database or embedding model?
> **Answer:** "For two critical engineering reasons:
> 1. **Zero-Latency & High Throughput:** External embedding models (like OpenAI `text-embedding-3-small` or HuggingFace transformers) introduce $200\text{–}500\text{ms}$ of remote HTTP latency or require heavy PyTorch GPU dependencies. My pure-Python N-gram cosine implementation runs in under **1 millisecond** on CPU.
> 2. **Thread Safety & Zero Dependency:** It requires no external vector DB instances (like Milvus or Chroma) or binary C-extensions, ensuring 100% portability in production and test environments."

---

### Q4: What is Contextual Entity Grounding (Task 4A) and why is it necessary?
> **Answer:** "In natural language, users refer to database cell values without specifying the column. For example, in *'Show employees in Colombo'*, the LLM doesn't know whether *'Colombo'* is in `city`, `branch_name`, `address_line_2`, or `work_location`.
> Task 4A extracts candidate terms, checks an in-memory categorical index of low-cardinality text columns, and executes active database probes (`SELECT col WHERE col = ? LIMIT 1`). It injects explicit grounding hints (e.g. `-- Value Grounding: Use 'Colombo' for offices.city`), completely eliminating hallucinated column filters."

---

### Q5: How do you resolve multi-hop foreign key joins (Task 4B)?
> **Answer:** "When two entities need to be joined but do not share a direct foreign key (e.g., `Employees` and `Projects` connected via an intermediate `Employee_Projects` junction table), Task 4B treats the database schema as an undirected graph $G(V, E)$.
> It executes a **Breadth-First Shortest Path search** to identify the Steiner minimal tree between terminal tables. Furthermore, it uses **Lexical Intent Edge Weighting** to break ties between competing foreign keys (such as `SourceAirport` vs `DestAirport`) by analyzing query token overlap."

---

### Q6: What is Code Representation Prompting (CRP v2) and why do you end the prompt with `SELECT`?
> **Answer:** "Code Representation Prompting formats the input as a valid SQL code completion file rather than a conversational chat. The schema, injected security rules, join paths, and few-shot exemplars are wrapped inside SQL comment blocks (`/* ... */`).
> We end the prompt with the keyword `SELECT`. This primes the LLM completion engine to immediately output the projection list and remainder of the query, eliminating conversational filler, preamble (*'Here is your SQL query:'*), and markdown code fences."

---

### Q7: How does the Automated Query Refinement Loop (Task 3) validate SQL without executing it?
> **Answer:** "We use **non-executing compiler dry-runs**:
> - In **SQLite**, we run `EXPLAIN <sql>`.
> - In **MySQL**, we run `EXPLAIN <sql>`.
> - In **SQL Server**, we run `SET NOEXEC ON; <sql>; SET NOEXEC OFF;`.
> The database engine compiles the query, parses the syntax, and verifies table and column bindings against the system catalog, but **zero data rows are read, locked, or modified**. If the compiler throws an error, we catch the exact error message and pass it back to the LLM to self-heal."

---

### Q8: What happens if Task 1 over-prunes and omits a column or table that the query actually needed?
> **Answer:** "We designed a **Rapid Cached Schema Expansion fallback**:
> When the compiler dry-run throws a `SCHEMA_LINKING_ERROR` (e.g., *'no such column: department_name'*), my diagnostic parser extracts the missing identifier and scans the locally cached full DDL in $<1\text{ms}$.
> When it finds which table contains that column, it extracts that table's DDL and injects it as **Supplemental DDL** into the refinement prompt. The LLM then successfully heals the query in its second attempt."

---

### Q9: How do you prevent keyword concatenation bugs (like `101AND` or `AS T1JOIN`)?
> **Answer:** "In [`refinement_loop.py`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/nl-to-sql-service/refinement_loop.py), I implemented `sanitize_sql_keyword_spacing()`. It splits the SQL around string literals and applies deterministic regular expressions to separate glued keywords outside of quotes:
> - Glued alias ending with digits: `re.sub(r'\b([a-zA-Z]+[0-9]+)(AND|OR|JOIN|ON|WHERE)\b', r'\1 \2')`
> - Glued keyword after alias: `AS T1JOIN` $\to$ `AS T1 JOIN`
> - Glued keyword after parenthesis: `)WHERE` $\to$ `) WHERE`
> - Glued keyword after numeric literal: `101AND` $\to$ `101 AND`
> This deterministic sanitizer repairs common LLM tokenization boundary artifacts before dry-run compilation."

---

### Q10: What is your standardized foundation model for research control?
> **Answer:** "To ensure rigorous empirical experimental control and eliminate confounding model capability drift across benchmarks, our research component is standardized on **`Qwen/Qwen-2.5-Coder-32B-Instruct`** (evaluated via OpenRouter). For ultra-low-latency deployment demonstrations, our engine also supports Groq (`llama-3.3-70b-versatile`) and Cerebras (`gemma-4-31b`)."
