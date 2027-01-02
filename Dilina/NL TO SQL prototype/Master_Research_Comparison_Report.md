# 📘 Master Research & Cross-Stage Comparative Evaluation Report

**Project Title:** Secure Multi-Tenant Natural Language Interface for Database Querying  
**Project ID:** J26-SE-347  
**Research Entity:** Centre of Excellence in AI (CoEAI), SLIIT UNI  
**Author / Component Lead:** Sasmitha A W D (IT23143418) — Member 1: Schema-Aware NL-to-SQL Translation Engine  
**Standardized Foundation Model:** `Qwen/Qwen-2.5-Coder-32B-Instruct` (via OpenRouter Paid Infrastructure)  
**Standard Benchmark Suite:** Spider Cross-Domain Dataset (`dev.json`, Full Evaluation $N = 1,034$ queries)  
**Evaluation Standard:** 100% Yale `test-suite-sql-eval` Metric Standard (Zhong et al., EMNLP 2020)  
**Live Target Enterprise Database:** `NemsuERPNew` (Microsoft SQL Server, 100+ Tables, 330KB DDL)  
**Report Version:** 4.0 (Master Living Empirical Record) — Updated October 5, 2026  

---

## Executive Summary

This Master Document serves as the authoritative, central scientific record for Member 1's research component within the secure multi-tenant NLIDB framework. 

To ensure complete experimental control and eliminate model capability drift, all research stages are standardized on a single high-capability code-specialized model: **Qwen-2.5-Coder-32B-Instruct**. The research systematically evaluates the progression from a naive full-schema baseline to an adaptive, self-correcting, entity-resolved, exemplar-augmented, and actively probed relational translation engine across the entire Spider benchmark suite ($N = 1,034$).

