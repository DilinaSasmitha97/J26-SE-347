## HRMS demo headless comparison, 2026-12-29

DeepSeek V4.1 Flash 1214 via OpenRouter, admin 101, 64 permitted tables. All default switches except tools varied. Pruning off, grounding enabled, no custom glossary. Demo experiment separate from controlled Qwen research. One paired run per question with alternating order and up to four pairs concurrent. Draft latency includes gateway lookups and retries, excludes execution. Exact comparison sorts rows, ignores aliases and preserves column order. References and drafts went through secure-query. See compare_tools.py and tools-comparison.csv. Run from demo root without --live for references only. --live incurs charges and resumes tools-comparison.jsonl by case ID and flag. Use a fresh results file for a new experiment.

| Tools | Overall | Scalar (1-6,17-24) | Grouped (7-16) | Join (25-30) | Mean seconds | Median | P95 | Tokens |
|---|---|---|---|---|---|---|---|---|
| Off | 25/30 | 13/14 | 8/10 | 4/6 | 2.947 | 2.506 | 4.357 | 221621 |
| On | 27/30 | 13/14 | 9/10 | 5/6 | 2.883 | 2.450 | 6.579 | 248739 |

Both #3 outputs grouped the probation count with its label, an ambiguous question. Tenant checks refused employment_types (#9 off) and job_levels (#16 both) without trusted ownership. Grounding matched all six title requests per configuration. Local replay returned both shorter and full titles. #28 off and #29 both used literal Eng. The one refinement (#29 on) did not fix the title. The only tool call (#20 on) gave no observed win. The two gains were on zero-call requests. Tentatively prefer on for accuracy, repeat on broader workloads before attributing any difference to tools. Test ranking exact multi-token label matches first next.
