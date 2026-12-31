# 🎓 VIVA PREPARATION GUIDE: System Overview, End-to-End Flow & Function Map
**Project:** Secure Multi-Tenant Natural Language Interface for Database Querying (J26-SE-347)  
**Prototype Directory:** `demo-application/`  
**Lead Component:** Member 1 (Sasmitha A W D - IT23143418) — Schema-Aware NL-to-SQL Translation Engine  

---

## 📌 1. High-Level System Overview (The Big Picture)

### What does this application do?
It allows business users (e.g., HR managers, department heads) to ask questions in plain English (e.g., *"Show the salary and work email of employees in my department"*), automatically translates their question into SQL, strictly validates the SQL for security and tenant isolation, executes it safely on the database, masks sensitive Personal Identifiable Information (PII), and renders the result as interactive charts, tables, KPI cards, and predictive forecasts.

### Distributed Multi-Service Architecture (6 Services)
The prototype consists of **6 distinct services** that coordinate seamlessly:

```
[ User Browser (React :3000) ]
              │ HTTP JSON
              ▼
[ Node.js API Gateway (:5000) ] ◄── In-Process: Security & Query Executor (Member 2)
  │            │              │                   │
  │ (Translate)│ (Tenant AST) │ (Classify/Render) │ (NER Scan)
  ▼            ▼              ▼                   ▼
[NL-to-SQL] [SQLGlot Service] [Presentation]   [PII NER Sidecar]
(FastAPI:8000)(FastAPI:8001)  (FastAPI:8004)    (FastAPI:5002)
 [Member 1]    [Member 3]      [Member 4]        [Member 2]
```

1. **Frontend (Port 3000)**: React + Vite web interface with a step-by-step workflow: Intent Classification -> SQL Draft Review/Editor -> Validate & Execute -> Dynamic Visualizations & Forecasts.
2. **Backend API Gateway (Port 5000)**: Express.js server that manages security policies, user session context, temporary masked result caching, and coordinates requests between microservices.
3. **NL-to-SQL Engine (Port 8000 - Member 1 / Sasmitha)**: FastAPI service that takes natural language, extracts minimal schema, resolves entities & join paths, builds Code Representation Prompts (CRP), calls the LLM, and refines SQL via compiler dry-runs (`EXPLAIN`).
4. **SQLGlot AST Inspection & Rewriter (Port 8001 - Member 3)**: FastAPI service that parses SQL into an Abstract Syntax Tree (AST), validates table/column access, deterministically injects or repairs tenant isolation filters (`tenant_id = ?`), and verifies compliance.
5. **PII NER Sidecar (Port 5002 - Member 2)**: Python spaCy/transformer service that scans result text values to detect named entities (like person names) that cannot be caught by column name regex alone.
6. **Data Presentation & Prediction Layer (Port 8004 - Member 4)**: FastAPI service that classifies query intent, generates Vega-Lite chart specifications, computes forecasts (ARIMA/ETS), detects historical anomalies, and produces verified natural language summaries.

---

## 🔄 2. End-to-End Execution Flow (Step-by-Step)

Here is exactly what happens when a user runs a query through the UI:

