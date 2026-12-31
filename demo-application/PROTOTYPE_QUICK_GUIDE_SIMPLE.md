# 🚀 Simple Prototype Guide: Keywords, Inputs & Outputs
**Project:** Secure Multi-Tenant Natural Language Interface for Database Querying (J26-SE-347)  
**Component:** Full System Overview (Simplified Viva Revision Card)  
**Lead Component:** Member 1 (Sasmitha A W D - IT23143418)  

---

## ⚡ 1. The 30-Second Elevator Pitch

> *"Our prototype lets enterprise users ask questions about their business data in plain English.  
> It automatically converts their question into SQL, strictly guarantees that no tenant can ever see another tenant's data, blocks any harmful SQL commands, hides sensitive private information (PII) before it leaves the server, and renders the result as interactive charts and predictive forecasts."*

---

## 🗺️ 2. The 6 Services at a Glance

| Service | Port | Owner | Job in 5 Words | Key Technology |
|---|---|---|---|---|
| **Frontend UI** | `:3000` | Team | Clean 3-step user dashboard | React, Vite |
| **API Gateway** | `:5000` | Team / Member 2 | Coordinates services & caches results | Node.js, Express |
| **NL-to-SQL Engine** | `:8000` | **Member 1 (You)** | Translates English text to SQL | FastAPI, LLMs, Compiler dry-run |
| **SQLGlot Service** | `:8001` | Member 3 | Forces `tenant_id = ?` into queries | FastAPI, SQLGlot AST |
| **PII NER Sidecar** | `:5002` | Member 2 | Finds person names in text | Python, spaCy NLP |
| **Presentation Service** | `:8004` | Member 4 | Generates charts & trend forecasts | FastAPI, Vega-Lite, ARIMA |

---

## 🔑 3. Essential Keywords Glossary (The Examiner's Vocabulary)

Memorize these 10 terms. Examiners love hearing them:

1. **AST (Abstract Syntax Tree):**  
   Breaking down a SQL query into a tree structure of objects (tables, columns, filters) instead of raw text, allowing code to inspect and rewrite queries safely.
2. **Deterministic Security:**  
   Enforcing rules using strict Python/JavaScript code that is 100% mathematically guaranteed, rather than trusting an LLM prompt.
3. **Tenant Isolation:**  
   Ensuring Tenant A (e.g., Company 101) can never see records belonging to Tenant B (Company 102).
4. **Schema Pruning (Task 1):**  
   Dropping irrelevant tables from a huge database schema (e.g. 100 tables $\to$ 3 tables) so the LLM doesn't get confused or exceed token limits.
5. **Entity & Cell Value Grounding (Task 4A):**  
   Matching words in the user's question (e.g., *"Engineering"*) to actual values in database columns (`departments.name = 'Engineering'`).
6. **Multi-Hop Steiner Bridge (Task 4B):**  
   Automatically finding intermediate connector tables (e.g., `Employee_Projects`) to join two tables that don't have a direct link.
7. **Compiler Dry-Run (Task 3):**  
   Testing SQL syntax using `EXPLAIN` without running the query, returning error diagnostics to the LLM to self-correct if it makes a syntax mistake.
8. **Code Representation Prompting (CRP v2):**  
   Formatting prompts as valid SQL files wrapped in comments and ending with the word `SELECT` to force direct SQL completion without conversational filler.
9. **PII Masking & FPE (Format-Preserving Encryption):**  
   Replacing sensitive data (emails, salaries, identity cards) with masks (`j***@corp.com`) or encrypted tokens that preserve formatting.
10. **Zero-Trust Result Store:**  
    Raw database rows are held only briefly in server memory; only masked rows are stored in the temporary cache or sent to the browser.

---

## 🎬 4. The 3 User Actions in the Prototype (Flow, Inputs & Outputs)

The demo UI follows **3 explicit user actions**:

```
[ User Types Question ]
         │
         ▼
[ Action 1: "Generate SQL" ] ──────► Classifies intent (Chart types & Forecast need)
         │
         ▼
[ Action 2: "Continue to SQL" ] ───► Member 1 creates draft SQL (Pruning + Grounding + LLM + Dry-run)
         │
         ▼
[ Review & Edit in Editor ] ───────► Operator reviews/modifies SQL (Human-in-the-loop)
         │
         ▼
[ Action 3: "Validate & Execute" ] ─► Safety check ➔ Tenant repair ➔ DB run ➔ PII masking ➔ Charts
```

---

### Action 1: Click "Generate SQL" (Intent Classification)
- **What happens:** The UI sends the question to Member 4 to understand the goal.
- **Input:** 
  - `nl_query`: `"Show total basic salary per department over time"`
