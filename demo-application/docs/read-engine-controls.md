# SELECT engine controls

Open [the demo pipeline](http://127.0.0.1:3000/#/pipeline) and expand **Engine configuration** below inputs A to D. The controls apply to read drafts. The write workflow has its own rules and does not accept these settings.

The browser stores the switch preferences and maximum retries for this origin. Restore defaults enables all switches except pruning and resets the retry limit to two. Changing settings clears an old draft and any pending record or value selection. A disabled prerequisite pauses its dependents without overwriting their preferences.

## What the switches do

| Switch | Effect |
| --- | --- |
| Schema caching | Reuse the rendered catalog when live metadata and permissions still match. The service checks metadata on every request. |
| Schema compression | Group columns by type and shorten foreign keys in the model prompt. Turning this off renders table definitions with columns and foreign keys. |
| Relevance ranking | Score tables internally. Switching this off pauses reordering and pruning. |
| Schema reordering | Put higher-scoring tables first without injecting recommendations. |
| Schema pruning | Select a smaller set of tables for the first prompt. Off by default. |
| Enhanced Accuracy | Checks outputs, declared joins and duplicate aggregation risks. Also checks filters against permitted labels when Value grounding is on. Both app interfaces enable this by default. The service default for standalone research requests stays off. A separate AI review can correct the draft twice. The security pipeline always applies. |
| Record lookup | Ask for a record choice before generation when a recognized name is ambiguous. A supplied selection is rechecked. |
| Value grounding | Search up to three permitted fields through the gateway. Up to four business labels or matching supplied employee names and work contacts can reach the model. Work phones require WORK_PHONE. Personal phones, salaries, national IDs, bank details and passwords are excluded from value lookup. This does not redact the question itself. A confirmed record takes precedence. |
| Relationship mapping | Include join paths for connected tables identified in the question or lookup. Foreign keys remain in the schema even when this is off. |
| Use business context | Include relevant terms from input D. Turning this off leaves the editor text intact. |
| Dynamic date | Supply the server date and UTC offset on every read, including retries and independent review. Explicit dates take precedence. |
| AI schema tools | Let the model search names, describe a table or inspect relationships in the permitted catalog. No arbitrary SQL or row access. |
| Compiler validation | Check the draft with the database compiler. Turning this off pauses automatic refinement and targeted inspection. |
| Targeted inspection | Supply permitted metadata about missing references during repair. Requires automatic refinement. |
| Auto-refinement | Attempt corrections after a failed compiler check. The retry selector allows one to five. Turn this off for zero retries. |

## Enhanced Accuracy in Phase 1

Under **Engine configuration → Lookup and context**, turn on **Enhanced Accuracy** and leave **Value grounding** enabled. This changes read drafts only. The browser remembers the switch. Restore defaults enables Enhanced Accuracy. The updated demo migrates earlier preferences once and enables review during migration.

| Test question using the admin fixture | Expected before SQL generation |
| --- | --- |
| Show me Lead Data Eng employees | A clear phrase expands to Lead Data Engineer. |
| Show me Data Eng employees | Choose a title or keep the original text. |
| Count employees with the exact job title 'Lead Data Eng' | Confirm the replacement even if only one title matches. |

The gateway searches up to three permitted fields. It scores business labels by word order, prefixes and a single edit in a longer word. It treats a full 201-row label search as incomplete. A partial phrase, competing expansions or an incomplete search for the relevant field require confirmation before substitution. The picker offers up to eight alternatives and the original wording. Edit the question to narrow the search. Confirmed record lookups still take precedence.

The gateway repeats the permission checks and search after selection. A choice that no longer matches is rejected. Up to four resolved values travel with the draft. Step 2 shows what the gateway supplied. Phase 2 checks whether the draft used that value.

## Enhanced Accuracy in Phase 2

Step 2 shows **Meaning checks** separately from the compiler. The SQL service parses a single SELECT using SQLGlot. It compares equality and IN filters against the values from the authorized gateway lookup, including choices confirmed by the user. It does not read arbitrary database values or assume an empty result is an error. With grounding off, only output checks run.

For supported English questions it checks counts, detail lists and explicitly named schema fields. Passed applies only to the listed checks. Unsupported expressions or complex queries can show Partial or Not checked. A mismatch uses the existing refinement budget when enabled. With compiler validation or auto-refinement off, the report remains visible without new retries. Editing SQL clears the displayed assessment. Policy checks always run at execution.

Local regression check with simulated model responses and real MySQL: for the admin fixture, counting Lead Data Eng employees returned 0 with the abbreviated literal and 68 after one correction to Lead Data Engineer. Both statements compiled and passed secure execution. This verifies the check and retry mechanism, not live model accuracy.

## Enhanced Accuracy in Phase 3

The same switch enables join checks for flat SELECT drafts. Foreign keys describe the column pairs to join. Primary and unique keys tell the checker when a join can match at most one row. The service loads this extra metadata only in enhanced mode, keeps only whole permitted keys, and leaves the prompt schema unchanged.

In Step 2 look under **Meaning checks**. A missing part of a recognized composite key or a likely repeated count or sum uses the existing refinement budget. No additional model call is needed when the checks pass. Detail queries may legitimately repeat a parent row. Unsupported joins, uncertain count subjects, and potentially weighted averages require review. A complete key alone cannot establish which of several business relationships the question intended.

Try **Count employees with bonuses** using the admin fixture. In a controlled replay with scripted model replies and real MySQL execution through the security gateway, COUNT(*) returned 13,341 joined rows. One retry switched to COUNT(DISTINCT e.employee_id) and returned 4,397 employees within the tenant. For **Count bonuses for employees**, counting the bonus rows is appropriate. These results test a specific failure mode and do not establish overall accuracy.

## Enhanced Accuracy in Phase 4

In D try `{"terminology":{"freshers":"Employees who joined within the last 90 days","active staff":"Employees with employment_status ACTIVE","phone number":"Personal mobile"}}`. Ask **Count freshers** with Enhanced Accuracy, Business context and Dynamic date enabled. Step 2 lists the expected hire date range under Meaning checks. Only definitions selected for that question are checked. Omitting D leaves the model free to interpret custom terms.

Last month means the previous complete calendar month unless an applicable definition supplies a supported alternative. Last N days includes today and the previous N minus one calendar dates. Date checks use the same server date as generation. They cover simple bounds, BETWEEN on date fields, and common MySQL date arithmetic. A mismatch can trigger the existing correction loop. Unsupported or conflicting definitions, ambiguous date fields and complex expressions may need manual review. The checker also recognizes simple status equalities, work phone and personal mobile mappings, and direct requests for a sum, average, minimum or maximum.

Controlled admin MySQL replay with scripted model replies for Count freshers: 30 and 90 days both returned zero on the live date. With the reference clock fixed to March 15, 2024, the same two windows returned 76 and 260 respectively. The wrong window triggered one correction. No live model accuracy inference follows from this replay.

## Enhanced Accuracy in Phase 5

Every generated read draft with the switch enabled gets a fresh review call to the configured model after ordinary checks. The reviewer receives the permitted schema, current SQL, question, applicable context, grounded values, rules and check failures. It does not receive execution results or the generator conversation. An independent request can still repeat a mistake made by the same model.

Step 2 separates compiler and meaning checks from **AI review**. Each reviewer correction is rechecked and reviewed again. The default cycle allows two ordinary retries shared across drafts and two reviewer corrections. Changing the ordinary retry limit affects only the former. The review panel shows corrections, reasons, time and tokens. Total generation time and token counts include review. Editing clears the displayed assessment.

Only a reviewer clarification about missing information opens a reply field. Choose **Apply clarification and regenerate** to append the reply. Both apps recheck confirmed choices against the original lookup and current permissions, then send the full clarified question to generation and review. Repeated prompts and more than three reviewer questions stop the cycle. A pass conflicting with validation can trigger one reconsideration while correction budget remains. Unresolved technical failures block execution without requesting user input. A failed review service or invalid answer pauses for regeneration. Automatic secure queries also stop before execution. Existing selected-record verification still blocks an unverified identity from being released.

2026-12-30 local MySQL check with scripted model responses. For count of employees in department 1 the initial SQL omitted the department and returned 6,505. One reviewer correction added the filter and returned 36. Both statements passed the compiler. This tests integration only.

## Reading the results

Step 2 shows the final draft. Editing it resets the compiler label. A compiler pass only means the database accepted the statement for planning. Check that the results answer the question. Validate & execute checks the editor contents through the existing safety, tenant, authorization and masking pipeline. It does not regenerate SQL.

Expand **Generation details** to see which stages ran, input and output tokens, retry tokens and schema tool calls. Table counts describe the initial permitted schema. A fallback may start with a catalog of names and zero complete definitions.

The service estimates prompt size conservatively using UTF-8 bytes and reserves room for output. It uses an optional NL_CONTEXT_TOKENS override, otherwise 1,048,576 for the pinned OpenRouter DeepSeek V4.1 Flash 1214 model and 32,768 for other models. If the budget is exceeded, the service uses discovery for that request even if tools are off. The saved setting stays unchanged. Discovery is limited to six calls and nine model rounds with a 100-second time budget. A provider with tool support is required for discovery.

## Reproduce the HRMS check

1. Load the matching admin policy, user and rules from docs/hrms-policy-variants. Leave D blank.
2. Ask “give me the list of  lead qa Eng”. Generate the SQL and review the table counts and compiler status.
3. Validate and execute. On the original local fixture the admin policy permits 64 of 68 tables. A trusted query found 62 employees for Lead QA Engineer. Compare employee IDs as well as counts.
4. For a compact comparison, turn off ranking, relationship mapping, value grounding and AI schema tools. Leave compression on. Generate a new draft. Restore defaults when finished.
5. Repeat with a misspelled name, a relative date and a custom definition. Compare answers against the same database and account. The single HRMS replay does not establish general accuracy.
