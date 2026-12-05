# Build Plan — Utility Bill Decoder (10P App Challenge 001)

Deadline: **Sun 06/12/2026, 11:59 PM PKT**. Aim to submit by Sunday 8 PM with a buffer.

## 1. What we're scored on (and what that means for design)

| Area | Design consequence |
|---|---|
| Extraction accuracy (missing + invented values both hurt) | Strong vision model, strict schema, `null` when unsure, arithmetic self-checks |
| Answer quality (numbers checked) | **Calculations in code, not by the LLM.** LLM only reads the bill and phrases answers |
| App | Upload → image preview → extracted details → ask questions → batch CSV generation, with clear errors |
| Engineering / reproducibility | One shared `lib/` used by both the CLI and the web app; exact versions; README commands that work |
| AI design | LLM used where it adds value (reading messy scans, Urdu, phrasing); deterministic code everywhere else |

## 2. Stack

- **Next.js (App Router) + TypeScript**, Node 24 (installed: v24.10.0), deployed on **Vercel** (CLI 68.6 installed; Vercel MCP connected).
- **BoardUI free components** via the BoardUI MCP (`init_boardui`, then `install_components`). No Pro items.
- **Vercel AI SDK** (`ai` + provider package) with `generateObject` + zod schemas, so the provider/model is set by `MODEL_PROVIDER` / `MODEL_NAME` in `.env`.
  - Extraction: the strongest vision model available (accuracy matters most here).
  - Answer phrasing: a cheaper/faster model is fine, since the numbers come from code.
- `sharp` for image preprocessing, `papaparse` (or `csv-stringify`) for CSV I/O.

## 3. Repo layout (matches the submission structure in §8.1)

```
10P App Challenge/
├── output/                 level1.csv, level2.csv (generated, committed)
├── source/                 Next.js app = Vercel project root
│   ├── app/                pages + API routes
│   │   ├── page.tsx              single-bill flow
│   │   ├── batch/page.tsx        multi-bill → CSV download
│   │   └── api/{extract,ask,batch,health}/route.ts
│   ├── components/         BoardUI components + our composites
│   ├── lib/
│   │   ├── schema.ts             zod: Level1 + Extras
│   │   ├── preprocess.ts         sharp: EXIF rotate, upscale small images, tiles
│   │   ├── extract.ts            vision call + validation + targeted retry
│   │   ├── validate.ts           arithmetic cross-checks
│   │   ├── facts.ts              deterministic Q1–Q12 calculations
│   │   ├── answer.ts             fixed questions + free-form Q&A
│   │   ├── csv.ts                read templates, write outputs (order preserved)
│   │   └── llm.ts                provider/model from env, call logging
│   ├── prompts/            extraction + answer prompts as files (also for trajectory)
│   ├── scripts/
│   │   ├── generate.ts           CLI: bills folder + templates → output CSVs
│   │   └── eval.ts               compare extraction vs train ground truth
│   ├── eval/ground-truth/  hand-labelled JSON for the 5 TRAIN bills only
│   ├── README.md, .env.example, package.json, package-lock.json
├── trajectory/             LLM call logs (jsonl) + exported Claude Code transcripts
└── demo/demo.mp4
```

## 4. Level 1: extraction pipeline

1. **Preprocess** (`sharp`): apply EXIF rotation, upscale small images (IESCO_0002 is 910 px wide, train IESCO_0004 is 698 px), normalise to JPEG/PNG under the provider's size limit. Send the full page **plus two zoomed tiles** (top half and bottom half) so small print such as rates, history tables and the vertical KE bar labels can be read.
2. **One vision call → one structured object** = the Level 1 fields **plus an `extras` block** the Level 2 code needs:
   - `history[]`: `{month: YYYY-MM, units, bill_amount, payment, pay_date, status}` (KE: 13-month bar chart + 3-row payment table; LESCO/IESCO: 12-row history table)
   - `net_metering`: `{is_net_metered, evidence}` (e.g. LESCO "NET METERING CONNECTION", import/export meter rows, CR amounts)
   - `fpa_lines[]`: `{amount, reference_month}` (e.g. KE "FCA :Feb-26", IESCO "Total FPA")
   - `late_payment[]`: `{label, amount, payable_amount, window}` (all LPS tiers)
   - `printed_percentages`, `unreadable_fields[]`, `notes`
3. **Provider-specific prompt notes** for the known traps:
   - **KE**: provider value is `KE`, not `KESC`. "Previous Dues" is the arrears. `payable_after_due_date` = the highest late amount (e.g. 3,716, not 3,574). MUCT (KMC) → `municipal_tax`. The payment history shows only 3 months.
   - **LESCO**: net-metered bills have several meter rows, `CR` → negative values, and "NOT TO BE PAID". There is only a combined "Taxes" line, so `taxes: []` and the amount goes in `total_taxes`. The photos are tilted and labels and values can be misaligned.
   - **IESCO**: the charges block has only totals (Total Electricity Charges, Subsidies → negative `subsidy`, Total FPA). Taxes are a combined value with a % next to it. L.P surcharge is shown in two tiers.
4. **Validate in code** (`validate.ts`), without ever "fixing" printed values:
   - `current − previous ≈ units` (multiplier-aware), Σcharges ≈ total_charges, total_charges + total_taxes ≈ current_bill, current_bill + arrears ≈ payable_within_due_date
   - date formats, sign of credits, `bill_month` consistent with the dates, no PII-looking fields
   - On a mismatch, make **one targeted re-ask** that names the failing check and the fields involved. If it still fails, keep the printed values and record the reason in `notes`, since the rules say to extract as printed.