```mermaid
sequenceDiagram
    autonumber
    actor User as Research User (UI)
    participant GW as Node.js Gateway (:5000)
    participant M4 as Presentation/Intent (:8004)
    participant M1 as NL-to-SQL Engine (:8000)
    participant M3 as SQLGlot Tenant AST (:8001)
    participant M2 as Security & Masker (In-Process)
    participant NER as PII NER Sidecar (:5002)
    participant DB as MySQL / SQLite Database

    %% STEP 1
    rect rgb(240, 245, 255)
    Note over User,M4: Step 1: Intent Classification
    User->>GW: POST /api/classify-intent (natural language query)
    GW->>M4: POST /api/v4/classify-intent
    M4-->>GW: Return intent (e.g. TEMPORAL_TREND), display types, prediction_needed
    GW-->>User: Classification cards displayed in UI
    end

    %% STEP 2
    rect rgb(245, 255, 245)
    Note over User,M1: Step 2: Draft SQL Generation
    User->>GW: POST /api/generate-sql (question + user context + policy)
    GW->>M1: POST /api/v1/translate (question + injected rules)
    Note over M1: Ground entities, prune schema, build CRP prompt, call LLM, dry-run EXPLAIN
    M1-->>GW: Return predicted SQL draft + token/refinement metadata
    GW-->>User: Display editable SQL in UI Editor
    end

    %% STEP 3
    rect rgb(255, 250, 240)
    Note over User,GW: Step 3: Human-in-the-Loop Review
    User->>User: Inspect or edit SQL in the frontend editor
    end

    %% STEP 4
    rect rgb(255, 240, 245)
    Note over User,DB: Step 4: Validate, Tenant-Repair & Masked Execution
    User->>GW: POST /api/secure-query (reviewed SQL + execute=true)
    GW->>M2: Validate SQL safety (node-sql-parser: single read-only SELECT, no DROP/ALTER)
    GW->>M3: POST /inspect (extract tables, columns, operations)
    GW->>GW: Evaluate policy allowlists/denylists against tables & columns
    GW->>M3: POST /tenant-isolation (repair=true -> inject tenant_id = ?)
    M3-->>GW: Repaired parameterized SQL + parameter bindings
    GW->>M3: POST /tenant-isolation (repair=false -> independent zero-trust proof)
    M3-->>GW: Isolation verified: PASS
    GW->>DB: Execute parameterized SELECT with server bindings (read-only)
    DB-->>GW: Raw data rows (server-memory only)
    GW->>M2: Classify columns for PII (regex & catalog dictionary)
    GW->>NER: POST /detect (scan text cells for person names)
    NER-->>GW: Entity spans detected
    GW->>M2: Mask sensitive cells (role-based redaction / partial mask / FPE)
    GW->>GW: Store masked rows in ResultStore (bound to user/policy, 10-min TTL)
    GW-->>User: Return stage decisions, repair diff, and masked data table
    end

    %% STEP 5
    rect rgb(245, 240, 255)
    Note over User,M4: Step 5: Presentation & Predictive Analytics
    User->>GW: POST /api/present-result (resultId + context)
    GW->>M4: POST /api/v4/render (stored masked rows)
    M4-->>GW: Vega-Lite chart specs + KPI cards + verified summary
    GW-->>User: Render interactive charts & summary cards
    opt If forecast or anomaly requested
        User->>GW: POST /api/predict-result (resultId + context)
        GW->>M4: POST /api/v4/predict (stored masked rows)
        M4-->>GW: Forecast cone + anomaly markers + temporal summary
        GW-->>User: Render forecast chart & anomaly alerts
    end
    end
```

---

## 🛠️ 3. Component Breakdown: Functions & Responsibilities

Here is each component, the exact key files and functions, and what they do in plain English.

---

### 🌟 Component 1 (YOUR COMPONENT - Sasmitha): Schema-Aware NL-to-SQL Translation Engine
**Location:** `demo-application/nl-to-sql-service/` (Port 8000)  
**Role:** Converts the user's natural language question into an accurate, syntactically valid SQL query tailored to the database schema.

