# TENSYMP 2027 · Version 7 production script
Discussion draft. No media generated. The headings below are editing notes. Show each action as the narrator describes it. No separate feature lists, chapter slides, permanent footer, second AI reference or exhibit invitation. Allow the viewer time to read. Speak MySQL as “My S Q L”.

## 00–12s · Opening

**Product input**

How many payments went out in March 2026, and how many different employees were paid?

**Narration**

How do we make organizational data accessible to everyone who needs it, while ensuring they only see what they’re authorized to see? That’s the question behind our research.

**Picture**

Open inside Alpha. Start typing after a beat. Let the first clause land before the full question appears. Submit at 10s. No title slide.

## 12–35s · 1 · Query accuracy

**Narration**

We built our prototype for MySQL. In March, 3,501 payments went to 3,472 people. Our engine finds the relevant records and checks the query against the original question. That distinction matters. Someone who received two payments should only count once in the headcount.

**Picture**

12–19 Hold the returned figures side by side. 19–29 Show a brief query validation cue, then animate the difference between counting payment records and counting distinct people. Separate the 29 additional payments from the grid. 29–35 Return to the two values. No invented error, duplicate-person count or accuracy score.

## 35–55s · 2 · Security and privacy

**Product input**

Which three banks handled the most payroll payments in March 2026? Show the number of payments for each.

**Narration**

Which banks handled the most payments? Our security checks block unsafe requests and enforce access permissions. We can see how many payments each bank handled. Account numbers are off limits. We can also mask sensitive details before the results appear.

**Picture**

35–42 Type and submit. 42–48 Switch from the bar chart to the table. Hold Harbor Trust Bank 460, Summit Peoples Bank 455, Crescent National Bank 453. 48–55 Cut to an illustrated payroll statement. Keep the bank visible, show the account field locked, then demonstrate full redaction on a dummy field in a separate masking illustration. Never show real account details.

## 55–78s · 3 · Tenant isolation

**Product input**

How many employees are there in total?

**Narration**

Several companies can share one database. We verify which company you belong to, build that boundary into the query, then check it before the query runs. Within one company, permissions narrow the view further. HR sees the whole workforce. A manager sees just their department.

**Picture**

55–65 Animate three companies sharing a database. Only records for the signed-in company move into the result. 65–70 Enter the question once. 70–78 Match cut between recorded answers for the same company. HR administrator 6,505 and Department manager 267. Brief role labels only. No live account switch or second tenant implied.

## 78–108s · 4 · Visualization and forecasting

**Product input**

Forecast monthly payroll costs for the three months immediately after September 2026 using monthly payroll from January 2022 through September 2026.

**Narration**

How much should we set aside for payroll? The display adapts to the question. Here we can move from monthly figures to a chart, spot an unusual spike in March, and forecast the next three months. The estimate stays level, but the range widens. By December, we have more uncertainty to plan for.

**Picture**

78–86 Show the complete forecast question in the product. 86–93 Show Past data, then Forecast chart. 93–100 Animate the March 2026 anomaly and draw the model’s three estimates with their widening bounds. 100–108 Hold the expanded product chart, zoom to the forecast. Use the actual 57 months and October–December 2026 estimates. No currency or causal explanation.

## 108–120s · Closing

**Narration**

Our research brings these four capabilities together in a single working product, making organizational data more accessible while preserving accuracy, security and privacy.

**Picture**

108–113 Let the chart settle. 113–120 Show the configurable mark and product name, official project title, SLIIT and J26-SE-347. Fade the music. No invitation.

## Production notes

Use V5’s research opening and closing structure, V6’s verified payroll and banking examples, and V1’s warm, unhurried male delivery and soothing score balance. The original voice extension previously failed. Audition a fresh read before producing the film and keep this script intact. Alpha and mark.svg remain provisional in brand.json.

All four inputs match saved sample responses. Use paid6.json, banks6.json, 03-admin.json, 02-manager.json and projection.json. Waiting times are shortened in the replay. Bank and tenant graphics explain design. Restricted account numbers were never retrieved. bankcheck6.cjs tested masking separately with dummy data. The role comparison is within tenant 101. The forecast is a model estimate of 1.353 billion per month with widening 95% intervals. No measured accuracy uplift is claimed.

The security illustration can show the manager masking rule on a dummy bank field, separate from the blocked column in the product. Keep each animation in the same dark green style. One title at most per animation. Show only labels needed to read the action. No SQL on screen. If the read runs long, shorten words before speeding up the voice. Keep the final chart visible for at least five seconds. Review the full timed read, then independently review the final export before delivery.

