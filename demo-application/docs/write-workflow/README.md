# Data modification workflow (UPDATE / DELETE / INSERT)

Reads run straight through the secure pipeline. A data change never does. It is
checked, simulated, confirmed by the requester and approved by a higher role
before anything is committed.

```
 1  NL request            "Update the last name of employee 100003 to Perera"
 2  Intent + SQL          /api/write/intent (deterministic verb detection)
                          /api/generate-sql -> NL service /api/v1/translate-write
 3  Permission check      /api/write/simulate  (writeGuard.js)
 4  Simulation            BEGIN -> before image -> write -> after image -> ROLLBACK
 5  "Is this what you     before/after rows shown to the requester (masked)
     expected?"  Yes/No   No  -> /api/write/simulations/discard (nothing saved)
 6  Save                  Yes -> /api/write/requests  (system DB, status PENDING)
 7  Route                 approver role from backend/src/config/writeApproval.json
 8  Approver dashboard    #/requests  -> /api/write/approvals
 9  Approve -> execute    /api/write/requests/:id/approve  (re-verify, commit, audit log)
10  Notify requester      /api/write/my-requests  (done / pending / rejected)
```

## Permission checks (step 3)

`backend/src/services/writeGuard.js` runs these in order and stops at the first failure:

| Check | Refuses |
|---|---|
| SQL safety (AST) | stacked statements, tautologies, comments, UPDATE/DELETE without WHERE, multi-table writes, JOINs, subqueries, `INSERT ... SELECT`, `ON DUPLICATE KEY UPDATE`, functions in written values other than `NOW()`-style constants |
| Operation permission | an operation missing from the policy's `allowedOperations` |
| Approval route | roles with no approver in `writeApproval.json` |
| Table & column access | tables outside `allowedTables` (and optional `writableTables`), denied columns, columns outside optional `writableColumns`, and any UPDATE of a scoping column such as `tenant_id` |
| Tenant & row scope | writes to tables without `tenant_id` (shared reference data), and INSERT rows whose `tenant_id` or row-rule values differ from the user's scope |
| Final SQL verification | a scoped statement that fails validation again, or changes when scoped a second time |

The gateway adds the scope itself: `tenant_id = <user.tenantId>` and every
policy `rowRules` / `requiredFilters` entry for the target table are ANDed into
the UPDATE/DELETE `WHERE` clause (an original `OR` is wrapped in parentheses
first), or written into every INSERT row. Only this scoped statement is
simulated, stored and executed.

## Simulation and execution (steps 4 and 9)

`writeSimulator.js` runs the scoped statement on the customer MySQL database in
a `REPEATABLE READ` transaction, on InnoDB tables only (ROLLBACK does nothing on
MyISAM). The simulation always rolls back. These are refused:

- writes that affect 0 rows, or UPDATEs that match rows but change no value
- writes that affect more than `maxAffectedRows` rows (default 50)
- statements the database itself rejects (check constraints, foreign keys, NOT NULL)

On approval the stored SQL is checked again with the requester's stored policy.
It must give the same scoped SQL and the same hash. It then runs in a new
transaction, which commits only if the affected-row count **and** a hash of the
before-image still match the simulation. Otherwise it rolls back and the
request becomes `FAILED` ("the rows changed after approval").

The preview drops columns the requester's policy denies and masks PII for the
requester's role, as for read results. Literal values the requester typed are
shown unmasked in the "after" row.

## Approval routing

`backend/src/config/writeApproval.json`:

| Requester role | Approved by |
|---|---|
| EMPLOYEE | MANAGER or higher |
| MANAGER | ADMIN |
| ADMIN | another ADMIN |

The approver must be in the same tenant and must not be the requester. Pending
requests expire after `requestTtlHours` (72). An unconfirmed simulation expires
after `simulationTtlMinutes` (15).

## System database

Requests, their audit log and notifications are stored in a separate SQLite
file, `backend/data/system.db` (override with `SYSTEM_DB_PATH`). It is never in
the customer database and is git-ignored. It stores the NL query, the generated,
submitted and scoped SQL, the permission checks, the masked preview and the
requester and policy JSON. Raw row values are not stored; the before-image is
kept only as a hash.

| Table | Contents |
|---|---|
| `write_requests` | one row per confirmed request, with status `PENDING → EXECUTING → EXECUTED / FAILED`, or `REJECTED` / `EXPIRED` |
| `write_request_events` | audit log: `SIMULATED`, `CONFIRMED_BY_REQUESTER`, `ROUTED_FOR_APPROVAL`, `APPROVED`, `REJECTED`, `EXECUTED`, `EXECUTION_FAILED`, `EXECUTION_REFUSED`, `EXPIRED` |
| `notifications` | status messages for the requester (`pending`, `done`, `rejected`, `failed`, `expired`) |

`node:sqlite` needs Node.js 22.13+, or the `--experimental-sqlite` flag that
`npm start` / `npm test` already pass.

## Try it

1. In `#/pipeline`, paste `employee-write.policy.json` as the user policy and
   `employee-requester.user.json` as the authenticated user.
2. Ask: `Update the last name of employee 100003 to Perera`. Click **Generate
   SQL**, then **Continue to SQL**, then **Check permission & simulate**.
3. Review the before/after rows, then answer **Yes, send for approval**.
4. Open `#/requests` (top bar link), paste `manager-approver.user.json` and
   approve or reject the request under **Awaiting my approval**.
5. Switch back to `employee-requester.user.json` on the same page. **My
   requests** and **Notifications** show `done` or `rejected`.

With `read-only.policy.json` the same request stops at **Operation permission**
and nothing is simulated.

## Limitations

- Identity is the pasted user JSON, as everywhere else in this demo. Any user
  who pastes an approver's JSON can approve. A real deployment needs
  authenticated identities.
- Writes need MySQL. With `DB_TYPE=sqlite` the workflow returns
  `WRITE_ENGINE_UNAVAILABLE`.
- Unconfirmed simulations are held in memory, so a backend restart drops them.
  Confirmed requests are stored in the system database and survive restarts.
- The NL-to-SQL service must be restarted to expose `/api/v1/translate-write`.