| File | Function Name | What It Does (Plain English) |
|---|---|---|
| [`api.py`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/nl-to-sql-service/api.py) | `translate_query(req)` | FastAPI endpoint (`/api/v1/translate`). Receives user query and security rules, fetches schema, and triggers the translation pipeline. |
| [`main.py`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/nl-to-sql-service/main.py) | `translate(...)` | Central orchestrator function. Coordinates entity grounding, relationship mapping, schema pruning, prompt construction, LLM invocation, and compiler self-correction. |
| [`database.py`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/nl-to-sql-service/database.py) | `get_cached_or_live_schema(db_id)` | Returns cached DDL statements (or extracts live schema) so the engine knows all available tables, columns, and foreign keys. |
| [`database.py`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/nl-to-sql-service/database.py) | `get_db_connection(db_id)` | Creates a live database connection (MySQL or SQLite fallback) used specifically for dry-run compiler checks. |
| [`entity_resolver.py`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/nl-to-sql-service/entity_resolver.py) | `resolve_grounded_entities(nl_query, ...)` | Inspects the natural language query and matches mentions to exact database cell values (e.g. matching *"Engineering"* to column `departments.department_name`). |
| [`relationship_mapper.py`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/nl-to-sql-service/relationship_mapper.py) | `resolve_multi_hop_bridges(terminal_tables, ...)` | Finds intermediate "bridge" tables required to connect two distant tables in a relational join graph (e.g., joining Employees to Projects via Employee_Projects). |
| [`schema_extractor.py`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/nl-to-sql-service/schema_extractor.py) | `extract_minimal_schema(nl_query, ...)` | **Task 1 Schema Pruning**: Drops unrelated tables/columns from the full database schema to fit cleanly inside the LLM prompt and prevent confusion. |
| [`relationship_mapper.py`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/nl-to-sql-service/relationship_mapper.py) | `get_subgraph_join_paths(selected_tables, ...)` | Generates explicit join hints (`ON tableA.id = tableB.fk_id`) for the pruned tables so the LLM doesn't invent hallucinated join keys. |
| [`exemplar_selector.py`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/nl-to-sql-service/exemplar_selector.py) | `retrieve(nl_query, k)` | Dynamic few-shot exemplar selection (DAIL-SQL style). Finds the most semantically similar example queries to guide the LLM. |
| [`prompts.py`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/nl-to-sql-service/prompts.py) | `generate_crp_prompt(...)` | Formats the **Code Representation Prompt (CRP v2)** containing DDL schema, join hints, grounded values, few-shot examples, and rules. |
| [`llm.py`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/nl-to-sql-service/llm.py) | `call_llm(prompt_string, ...)` | Dispatches the prompt to the configured LLM provider (Groq / Cerebras / OpenRouter / Gemini) with retry handling and token tracking. |
| [`refinement_loop.py`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/nl-to-sql-service/refinement_loop.py) | `execute_refinement_loop(...)` | **Compiler Dry-Run & Self-Correction**: Runs `EXPLAIN <sql>` against the database. If there is a syntax error or missing column, it feeds the database error message back into the LLM to fix itself (up to 2 retry attempts). |

---

### 🛡️ Component 2 (Member 2 - Navodya): Security Validation Layer & PII Protection
**Location:** `packages/security-validation-layer/` & `pii_service/` (Port 5002)  
**Role:** Validates query safety (blocks dangerous SQL), executes queries in read-only mode, detects PII, and masks sensitive data before display.

| File | Function Name | What It Does (Plain English) |
|---|---|---|
| [`security-middleware.js`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/packages/security-validation-layer/src/security-middleware.js) | `validate(sql, allowWrites)` | Parses SQL using `node-sql-parser`. Enforces deny-by-default: only allows single-statement `SELECT`, and strictly blocks `DROP`, `ALTER`, `TRUNCATE`, system schemas (`information_schema`), and dangerous functions. |
| [`query-executor.js`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/packages/security-validation-layer/src/query-executor.js) | `createQueryExecutor(pool, opts)` | Wraps database execution. Executes the parameterized SQL on MySQL (with SQLite fallback) enforcing read-only timeouts and row-count limits. |
| [`pii-classifier.js`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/packages/security-validation-layer/src/pii-classifier.js) | `classifyColumns(result, opts)` | Inspects result columns against known PII catalogs and pattern regexes (e.g. email, phone numbers, National Identity Cards [NIC], salaries). |
| [`ner_service.py`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/packages/security-validation-layer/pii_service/ner_service.py) | `detect_entities(request)` | Python FastAPI sidecar on port 5002. Runs spaCy NLP to detect person names and organizations directly inside unstructured text values. |
| [`pii-ner.js`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/packages/security-validation-layer/src/pii-ner.js) | `applyNer(result, classification, ...)` | Calls the NER sidecar for text columns, identifying specific character ranges that contain personal names. |
| [`pii-masker.js`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/packages/security-validation-layer/src/pii-masker.js) | `mask(result, classification, opts)` | Masks detected sensitive cells based on user role (e.g. replaces email with `j***@company.com`, redacts salaries for non-HR roles). |
| [`pii-fpe.js`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/packages/security-validation-layer/src/pii-fpe.js) | `createPiiFpe(key, opts)` | Format-Preserving Encryption (FF1). Encrypts values while preserving length and format so analytics can still group by encrypted IDs. |

---

