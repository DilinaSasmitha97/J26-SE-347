# Alpha presentation app

From the repository root in PowerShell run `.\full-product\start.cmd`. Wait for “Alpha ready”, then open [Alpha](http://127.0.0.1:3210). Use Ctrl+C in the launch terminal to stop. Run one instance at a time and close any running demo first.

This uses the existing Windows demo installation, Node 22.12, the four Python virtual environments, frontend and backend dependencies, configured providers and local Alpha MySQL. The launcher installs its own dependencies if absent and builds the interface locally. Ports 3210, 5002, 8000, 8001 and 8004 must be free.

## Boundaries

Change the display name and SVG filename in `brand.json` and put the icon alongside that file. Rebuild with `npm run build` and refresh. The sidebar, welcome mark, replies, page title and browser icon share this branding. The Alpha database selection is independent.

This read-only presentation uses the default admin on a trusted local computer. Anyone with access to that local session can use its permissions. Keep it off public networks and tunnels. No production sign-in is included.

- `server.cjs` starts loopback services and imports the demo gateway. A short-lived signed token carries the default identity to the private listener. The public app only serves bundled files and accepts questions or clarification replies.
- `pipeline.cjs` calls the existing write check, classification, draft, secure execution and stored-result endpoints. It uses the demo admin files and engine defaults. Forecasting, anomalies, summaries and charts depend on the existing provider and the returned data. An unavailable prediction is never filled in.
- `app.jsx` and `app.css` render the question, results, Vega charts and interactive tables. The last 40 questions stay in tab memory until cleared or refreshed. Only a single-use five-minute clarification ticket continues a question.

## Checks

Alpha always requests Enhanced Accuracy. A read requires a passed independent review before execution. The demo retains its own toggle. Both applications use the shared draft generator with a normal ceiling of 10,240 tokens and one fresh attempt up to 12,288 on a reported cutoff, subject to remaining context, rounds and time. Partial responses are discarded. This does not change the presentation service's separate answer budgets.

Run `node browser.cjs --clarify --live` to exercise live name resolution and a chart request. The test answers the reviewer if it asks about employee scope.

Inside this folder run `npm test` for offline wiring tests. With the product running, `node browser.cjs --live` uses Edge, sends a real aggregate question to the configured services and captures screenshots in ignored `qa/`. Treat those files as sensitive and remove them after inspection.
