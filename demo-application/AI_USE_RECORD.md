# 📝 Comprehensive Statement of Generative AI Usage
**Project Title:** Secure Multi-Tenant Natural Language Interface for Database Querying  
**Project Identifier:** J26-SE-347  
**Research Entity:** Centre of Excellence in AI (CoEAI), Sri Lanka Institute of Information Technology (SLIIT)  
**Academic Year:** 2026  
**Research Group (All 4 Members):**
- **Member 1 (Lead Component):** Sasmitha A W D (IT23143418) — Schema-Aware NL-to-SQL Translation Engine
- **Member 2:** Navodya P G D (IT23144330) — AST Security & PII Protection Layer
- **Member 3:** Jinajith H P (IT23143890) — Multi-Tenant Isolation & AST Rewriting Engine
- **Member 4:** Vonara D K K (IT23126756) — Data Presentation & Predictive Analytics Layer

---

## 🏛️ 1. Formal Declaration of Research Authorship & AI Usage

In accordance with institutional academic integrity policies, university guidelines on ethical AI tool usage, and international research standards (including IEEE and ACM authorship directives):

1. **Role of Generative AI Across the Project:**  
   Generative AI tools (including large language model coding assistants) were actively utilized throughout this research project as software development and productivity aids:
   - To assist in drafting, implementing, and refining code lines across all components and microservices.
   - To assist in writing data-generation scripts and producing synthetic records for the **10-million row multi-tenant benchmark MySQL database** used to stress-test system throughput and latency.
   - To assist in drafting boilerplate structures, regular expressions, and unit test harnesses.

2. **Inline Human Review & Verification:**  
   **Every single line of code generated or suggested with AI assistance was reviewed inline, line-by-line, by the student researchers.** No code was accepted passively or blindly. The team manually inspected, debugged, tested, and validated all logic to ensure complete algorithmic comprehension and correctness.

3. **Full Intellectual Ownership & Accountability:**  
   The student researchers take 100% intellectual, technical, and academic responsibility for every line of code, database table, query, and configuration in the project.

---

## 📊 2. Project-Wide Record of Generative AI Usage

The table below provides a complete and transparent breakdown of where Generative AI was utilized across the research project and the corresponding human review protocol applied:

| Project Area | AI Assistance Description | Human Review, Verification & Validation Protocol |
|---|---|---|
| **10-Million Row Synthetic Database Seeding** | AI was used to draft data generation scripts (Python Faker scripts and bulk SQL insert scripts) to seed the **10-million row multi-tenant benchmark MySQL database** (`multi_tenant_hr` and enterprise scale testbeds) to simulate heavy enterprise load under multi-tenant conditions. | **Verified data integrity inline.** Reviewed schema foreign key consistency, checked realistic distribution parameters across tenants (Tenant 101, Tenant 102), and validated that data partition keys (`tenant_id`) were correctly populated across all 14 tables. |
| **Member 1: NL-to-SQL Translation Engine** (`nl-to-sql-service/`) | AI was used to assist in drafting code lines for schema DDL parsing, N-gram cosine similarity calculation, BFS Steiner tree multi-hop traversal, prompt assembly, and the compiler dry-run loop. | **Reviewed every code line inline.** Step-by-step manual debugging of graph traversal logic, verification of mathematical similarity formulas, testing of `EXPLAIN` compiler error categorization, and live validation against MySQL and SQLite. |
| **Member 2: Security & PII Protection Layer** (`security-validation-layer/`) | AI was used to assist in drafting code lines for `node-sql-parser` AST safety checks, regular expression pattern definitions for PII detection, and masking/FPE functions. | **Reviewed every code line inline.** Audited SQL safety rules to ensure dangerous statements (`DROP`, `ALTER`, `TRUNCATE`) are strictly blocked, inspected regex edge cases, and manually tested role-based masking outputs. |
| **Member 3: Multi-Tenant AST Isolation Layer** (`sqlglot-service/`) | AI was used to assist in drafting code lines for SQLGlot AST inspection, table alias traversal, and deterministic query rewriting. | **Reviewed every code line inline.** Hand-verified the logic for placing mandatory `tenant_id = ?` filters in `WHERE` vs outer join `ON` clauses, audited parameter placeholder extraction, and validated two-pass zero-trust verification. |
| **Member 4: Presentation & Forecasting Layer** (`presentation-service/`) | AI was used to assist in drafting code lines for intent classification rules, declarative Vega-Lite chart JSON schemas, and ARIMA/Holt-Winters forecasting calls. | **Reviewed every code line inline.** Manually verified statistical bounds (95% confidence intervals), checked anomaly detection logic (IQR/Z-score formulas), and validated rendered chart layouts against real query outputs. |
| **API Gateway & Orchestration Backend** (`backend/`) | AI was used to assist in drafting code lines for Express routing, request validation schemas, in-memory result caching, and multi-service HTTP orchestration. | **Reviewed every code line inline.** Tested API endpoints, verified session-bound result caching with 10-minute TTL, and audited error-handling middleware. |
| **Integrated Frontend Prototype** (`frontend/`) | AI was used to assist in drafting code lines for React components, state hooks, styling, and Monaco-style SQL review interfaces. | **Reviewed every code line inline.** Manually verified the 3-step user workflow, inspected UI state transitions, and confirmed proper display of verification checkmarks and charts. |

---

## 🔬 3. Integrity of Empirical Evaluation & Results

While Generative AI was used to assist in writing code and data generation scripts:

1. **No Fabricated Benchmark Data:**  
   All reported accuracy numbers, execution metrics, token consumption counts, and latency figures in research reports and test suites were **empirically collected by physically executing the code** on real hardware against benchmark suites (such as the Spider cross-domain benchmark, MySQL 8.x, and local test runners). No performance results were synthesized, fabricated, or predicted by AI.

2. **Empirical Validation Through Testing:**  
   Every component was validated through real execution test scripts (e.g., `test_mysql_dialect.py`, `test_tenant_isolation.py`, `test_data_presentation.py`, and `test_execution_boundary.py`).

3. **Active Technical Defense:**  
   The team did not treat AI as a black box. Each member has studied, verified, and can independently explain, whiteboard, and defend every algorithm, data structure, and line of code belonging to their respective component.

---

## 👥 4. Researcher Sign-Off & Collective Accountability

The undersigned student researchers jointly confirm that this document is an honest, accurate, and transparent account of Generative AI utilization in project **J26-SE-347**:

- **Member 1 (Sasmitha A W D - IT23143418):** NL-to-SQL Translation Engine & Schema Intelligence  
- **Member 2 (Navodya P G D - IT23144330):** AST Security Validation Layer & Real-Time PII Masking  
- **Member 3 (Jinajith H P - IT23143890):** Multi-Tenant Isolation & AST Rewriting Engine  
- **Member 4 (Vonara D K K - IT23126756):** Data Presentation, Vega-Lite Visualization & Forecasting  

**Date:** October 2026  
**Institution:** Centre of Excellence in AI (CoEAI), Sri Lanka Institute of Information Technology (SLIIT)  