### 🏢 Component 3 (Member 3): Multi-Tenant Isolation & AST Rewriter
**Location:** `demo-application/sqlglot-service/` (Port 8001)  
**Role:** Ensures that no tenant can ever see another tenant's data by inspecting the SQL AST, rewriting queries to inject mandatory `tenant_id` filters, and independently proving tenant safety.

| File | Function Name | What It Does (Plain English) |
|---|---|---|
| [`app.py`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/sqlglot-service/app.py) | `inspect_sql(request)` | Endpoint `/inspect`. Parses SQL with SQLGlot into an AST and extracts tables, aliases, columns, joins, and filters for policy evaluation. |
| [`app.py`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/sqlglot-service/app.py) | `tenant_isolation(request)` | Endpoint `/tenant-isolation`. Main tenant enforcement gateway called by Node backend. |
| [`rewriter.py`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/sqlglot-service/rewriter.py) | `isolate_sql(sql, tenant_id, ...)` | **Deterministic AST Rewriter**: Analyzes every table alias in the query. If a tenant condition is missing, it injects `tenant_id = ?`. If a wrong tenant ID is present, it replaces it. Places guards in `WHERE` or `JOIN ON` (for outer joins). Converts literals into parameter placeholders. |
| [`rewriter.py`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/sqlglot-service/rewriter.py) | `sources_for(tree)` | Validates that the query shape is safe (single SELECT, no unverified nested subqueries, no unbound user placeholders). |
| [`rewriter.py`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/sqlglot-service/rewriter.py) | `verify_isolation(sql, ...)` | **Independent Zero-Trust Verification**: Re-parses the final serialized SQL with `repair=False`. Proves mathematically that every referenced table alias has a mandatory tenant filter. |

---

### 📊 Component 4 (Member 4 - Vonara): Adaptive Presentation & Prediction Layer
**Location:** `demo-application/presentation-service/` (Port 8004)  
**Role:** Classifies user query intent, renders masked query results as interactive charts and tables, forecasts trends, and spots anomalies.

| File | Function Name | What It Does (Plain English) |
|---|---|---|
| [`api.py`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/presentation-service/api.py) | `classify_intent_endpoint(req)` | Endpoint `/api/v4/classify-intent`. Evaluates the question (e.g. *"Monthly headcount over 2024"*) and determines intent (e.g. `TEMPORAL_TREND`) and whether forecasting is needed (`prediction_needed = true`). |
| [`api.py`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/presentation-service/api.py) | `render_result(req)` | Endpoint `/api/v4/render`. Takes the stored masked results and returns visual view specifications (table layout, KPI metric card, or Vega-Lite chart). |
| [`api.py`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/presentation-service/api.py) | `predict_result(req)` | Endpoint `/api/v4/predict`. Fits statistical forecasting models on masked time-series data and detects anomalies. |
| [`intent_classification/`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/presentation-service/intent_classification/) | `classify_intent(user_query)` | Uses keyword patterns and rules to classify questions into 8 intents (e.g. `DATA_RETRIEVAL`, `AGGREGATION`, `TEMPORAL_TREND`, `ANOMALY_DETECTION`). |
| [`data_presentation/`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/presentation-service/data_presentation/) | `render(member2_result, ...)` | Generates declarative Vega-Lite JSON specifications for bar charts, line charts, and composition pie charts tailored to the data types. |
| [`prediction_layer/`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/presentation-service/prediction_layer/) | `predict(member2_result, ...)` | Checks if data is ready for forecasting (sufficient history), fits models (ARIMA / Holt-Winters Exponential Smoothing / Linear), calculates 95% confidence intervals, and flags statistical outliers. |
| [`summarization.py`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/presentation-service/summarization.py) | `summarize_result(...)` | Produces a natural-language executive summary of the data and forecast that is mathematically verified against the numbers. |

---

### 🌐 Backend Gateway (Node.js Express Process)
**Location:** `demo-application/backend/src/` (Port 5000)  
**Role:** Central coordinator between user, frontend, and all backend microservices.