5. **Cache** results by image hash (`.cache/` locally, in memory on Vercel) so Level 2 and re-runs never re-extract. Use temperature 0.

## 5. Level 2: answers (numbers in code)

`facts.ts` computes a typed fact sheet for each question from `Level1 + extras`. The LLM then turns the facts into a plain-English answer. It is told to use only those numbers, to label estimates, to state the interpretation it used, and to say when data is missing.

| Q | Deterministic logic |
|---|---|
| Q1 net-metered? | `net_metering` flag + evidence (text, export meter, CR amounts) |
| Q2 highest month | argmax over the 12 history months, and say whether the current month is included |
| Q3 FPA/FCA | `fpa_lines` amount(s) + reference month; say if the bill doesn't print the month |
| Q4 late surcharges | every LPS tier: amount, window, resulting payable |
| Q5 vs same month last year | history lookup for the same month a year earlier; difference and % |
| Q6 average | mean of the history (state which months), current month vs mean, difference and % |
| Q7 summer vs winter | mean(Jun–Aug) − mean(Dec–Feb) from available months; name missing months |
| Q8 paying every bill? | count months with payment > 0 vs billed; KE shows only 3 months, so say that |
| Q9 3-month trend | last 3 months direction + per-month deltas |
| Q10 next month forecast | **labelled estimate**: same month last year × YoY ratio, with the 3-month average as a cross-check; show the method |
| Q11 monthly set-aside | mean of billed amounts over the history (net-metered credits: explain how they're treated) |
| Q12 same units → bill | **estimate**: current bill ÷ units × last month's units, and state which month "last month" means |

Free-form questions in the app send the fact sheet + Level 1 JSON + image to the model. A small `calculate` tool means arithmetic is never done "in the head".

## 6. CLI: generating the CSVs

```
npm run generate -- --bills ../test/bills --templates ../test/csv --out ../output
```
- Reads both templates and keeps their row order, `bill_id`, `question_id` and `question` exactly. Writes UTF-8 through a CSV library, with one-line JSON (quotes doubled by the library).
- Limited concurrency (2–3 bills at a time), retry with backoff on 429/5xx. Fails loudly if any `json`/`answer` cell would be empty.
- Writes every prompt/response to `trajectory/api-calls.jsonl` (needed for §8.4).
- `npm run eval` scores extraction field by field against `eval/ground-truth/` (5 train bills, labelled by hand; KESC_0008 can be checked against the guide's example). This is only for tuning prompts. The **test** outputs are never edited by hand.

## 7. The app (BoardUI free components)

**Main page: single bill**
- `file-upload` (drag & drop) → image preview (zoomable) beside the results. Images are downscaled in the browser before upload to stay under Vercel's 4.5 MB request-body limit.
- `skeleton` / `progress` while extracting.
- `stat-cards`: Payable by due date, Due date, Units, Current bill, Arrears.
- `tabs`: **Details** (dates, tariff, load, readings) · **Charges & taxes** (`table`, with totals) · **History** (`orders-chart-card` adapted to monthly units: this year vs last year, which suits the history data) · **Ask**.
- Ask tab: `tag-group`/chips with the 12 standard questions + a `textarea` for custom ones; answers are streamed.
- Stretch: an `accordion` explaining each line item in English/Urdu (the `direction` component handles RTL).

**Batch page**
- Multi-file `file-upload` → per-bill `progress` → `data-table` preview → download `level1.csv` / `level2.csv` (same `lib/` as the CLI).

**Errors** (`toast` + inline `notification`)
- `/api/health` reports a missing API key, so a banner shows before any upload.
- Unreadable or non-bill image: the model returns `readable: false` + a reason.
- Model/timeout/rate-limit errors get a retry button. Wrong file type or size is caught on the client.

Also: `theme-toggle`, a mobile-friendly layout (stretch goal), `cx` + semantic tokens per BoardUI rules.

## 8. Deployment (Vercel)

- `git init` → public GitHub repo → Vercel project with **Root Directory = `source`**, Node 24.
- Env vars: `MODEL_PROVIDER`, `MODEL_NAME`, `API_KEY` (and optional `ANSWER_MODEL_NAME`) set in Vercel, never committed.
- Set the function `maxDuration` high enough for vision calls (e.g. 120 s). The batch page processes bills one request at a time from the client, so no single function call runs long.
- Add the public URL to the README.

## 9. Schedule

| When | Work |
|---|---|
| **Fri night (today)** | Scaffold Next.js in `source/`, `init_boardui`, zod schema, `preprocess` + `extract` working on the 5 train bills; label train ground truth |
| **Sat morning** | `validate` + re-ask loop, provider notes, `eval` until train bills score well |
| **Sat afternoon** | `facts.ts` (Q1–Q12) + answer prompt, CLI `generate` → first full `output/` CSVs |
| **Sat evening** | App: upload, details, charges table, history chart, Ask tab |
| **Sun morning** | Batch page, error handling, deploy to Vercel, test on deployed URL |
| **Sun afternoon** | Final CSV run, README (versions, commands, AI usage, design decisions, limitations), `.env.example`, trajectory export, demo video |
| **Sun ~8 PM** | Run the §9.1 checklist and submit (resubmitting before the deadline is allowed) |

## 10. Risks

- **Misreading low-resolution or tilted scans** → zoomed tiles, arithmetic checks, `null` when unsure.
- **Ambiguous field rules** (e.g. LESCO "NOT TO BE PAID", IESCO totals-only charges) → decide once, document in the README "design decisions", apply consistently.
- **Rate limits / cost** → caching by image hash and low concurrency.
- **Vercel limits** (body size, duration) → client-side downscaling, one bill per request.
