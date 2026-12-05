# Demo video script — Bijlli

Target: **≤ 3:00**, 1920×1080, no audio, captions as on-screen text. Covers the four items in guide §8.6: starting the app, uploading a bill with the image visible, answers to a few questions about that bill, and generating level1.csv and level2.csv for the test bills.

Recorded with [Recordly](https://recordly.dev/) (entire display). The app is driven in Chrome by Claude Code (Claude in Chrome), and model waits are sped up in the edit.

| # | Time | On screen | Caption |
|---|---|---|---|
| 1–2 | 0:00–0:15 | Chrome opens `http://localhost:3000` (started with `npm run dev`) and shows an empty dashboard | "Bijlli: reads K-Electric, LESCO and IESCO bills and answers questions about them" → "Started with npm run dev. Bills stay in your browser" |
| 3 | 0:20–0:50 | "Add or ask about a bill": attach a bill. The image shows in the chat, the bill is read (sped up), then the summary and suggested questions appear | "Upload a bill: Claude vision reads it, code checks the totals" |
| 4 | 0:50–1:20 | Dashboard fills in: KPIs, 12-month charts vs last year, where the money goes. Then the bill detail view: redacted image, charges and taxes table | "Every number is read from the bill. Personal details are blacked out before saving" |
| 5 | 1:20–2:05 | Three questions: a suggested one, "How does this month compare with the same month last year?", "What will next month's bill likely be?" | "Answers: the model phrases them, code computes every number" |
| 6 | 2:05–2:45 | Generate CSVs: add the 10 test bills and both templates, then Process bills (sped up), then Download CSVs | "Generating level1.csv and level2.csv for the 10 test bills, with the same code as npm run generate" |
| 7 | 2:45–2:55 | Dashboard with several connections, connection filter / Peer comparison | "Every bill added makes the dashboard more complete" |
| 8 | 2:55–3:00 | End card | "Bijlli · 10P App Challenge 001" |