| File | Function Name | What It Does (Plain English) |
|---|---|---|
| [`index.js`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/backend/src/index.js) | `/api/generate-sql` route | Validates the user and policy JSON, extracts pasted rules, and calls Member 1's translation engine. |
| [`index.js`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/backend/src/index.js) | `/api/secure-query` route | Executes the full security pipeline: Safety Check -> AST Inspection -> Tenant Repair -> Second Verification Pass -> Parameterized Read -> Masking. |
| [`index.js`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/backend/src/index.js) | `verifySql(...)` | Core verification controller. Orchestrates the two-pass tenant repair check: pass 1 repairs the AST; pass 2 re-parses serialized SQL with `repair=false` to prove compliance. |
| [`services/secureQueryService.js`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/backend/src/services/secureQueryService.js) | `translateQuestion(q, rules)` | Dispatches the HTTP request to Member 1's `/api/v1/translate` endpoint. |
| [`services/secureQueryService.js`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/backend/src/services/secureQueryService.js) | `executeAndMask(sql, policy, user)` | Executes parameterized SQL, calls PII classifier, queries the NER sidecar, and invokes the masker. |
| [`services/resultStore.js`](file:///d:/Secure%20Multi-Tenant%20Natural%20Language%20Interface%20for%20Database%20Querying/demo-application/backend/src/services/resultStore.js) | `save()` / `get()` | In-memory cache holding masked results under a `resultId` bound strictly to the user and policy with a 10-minute time-to-live (TTL). |

---

## 💡 4. Top 10 Viva Questions & Expert Answers

Here are the questions examiners are most likely to ask, and how you should answer them with confidence:

### Q1: What is your exact individual contribution (Member 1)?
> **Answer:** "I am responsible for the **Schema-Aware NL-to-SQL Translation Engine** (Member 1). My core contributions are:
> 1. **Minimal-Context Schema Pruning (Task 1):** Eliminating irrelevant tables and columns to minimize LLM token overhead and prevent hallucination.
> 2. **Contextual Entity Grounding & Steiner Bridge Mapping (Task 4):** Resolving natural language values to exact database cell values and discovering multi-hop foreign-key joins.
> 3. **Code Representation Prompting (CRP v2):** Formulating structured DDL prompts with join paths and dynamic few-shot exemplars (DAIL-SQL style).
> 4. **Compiler Dry-Run & Self-Correction Loop (Task 3):** Using non-executing `EXPLAIN` queries to validate SQL syntax against the database engine and automatically feeding compilation errors back to the LLM to self-heal."

---

### Q2: Why is the architecture split into microservices instead of one big Python or Node app?
> **Answer:** "It enforces **Separation of Concerns and True Component Isolation**:
> - Member 1 (NL-to-SQL) and Member 4 (Presentation & Forecasting) utilize Python's rich AI, NLP, and statistical modeling ecosystem (FastAPI, PyTorch/Transformers, statsmodels).
> - Member 3 uses SQLGlot in Python for AST parsing and dialect transpilations.
> - Member 2 and the Gateway are in Node.js for high-throughput I/O and low-latency API orchestration.
> - Most importantly, keeping the SQL generation (Member 1) decoupled from the execution & tenant security layer (Members 2 & 3) guarantees that an LLM can never directly execute queries or bypass security policies."

---

### Q3: What prevents SQL Injection if an LLM generates a malicious query?
> **Answer:** "We use a **defense-in-depth approach**:
> 1. **AST Safety Filter (Member 2):** Queries are parsed into an AST; non-SELECT statements (`INSERT`, `UPDATE`, `DROP`, `ALTER`) and multi-statement queries separated by semicolons are immediately rejected.
> 2. **Tenant Parameterization (Member 3):** The SQLGlot rewriter strips any raw tenant literals and replaces them with parameterized placeholders (`tenant_id = ?`).
> 3. **Server-Bound Execution:** The Node executor binds trusted, server-derived tenant IDs directly to the parameterized statement. The database driver handles parameters natively, making SQL injection impossible."

---

### Q4: What happens if the LLM hallucinates an invalid table or syntax error?
> **Answer:** "Member 1's **Automated Query Refinement Loop** (`refinement_loop.py`) catches it immediately. Before the SQL is returned to the gateway, the engine runs an `EXPLAIN <sql>` dry-run against the database compiler without executing it. If the compiler returns an error (e.g., *'Unknown column x'* or *'Syntax error near y'*), the engine captures the exact compiler diagnostic, constructs a refinement prompt, and prompts the LLM to fix its own mistake (up to 2 attempts)."

---

### Q5: How do you guarantee multi-tenant data isolation?
> **Answer:** "Through **Two-Pass Deterministic AST Rewriting (Member 3)**:
> 1. In **Pass 1**, `isolate_sql` inspects every table alias in the AST against `tenant_registry.json`. If a table belongs to a tenant, it injects `tenant_id = ?` into the `WHERE` clause (or into the `ON` clause for outer joins).
> 2. In **Pass 2**, the gateway re-submits the serialized SQL with `repair=false` as an independent, zero-trust verification step. If every table alias does not have a mathematically proven mandatory tenant guard, execution is completely blocked."

---

### Q6: How does the system handle PII (Personal Identifiable Information)?
> **Answer:** "We employ a **Zero-Trust Result Pipeline**:
> 1. Raw database rows exist only momentarily inside server memory during execution and are never sent to the frontend.
> 2. Member 2 runs **Regex & Catalog Classification** (`pii-classifier.js`) to spot known PII columns (emails, NICs, phones).
> 3. Member 2 calls the **NER Sidecar** (`ner_service.py` on port 5002) to detect person names inside unstructured text.
> 4. `pii-masker.js` masks sensitive values based on the user's role (e.g. partial masking or Format-Preserving Encryption).
> 5. Only the **masked rows** are stored in `resultStore.js` and forwarded to the frontend and Member 4."

---

### Q7: Why is there a Human-in-the-Loop review step in the UI?
> **Answer:** "In enterprise database environments, executing unreviewed AI-generated queries can be risky. The prototype follows an explicit 3-step UX:
> 1. **Generate SQL:** Generates a draft and displays token metadata.
> 2. **Review/Edit:** The user can inspect the generated SQL and modify it if needed.
> 3. **Validate & Execute:** The modified SQL is re-validated through the entire security and tenant pipeline before database execution."

---

### Q8: What happens if MySQL is down or unavailable during a demo?
> **Answer:** "Both Member 1 and the Node Gateway include an automatic **SQLite fallback mechanism**:
> - Member 1 uses `multitenant_hr.db` if MySQL is unreachable.
> - The Gateway's `executeAndMask` function automatically falls back to `DatabaseSync` on `shared-database/multitenant_hr.db` if MySQL connection fails (`ECONNREFUSED`), ensuring the demo never crashes."

---

### Q9: What is the difference between Intent Classification and NL-to-SQL generation?
> **Answer:** "They are intentionally separated:
> - **Intent Classification (Member 4)** only receives the question to determine the user's analytical goal (e.g., trend analysis, comparison) and appropriate chart types.
> - **NL-to-SQL Generation (Member 1)** receives the question, database schema, and security rules to produce the SQL. We do not pollute the SQL prompt with presentation metadata to preserve LLM token context."

---

### Q10: How does Member 4 generate charts and forecasts from the masked data?
> **Answer:** "Member 4 receives the masked result from the gateway:
> - For charts, it maps column data types to declarative **Vega-Lite JSON grammar** (bar charts for categories, line charts for dates, cards for single KPI numbers).
> - For forecasting, it verifies data readiness (minimum sample size, sequential dates), selects the best statistical model (ARIMA or Holt-Winters), computes 95% confidence intervals, and flags historical anomalies using IQR/Z-score thresholds."

---

## 🚀 5. Quick Viva Cheat Sheet (One-Line Memory Anchors)

- **Port 3000:** React Frontend (User interface).
- **Port 5000:** Node.js Express Gateway (Security policy orchestrator & result cache).
- **Port 8000:** NL-to-SQL FastAPI Service (**Member 1 - Sasmitha**: Schema pruning, prompt engineering, LLM, dry-run repair).
- **Port 8001:** SQLGlot FastAPI Service (**Member 3**: AST parsing, tenant isolation rewrite `tenant_id = ?`).
- **Port 5002:** PII NER Sidecar (**Member 2**: spaCy model detecting person names in text).
- **Port 8004:** Presentation & Prediction FastAPI Service (**Member 4**: Vega-Lite charts, ARIMA forecasting, verified AI summary).
- **Zero-Trust Rule:** Raw database data NEVER touches the client; only masked data is cached or transmitted.
- **Fail-Safe Rule:** If any check fails (AST safety, policy check, or tenant verification), the query is blocked before database execution.
