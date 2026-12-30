# Phase 6 | HRMS demo | 2026-12-30

DeepSeek V4.1 Flash 1214 on OpenRouter, local MySQL, admin policy 101. Configuration B with only Enhanced Accuracy varied. Grounding and tools on, pruning off, no custom glossary. One paired run per question, alternating order with up to four concurrent pairs. These are the same 30 development questions as the tools comparison, not a held-out test or the controlled Qwen research benchmark.

Exact match compares sorted result rows via the secure gateway, ignoring aliases and retaining duplicate rows and column order. Blocked, unanswered and unavailable cases stay in the denominator. Assisted includes simulated confirmation of a matching full title for #25, #28 or #29 only if offered. Automatic excludes any result requiring a choice. Timings cover draft requests including lookups and reviews but exclude human thinking and execution. P95 uses nearest rank.

| Metric | OFF | ON |
|---|---:|---:|
| Exact match including assisted | 24/30 | 26/30 |
| Automatic matches | 24 | 23 |
| Questions requiring selection | 0 | 3 |
| Scalar | 13/14 | 13/14 |
| Grouped | 7/10 | 7/10 |
| Job title joins | 4/6 | 6/6 |
| Total seconds | 116.553 | 196.131 |
| Total tokens | 258,567 | 509,595 |
| Total tools | 4 | 4 |
| Total retries | 1 | 0 |
| Total reviews | 0 | 31 |
| Total corrections | 0 | 1 |
| Total review tokens | 0 | 261,513 |
| Mean draft seconds | 3.885 | 6.538 |
| Median draft seconds | 2.241 | 4.522 |
| P95 draft seconds | 9.512 | 15.980 |

Only ON matched [25, 28]

Only OFF matched []

| ID | Question | OFF | ON | ON choices | ON corrections |
|---|---|---|---|---:|---:|
| 1 | How many employees are there across all statuses? | match | match | 0 | 0 |
| 2 | Count employees with ACTIVE status | match | match | 0 | 0 |
| 3 | Count employees on probation by employment status | wrong_result | wrong_result | 0 | 0 |
| 4 | How many employees were hired in 2023 regardless of status? | match | match | 0 | 0 |
| 5 | Count employees hired during Q2 of calendar year 2024 | match | match | 0 | 0 |
| 6 | How many employees have no assigned manager? | match | match | 0 | 0 |
| 7 | List each gender and its count of employees including all statuses | match | match | 0 | 0 |
| 8 | List each employment status and its count of employees including all statuses | match | match | 0 | 0 |
| 9 | List each employment type code and its count of employees including all statuses | BLOCKED | BLOCKED | 0 | 0 |
| 10 | List each marital status and its count of employees including all statuses | SQL_GENERATION_FAILED | BLOCKED | 0 | 1 |
| 11 | List each gender and its count of candidates including all statuses | match | match | 0 | 0 |
| 12 | List each candidate source and its count of candidates including all statuses | match | match | 0 | 0 |
| 13 | List each project status and its count of projects including all statuses | match | match | 0 | 0 |
| 14 | List each project type and its count of projects including all statuses | match | match | 0 | 0 |
| 15 | List each department type and its count of departments including all statuses | match | match | 0 | 0 |
| 16 | List each job level code and its count of job positions including all statuses | BLOCKED | BLOCKED | 0 | 0 |
| 17 | Count candidates with zero years of experience | match | match | 0 | 0 |
| 18 | How many candidates came from referrals? | match | match | 0 | 0 |
| 19 | Count candidates with at least five years of experience | match | match | 0 | 0 |
| 20 | How many active billable projects are there? | match | match | 0 | 0 |
| 21 | Count completed internal projects | match | match | 0 | 0 |
| 22 | Count departments without a parent department | match | match | 0 | 0 |
| 23 | Count active job positions | match | match | 0 | 0 |
| 24 | How many job positions are at level L3? | match | match | 0 | 0 |
| 25 | Count employees with the exact job title Lead QA Eng across all employment statuses | wrong_result | match | 1 | 0 |
| 26 | Count employees with the exact job title Senior Data Engineer across all employment statuses | match | match | 0 | 0 |
| 27 | Count employees with the exact job title Cloud Engineer across all employment statuses | match | match | 0 | 0 |
| 28 | Count employees with the exact job title Principal Cloud Eng across all employment statuses | wrong_result | match | 1 | 0 |
| 29 | Count employees with the exact job title Lead Data Eng across all employment statuses | match | match | 1 | 0 |
| 30 | Count employees with the exact job title Senior Cloud Engineer across all employment statuses | match | match | 0 | 0 |

## Interpretation of this run

Keep Enhanced Accuracy off by default. All 27 questions without choices had identical success flags in both modes (23/27). Both gains came on simulated selections. Lead QA Eng (#25) returned 0 off and the expected 62 on. Principal Cloud Eng (#28) returned 0 off and the expected 58 on. Lead Data Eng (#29) matched in both, with a choice required on. These tests assume the user wants the full title even though the prompt asks for an exact abbreviation.

All 30 final AI reviews passed, including four strict misses. Only #10 received a reviewer correction. The final JSON_TABLE query was blocked by the tenant stage. OFF failed to generate for #10, so its token usage is unknown and the OFF total covers 29 responses. Reported tokens are not an invoice. For #9 and #16 both arms used catalog joins with a tenant decision of CANNOT_REPAIR. For #3 both produced the correct probation count plus an extra status column. Keep this as a strict miss and clarify the wording before a future test.

Verified all 59 available SQL drafts in a second local gateway replay. No outcome changed. These small paired results do not isolate the reviewer effect or establish 99% accuracy. A useful follow-up would compare label selection alone with label selection plus review on unseen questions including dates, definitions and multi-table aggregation.

## Reproduction

From the demo root run `python docs/report_accuracy.py` for the offline table. `python docs/compare_accuracy.py` checks local reference results. The --live option makes paid model requests for missing pairs. Archive the JSONL before a separate experiment. The summary script regenerates the metrics and question table only.