- **Output:**
  - `intent`: `"TEMPORAL_TREND"`
  - `presentation_types`: `["LINE_CHART", "TABLE"]`
  - `prediction_needed`: `true` (flag indicating forecasting will be needed)
- **Keywords:** *Intent Classification, Vega-Lite mapping, Forecast Flag.*

---

### Action 2: Click "Continue to SQL" (Draft SQL Generation — Member 1)
- **What happens:** Gateway calls Member 1's engine (`/api/v1/translate`). The engine grounds entities, prunes schema, builds CRP prompt, queries LLM, and tests SQL with `EXPLAIN`.
- **Input:**
  - `user_query`: `"Show total basic salary per department over time"`
  - `schema_meta`: *(Cached 14-table HR schema or 100-table ERP schema)*
  - `injected_rules`: `"Filter all records by tenant_id = 101"`
- **Output:**
  - `predicted_sql`: 
    ```sql
    SELECT T2.name AS department_name, SUM(T1.basic_salary) AS total_salary
    FROM employees AS T1
    JOIN departments AS T2 ON T1.department_id = T2.id
    GROUP BY T2.name;
    ```
  - `metadata`: `{"prompt_tokens": 1240, "total_tokens": 1285, "refinement_attempts": 0, "healed": false}`
- **Keywords:** *Schema Pruning, Entity Grounding, Join Skeletons, CRP v2 Prompt, Compiler Dry-Run.*

---

### Step Between: Human-in-the-Loop Review
- The user can inspect the generated SQL in the frontend code editor.
- They can leave it as-is or edit it manually. Whatever is in the box is what gets tested in Action 3.

---

### Action 3: Click "Validate & execute" (The Full Security Pipeline)
- **What happens:** 7 sub-steps happen automatically in milliseconds:
  1. **SQL Safety (Member 2):** Checks that query is a single, read-only `SELECT`. Rejects `DROP`, `UPDATE`, `ALTER`, or stacked queries (`;`).
  2. **Access Policy Check (Member 3 & Gateway):** Compares used tables and columns against allowed/denied lists.
  3. **Tenant Repair (Member 3):** SQLGlot parses the AST and automatically injects missing `tenant_id = ?` into `WHERE` (or into `JOIN ON` for left joins).
  4. **Independent Verification:** The query is serialized and checked a second time with `repair=false` as zero-trust proof.
  5. **Safe Execution:** Node.js executes the parameterized query on MySQL (or SQLite fallback) with bound tenant IDs and row limits.
  6. **PII Masking (Member 2 & Sidecar):** Scans columns and text cells (via NER on `:5002`) for names, emails, and NIC numbers. Replaces them with masks according to user role.
  7. **Presentation & Prediction (Member 4):** Masked rows are sent to Member 4 to draw Vega-Lite charts, display KPI metric cards, and compute ARIMA trend forecasts.
- **Input:**
  - `sql`: The reviewed query from editor.
  - `user`: `{"userId": "emp_01", "role": "MANAGER", "tenantId": 101}`
  - `policy`: `{"allowedTables": ["employees", "departments"], "deniedColumns": ["employees.nic_number"]}`
- **Output:**
  - `status`: `"COMPLETED"`
  - `decision`: `"APPROVED"` (with green checkmarks for safety, policy, and tenant proof)
  - `tenantRewrite`: Shows original SQL vs repaired SQL with `tenant_id = ?` injected
  - `result`: Masked table rows (`"j***@corp.com"`, masked cells count)
  - `views`: Interactive Vega-Lite charts, table layout, and AI summary
  - `forecast`: Trend line, 95% confidence intervals, and anomaly alerts
- **Keywords:** *Two-Pass Verification, Deterministic AST Repair, Read-Only Bound SELECT, PII Masking, Vega-Lite Visualization.*

---

## 🧩 5. Component Cheat Sheets (Inputs, Outputs & Keywords)

---

### 🌟 Component 1 (YOUR COMPONENT - Sasmitha): NL-to-SQL Engine
- **Simple Role:** Understands what the user asked, cuts out schema noise, and writes clean, valid SQL.
- **Port:** `:8000` | **File:** `demo-application/nl-to-sql-service/main.py`
- **Key Inputs:** 
  - User's natural language question
  - Full database DDL schema (from cache)
  - Injected security rules (from Gateway)
- **Key Outputs:**
  - Valid SQL query
  - Token and timing stats (prompt tokens, completion tokens, execution ms, self-healing status)