With the completion of **Stage 7 (Precision Value Grounding & Targeted Active Probing)**, the translation core achieved:
* **Official Yale Execution Accuracy (Primary SOTA Metric):** **83.56% (864 / 1,034)**, representing an absolute gain of **+1.26% (+13 queries)** over Stage 5 (82.30%) and **+15.09%** over the unpruned baseline (68.47%).
* **Strict Set Execution Accuracy (Legacy Baseline):** **80.37% (831 / 1,034)**, breaking the 80% ceiling for strict tuple matching (+13 queries over Stage 5's 79.11%).
* **Semantic Result Mismatch Reduction:** Cut result mismatches down to **133** (-21 semantic errors eliminated compared to Stage 5's 154).
* **Zero Syntax Errors:** Achieved **0 syntax errors (0.0%)** across all 1,034 queries through compiler-gated formatting.
* **Flawless Schema Linking:** Maintained **0 schema linking errors (0.0%)** across all 1,034 queries and 140+ database schemas.
* **Pareto-Optimal Token Economics:** Reduced average tokens per query to **575.6 tokens** (down from 638.8 in Stage 5), saving 63.2 tokens per query while improving accuracy.
* **All-Time Peak Across Complexity Tiers:** Reached all-time highs in Easy (**89.74%**), Medium (**82.83%**), Hard (**73.53%**), and Extra Hard (**50.00%**).

---

## Master System Architecture & Pipeline Flow

The diagram below illustrates the end-to-end operational lifecycle of Member 1's translation engine across all developmental stages:

```
                                  [ User Natural Language Query ]
                                                 │
                                                 ▼
             [ Member 3: Access Control & Rule Injection (injected_rules) ]
                                                 │
                     ┌───────────────────────────┴───────────────────────────┐
                     │                                                       │
           STAGE 1: NAIVE BASELINE                              STAGES 2 - 7: PRECISION PIPELINE
                     │                                                       │
        [ Full Unpruned DDL Dump ]                        [ Full DDL Catalog (330KB / 140+ Tables) ]
       (High Tokens / Distractors)                                           │
                     │                                                       ▼
                     │                                  [ STAGE 7: Precision Entity & Value Resolver ]
                     │                                  ├── In-Memory Categorical Index (200 vals/col)
                     │                                  ├── Targeted Active Single-Row Database Probing
                     │                                  ├── Anti-Hallucination Bidirectional Boundary Check
                     │                                  └── Protected Terminal Tables Retention Seed
                     │                                                       │
                     │                                                       ▼
                     │                                  [ STAGE 4B: Relational Graph Mapper ]
                     │                                  ├── Dijkstra Shortest Path Bridge Resolution
                     │                                  ├── Post-Pruning Subgraph Join Path Hints
                     │                                  └── Regex Word-Boundary Terminal Discovery
                     │                                                       │
                     │                                                       ▼
                     │                                  [ STAGE 2 / TASK 1: Schema Extractor ]
                     │                                  ├── Lexical & Jaccard Relevance Scorer
                     │                                  ├── Protected/Bridge Tables Retention Lock
                     │                                  └── Foreign-Key Dependency Graph Closure
                     │                                                       │
                     │                                                       ▼
                     │                                  [ STAGE 5 / TASK 2.5: Exemplar Selector ]
                     │                                  ├── In-Memory TF-IDF Subword N-Gram Index
                     │                                  └── Top-2 Syntactic Relational Blueprints (2.01ms)
                     │                                                       │
                     │                                    [ Pruned Minimal DDL Context ]
                     │                                     (40% - 70% Context Reduction)
                     │                                                       │
                     │                                                       ▼
                     │                                  [ Context-Aware CRP v2 Prompt ]
                     │                                  ├── Minimal Schema + Foreign Key Join Paths
                     │                                  ├── Targeted Column Disambiguation Hints (Max 2)
                     │                                  ├── 2 Few-Shot Exemplars (DAIL-SQL Inspired)
                     │                                  └── Multi-Tenant Isolation Constraints
                     │                                                       │
                     └───────────────────────────┬───────────────────────────┘
                                                 │
                                                 ▼
                         [ Foundation LLM: Qwen-2.5-Coder-32B-Instruct ]
                                                 │
                                                 ▼
                                        [ Raw Candidate SQL ]
                                                 │
                     ┌───────────────────────────┴───────────────────────────┐
                     │                                                       │
           STAGE 1: NO REFINEMENT                               STAGE 3 / TASK 3: REFINEMENT LOOP
                     │                                                       │
                     │                                        [ Compiler Dry-Run Validation ]
                     │                                        ├── SQLite: EXPLAIN <query>
                     │                                        └── MSSQL: SET NOEXEC ON; ...
                     │                                                       │
                     │                                                       ▼
                     │                                            { Dry-Run Compilation Valid? }
                     │                                           ┌───────────┴───────────┐
                     │                                        YES│                     NO│
                     │                                           │                       ▼
                     │                                           │           [ Zero-Cost Spacing Sanitizer ]
                     │                                           │           (Fixes P2ON, T1JOIN in 0.48ms)
                     │                                           │                       │
                     │                                           │           [ Targeted Error Re-prompt ]
                     │                                           │           (Max 2 Iterations)
                     │                                           │                       │
                     │                                           └───────────┬───────────┘
                     │                                                       │
                     ▼                                                       ▼
          [ Candidate Raw SQL ]                                  [ Verified & Cleaned SQL ]
                     │                                                       │
                     └───────────────────────────┬───────────────────────────┘
                                                 │
                                                 ▼
                    [ Member 2: AST Security Middleware & Controlled Write ]
                                                 │
                                                 ▼
                    [ Member 3: JWT Multi-Tenant Isolation Rewriter ]
                                                 │
                                                 ▼
                    [ Member 4: Execution Result & Vega-Lite Charting ]
```

---

## 8-Stage Master Comparative Matrix

All metrics are benchmarked on the exact same $N = 1,034$ Spider validation suite with identical system conditions and foundation model (`Qwen-2.5-Coder-32B-Instruct` via OpenRouter):

| Evaluation Dimension | Stage 1: Base | Stage 2: Prune | Stage 3: Refine | Stage 4: Entity | Stage 4.1: Precision | Stage 5: Exemplars | Stage 7: Probing | Stage 8A: Join Routing (SOTA) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **System Architectural Novelty** | Unpruned DDL Dump | Minimal Extractor | Dry-Run Compiler Loop | Value Scan + Steiner | Silent Invariant + Sanitizer | In-Context Exemplars + Yale | Active Probing + Disambig | Intent Join Routing + Gating |
| **Yale Execution Accuracy (Official)** | *N/A* | *N/A* | *N/A* | *N/A* | *N/A* | 82.30% (851) | 83.56% (864) | **84.24% (871 / 1,034) [SOTA!]** |
| **Strict Set Accuracy (Legacy)** | 68.47% (708) | 66.25% (685) | 77.27% (799) | 70.70% (731) | 77.47% (801) | 79.11% (818) | 80.37% (831) | **81.24% (840 / 1,034) [PEAK!]** |
| **Total Query Failures** | 326 (31.5%) | 349 (33.8%) | 233 (22.5%) | 301 (29.1%) | 231 (22.3%) | 181 (17.5%) | 165 (16.0%) | **161 (15.6%) [-50.6%]** |
| **Schema Linking Errors** | 10 (3.1%) | 11 (3.2%) | 2 (0.9%) | **0 (0.0%)** | **0 (0.0%)** | **0 (0.0%)** | **0 (0.0%)** | **0 (0.0%) [EXTINCT!]** |
| **Join Errors** | 52 (16.0%) | 48 (13.8%) | 25 (10.7%) | 13 (4.3%) | 17 (7.4%) | 15 (8.3%) | 23 (13.9%) | **20 (12.4%) [-3 ERRORS]** |
| **Aggregation Errors** | 32 (9.8%) | 29 (8.3%) | 7 (3.0%) | 83 (27.6%) | 7 (3.0%) | 8 (4.4%) | 9 (5.5%) | **10 (6.2%)** |
| **Syntax Errors** | 121 (37.1%) | 142 (40.7%) | 25 (10.7%) | 50 (16.6%) | 1 (0.4%) | 4 (2.2%) | **0 (0.0%)** | **3 (1.9%)** |
| **Result Mismatches** | 111 (34.0%) | 119 (34.1%) | 174 (74.7%) | 157 (52.2%) | 206 (89.2%) | 154 (85.1%) | 133 (80.6%) | **128 (79.5%) [-5 ERRORS]** |
| **Queries Healed by Refinement** | 0 (No Loop) | 0 (No Loop) | 11 queries | 19 queries | 44 queries | 79 queries | 68 queries | **50 queries** |
| **Avg. Total Tokens / Query** | 425.2 | 358.1 | 362.8 | 528.3 | 507.5 | 638.8 | 575.6 | **596.1 tokens** |
| **Local Pipeline Latency / Query** | 0.0 ms | 4.5 ms | 4.8 ms | 18.06 ms | < 15.0 ms | < 28.0 ms | < 25.0 ms | **< 25.0 ms (SLA Compliant)** |
| **Total Evaluation Wall-Clock** | 2,520s (~42m) | 2,650s (~44m) | 2,544s (~42m) | 2,955s (~49m) | 2,021s (~33.7m) | 1,884s (~31.4m) | 2,344s (~39.1m) | **2,516s (~41.9m)** |

*(Note: Stage 6 Multi-Candidate Consistency Decoding regressed to 79.59% Yale EX with 3x token bloat and was cleanly documented as an empirical ablation on branch `dilina-nl-to-sql-prototype-stage-6-consistency-engine`.)*

---

## Complexity Tier Evolution Across All 8 Stages

| Difficulty Tier | Stage 1: Base | Stage 2: Prune | Stage 3: Refine | Stage 4: Entity | Stage 4.1: Precision | Stage 5: Exemplar | Stage 7: Probing | Stage 8A: Routing (SOTA) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Easy ($N = 458$)** | 84.06% (385) | 83.19% (381) | 85.81% (393) | 77.73% (356) | 81.88% (375) | 88.65% (406) | 89.74% (411) | **89.74% (411) [Zero Regression]** |
| **Medium ($N = 332$)** | 62.65% (208) | 62.05% (206) | 74.40% (247) | 66.87% (222) | 77.71% (258) | 82.53% (274) | 82.83% (275) | **84.04% (279) [+4 queries]** |
| **Hard ($N = 238$)** | 48.32% (115) | 39.50% (94) | 65.13% (155) | 64.29% (153) | 70.17% (167) | 71.01% (169) | 73.53% (175) | **74.79% (178) [+3 queries]** |
| **Extra Hard ($N = 6$)** | 0.00% (0) | 66.67% (4) | 66.67% (4) | 0.00% (0) | 16.67% (1) | 33.33% (2) | 50.00% (3) | **50.00% (3) [Stable]** |
| **Overall Total ($N = 1,034$)** | **68.47% (708)** | **66.25% (685)** | **77.27% (799)** | **70.70% (731)** | **77.47% (801)** | **82.30% (851)** | **83.56% (864)** | **84.24% (871) [+7 net / SOTA!]** |

---

## Key Scientific & Empirical Insights

### 1. Targeted Active Probing Beats Blind Sampling
In Stage 4 and 4.1, categorical discovery was restricted to a static 50-row sample (`LIMIT 50`). If an entity appeared at row 51 (such as car make `'amc hornet sportabout (sw)'`), the engine was completely blind to it. Stage 7 introduced **Targeted Active Probing**, executing a lightweight single-row query (`SELECT col FROM table WHERE col = ? OR col LIKE ? LIMIT 1`) when high-value entities miss the cache. This eliminated data blindness while adding $< 0.5\text{ms}$ local overhead.

### 2. Column Disambiguation vs. The Stage 4 Poisoning Trap
Stage 4 collapsed from 77.27% to 70.70% because it spammed prompts with 1:1 obvious hints (e.g. `-- Grounding: Pets.PetType = 'dog'`). Stage 4.1 retreated to total silence. Stage 7 established the optimal middle ground:
* **Silent Schema Protection:** 1:1 self-evident terms protect tables silently without emitting prompt text.
* **Precise Column Disambiguation:** When a multi-word entity lives in a non-obvious column (e.g. `'amc hornet sportabout (sw)'` in `car_names.Make` rather than `Model`), the engine emits an exact location hint (`-- Value Location: ... is found in column car_names.Make`). This prevented the model from inventing hallucinated joins to `model_list`.

### 3. Bidirectional Anti-Hallucination Boundaries
A critical defect in Stage 4 was loose substring matching (`val in term`), which erroneously mapped a 3-letter value (`'amc'`) to an entire 60-character sentence. Stage 7 enforced strict bidirectional token boundaries: candidate values must account for $\ge 70\%$ of the query term length or match an exact word boundary of length $\ge 4$. This eradicated false-positive column bindings.

### 4. Zero Syntax Errors (0 / 1,034)
Combining the Stage 4.1 compiler-gated spacing sanitizer with Stage 5's structural exemplars and Stage 7's clean CRP v2 prompts reduced syntax errors to **literally 0 (0.0%)** across the entire 1,034-sample suite.

### 5. Enterprise Product Translation (`NemsuERPNew`)
For our research group's enterprise product:
* In multi-tenant databases with 100+ tables, users refer to entities by business codes, vendor names, and customer acronyms.
* Active probing allows the engine to ground un-aliased business terms directly to specific enterprise columns in $< 5\text{ms}$, while strictly scoping queries by `Tenant_ID` to preserve Member 3 multi-tenant isolation.

### 6. Intent-Weighted Canonical Join Routing & Negation Guards (Stage 8A SOTA)
Stage 8A systematically addressed the 23 Join Errors observed in Stage 7, advancing Yale Execution Accuracy to **84.24% (871 / 1,034)** (+7 net queries over Stage 7) and Strict Set Accuracy to **81.24% (840 / 1,034)** (+9 net queries over Stage 7):
* **Healed Relational Subgraphs:** Resolved multi-table join confusion across 28 queries (including the Extra Hard 4-table join Idx 152 in `car_1` and multi-row entity matching Idx 769 in `world_1`).
* **Negation Protection Invariant:** The negation intent detector (`detect_negation_intent`) successfully prevented forced `INNER JOIN`s on negative queries, instructing anti-joins (`WHERE ID NOT IN`).
* **Zero Easy-Tier Prompt Poisoning:** Strict minimal gating (silent when $< 2$ tables are selected) maintained Easy tier accuracy at **89.74% (411 / 458)** with zero degradation.
* **Peak Production Status:** Stage 8A represents our reigning State-of-the-Art benchmark peak and serves as the active production translation core on branch `dilina-nl-to-sql-prototype-stage-8a-join-router`.

---

## Empirical Ablations & Negative Results (Scientific Discovery)

A hallmark of genuine scientific research is the rigorous exploration, documentation, and isolation of architectural hypotheses that produce negative empirical outcomes. Two extensive ablations were conducted to resolve the remaining `DISTINCT` row-multiplicity mismatch ceiling:

### 1. Stage 8B Ablation: Cardinality & DISTINCT Reform (82.98% Yale EX / 79.79% Strict EX)
* **Hypothesis:** Multi-table 1:N joins naturally duplicate primary entities. Adding a prompt guideline (`-- Cardinality Rule: Multi-table joins often produce duplicate rows; use SELECT DISTINCT unless exact multiset duplicates are requested`) will eliminate row multiplicity mismatches.
* **Empirical Outcome:** **82.98% (858 / 1,034)** (-13 queries net regression vs Stage 8A). Diff-in-diff: 40 healed vs 53 regressed.
* **Root Cause:** Unconstrained positive prompting caused pervasive **over-deduplication**. On queries demanding true multiset cardinality (e.g. counting occurrences, aggregate distributions, or natural duplicates in benchmark evaluation), the model stripped valid rows, converting correct queries into false negatives.
* **Isolation:** Cleanly rejected and isolated on branch `dilina-nl-to-sql-prototype-stage-8b-cardinality-distinct`.

### 2. Stage 8C Ablation: Bidirectional Lexical DISTINCT Contract (81.82% Yale EX / 78.92% Strict EX)
* **Hypothesis:** Constraining `DISTINCT` symmetrically—demanding explicit lexical triggers (`different`, `distinct`, `unique`) and strictly prohibiting `DISTINCT` otherwise—will prevent Stage 8B over-deduplication while preserving required deduplication.
* **Empirical Outcome:** **81.82% (846 / 1,034)** (-25 queries net regression vs Stage 8A). Diff-in-diff: 21 healed vs 46 regressed. Aggregation errors exploded from 10 to 24 (+140%).
* **Root Cause (Cognitive Distortion):** 
  1. *Aggregate Function Stripping:* Questions with lexical cues like *"How many different types..."* triggered the positive rule literally, causing the LLM to output `SELECT DISTINCT PetType` instead of `SELECT COUNT(DISTINCT PetType)`.
  2. *Suppression of Implicit Deduplication:* Natural English phrasing implying uniqueness without exact trigger words (*"every student who has a pet"*, *"all makers"*) was blocked by the negative prohibition from emitting necessary `DISTINCT` keywords.
* **Isolation:** Cleanly rejected and isolated on branch `dilina-nl-to-sql-prototype-stage-8c-lexical-distinct`.

### 3. Core Scientific Conclusion on Prompt-Level DISTINCT Micromanagement
Natural language meta-rules in system prompts cannot resolve SQL cardinality polarity. Whether phrased positively (Stage 8B) or bidirectionally (Stage 8C), meta-rules create severe cognitive interference with the LLM's semantic reasoning. Relational cardinality alignment cannot be solved via prompt engineering; it requires post-generation execution AST validation or remains best handled by Stage 8A's uninhibited baseline reasoning.



## 2027-01-02 | Forecast SQL handoff on the Alpha HR schema

Member 1 diagnostic. Five forecast requests and six ordinary controls were translated three times with Qwen 2.5 Coder 32B Instruct on OpenRouter. The FastAPI handler received known prediction flags directly. The model endpoint rejected schema tools (404), including automatic discovery with the large schema. All comparison runs used tools off and pruning on. Production defaults stayed unchanged.

Baseline passed 0/5 forecast SQL reviews and 10/11 compiler checks (24,670 reported tokens). Four queries selected future dates. One failed compilation. The first revision passed 1/5 strict reviews and 11/11 compiler checks (21,787 tokens). Only daily absences met the full criteria. Other errors included an incomplete month, claimed overtime, hire dates for resignations and a day number for quarters.

Final revision passed 5/5 forecast SQL reviews and 11/11 compiler checks (27,707 tokens). The three single-grain cases covered monthly hires, worked overtime minutes and daily absences. Two more complex cases used a 24-complete-month resignation window and quarterly hires. Historical instructions, calendar cutoffs and metric-specific date hints replaced forecast wording only for classified prediction reads.

All five final queries matched expected synthetic MySQL aggregates exactly (60, 60, 60, 24 and 20 rows). All qualified for the gateway history cap. Member 4 identified period_start and observed_value for all five. Four readiness verdicts were READY. Synthetic daily absences yielded LOW_SIGNAL. No prediction output was scored.

All six ordinary SQL controls preserved their meaning across runs. Active counts, probation dates and status counts were straightforward. Monthly hires used capacity data, overtime used payroll and the 30-day hire filter lacked an upper bound. These are unresolved baseline risks. No ordinary execution accuracy estimate was made.

This is a small development set reused for tuning. It does not measure Spider accuracy, live classification, end-to-end authorization, real HR results or generalization. Evidence is in demo-application/docs/forecast-history. Next evaluate unseen questions including headcount snapshots, grouped requests and sparse periods.