- **The 4 Key Tasks to Explain:**
  1. **Schema Pruning (Task 1):** Uses pure-Python word matching and cosine similarity to cut 100 tables down to the 3 relevant ones in $<1\text{ms}$.
  2. **Entity Grounding (Task 4A):** Matches user words (e.g. *"Colombo"*) to database columns (`offices.city = 'Colombo'`).
  3. **Multi-Hop Joins (Task 4B):** Uses graph search to find connector tables (e.g. `Employee_Projects`) so multi-table queries don't break.
  4. **Self-Correction (Task 3):** Tests the SQL using `EXPLAIN`. If the database returns a syntax error, the engine catches it and tells the LLM to fix it.

---

### 🛡️ Component 2 (Member 2 - Navodya): Security & PII Protection
- **Simple Role:** The bodyguard. Blocks dangerous SQL, runs queries safely, and hides private data.
- **Port:** In-process (`packages/security-validation-layer/`) + NER Sidecar on `:5002`
- **Key Inputs:**
  - SQL query string
  - Raw database result rows
  - User role (e.g. `EMPLOYEE` vs `HR_ADMIN`)
- **Key Outputs:**
  - Safety verdict (`safe: true/false`, statement type)
  - Clean masked data table with PII redacted or encrypted
- **Key Keywords:**
  - *Deny-by-default, node-sql-parser, read-only executor, NER sidecar (spaCy), Format-Preserving Encryption (FPE).*

---

### 🏢 Component 3 (Member 3): Tenant Isolation & AST Rewriter
- **Simple Role:** The wall between tenants. Guarantees Tenant 101 can never see Tenant 102's records.
- **Port:** `:8001` | **File:** `demo-application/sqlglot-service/rewriter.py`
- **Key Inputs:**
  - SQL query
  - User's `tenant_id` (e.g. `101`)
- **Key Outputs:**
  - Repaired SQL with `tenant_id = ?` parameter placeholders
  - List of parameter bindings `[101]`
  - Zero-trust verification report (`PASS` / `FAIL`)
- **Key Keywords:**
  - *SQLGlot AST, Deterministic Rewriter, Parameterized Placeholders, Independent Verification Pass.*

---

### 📊 Component 4 (Member 4 - Vonara): Presentation & Forecasting
- **Simple Role:** The business analyst. Turns boring data rows into charts, trend lines, and summaries.
- **Port:** `:8004` | **File:** `demo-application/presentation-service/api.py`
- **Key Inputs:**
  - User question
  - Masked database result rows
- **Key Outputs:**
  - Intent classification (`TEMPORAL_TREND`, `AGGREGATION`, etc.)
  - Vega-Lite chart specifications (bar, line, pie)
  - ARIMA time-series forecast with confidence cone
  - Verified natural language summary
- **Key Keywords:**
  - *Intent Classification, Vega-Lite Grammar, ARIMA / Holt-Winters Forecasting, Anomaly Detection (IQR/Z-score).*

---

### 🌐 Node.js Gateway (The Orchestrator)
- **Simple Role:** The conductor of the orchestra. Connects the frontend to all 4 microservices.
- **Port:** `:5000` | **File:** `demo-application/backend/src/index.js`
- **Key Inputs:** HTTP requests from the browser.
- **Key Outputs:** JSON responses with stage decisions, masked rows, and chart views.
- **Special Feature:** **ResultStore** — Caches masked rows in server memory for 10 minutes tied strictly to the user's session.

---

## 🎯 6. Four Golden Viva Answers (Quick Memory Hooks)

If the examiners ask:

1. **"Why not just tell the LLM in the prompt to filter by tenant_id?"**  
   👉 *Answer:* "Because LLMs suffer from prompt injection, attention drift, and hallucinations. Relying on an LLM for security is unsafe. We let the LLM write a draft query, but Member 3's AST engine deterministically injects and verifies `tenant_id = ?` in code before execution."

2. **"How does your NL-to-SQL engine (Member 1) prevent hallucinations?"**  
   👉 *Answer:* "Through Minimal Schema Pruning (cutting out 80% of unused tables), Contextual Entity Grounding (matching words to actual column values), and Compiler Dry-Runs (`EXPLAIN`) that catch syntax errors and force the LLM to self-heal."

3. **"Where do raw database rows go?"**  
   👉 *Answer:* "Raw rows exist only in server memory for milliseconds during execution. Member 2 masks all PII on the server before rows are saved in the result store or sent to the browser. The user never receives unmasked private data."

4. **"What happens if MySQL crashes during the demo?"**  
   👉 *Answer:* "Both Member 1 and the Gateway have an automatic SQLite fallback. If MySQL is unreachable, the system automatically runs against the local `multitenant_hr.db` without crashing."
