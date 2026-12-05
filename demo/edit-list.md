# Recordly edit list: Bijlli demo, take 3 (target ≈ 2:50, hard limit 3:00)

## 0. Line up the clock
All times below are **raw-recording times measured from the moment the empty dashboard reloads**. That is when the "Electricity overview" page redraws empty, about 11 s after you pressed Record. They come from timestamps logged during the take and are accurate to about ±3 s, so cut on the **visual cue**, not the number alone.

1. Scrub to the reload and note its time in Recordly, for example `0:11`. That is your **offset**.
2. Add the offset to every time below.
3. Trim everything before the reload.

## 1. Global settings
- Turn the cursor overlay **off** and auto-zoom suggestions **off**. The pointer never moves, because the app was driven through the browser.
- Use a background with light padding, rounded corners and a soft shadow. Set the aspect to **16:9** and the output to **1920×1080**.
- Captions: use one style, bottom-left, large enough to read at 1080p. Keep each on screen for at least 2.5 s.
- Export as **MP4, high quality**, saved as `demo/demo.mp4` in the project folder.

## 2. Segments (keep these, cut everything between them)

| # | Raw time | Visual cue (start → end) | Speed | Zoom | Caption | ≈ Final |
|---|---|---|---|---|---|---|
| 1 | 0:00–0:10 | Empty dashboard | 1× | none | 0–5 s **"Bijlli reads K-Electric, LESCO and IESCO electricity bills and answers questions about them"** · 5–10 s **"Started with npm run dev. Bills stay in your browser."** | 10 s |
| 2 | 0:16–0:24 | Assistant panel opens → bill thumbnail appears, "Reading your bill" | 1× | zoom on the right (chat) panel from 0:19 | **"Upload a bill. Claude reads it, and code checks the totals."** | 8 s |
| 3 | 0:24–0:49 | Reading timer counting → summary card appears | **8×** | keep zoom | (same caption) | 3 s |
| 4 | 0:49–0:57 | Summary card ("Totals reconcile", payable, due date, suggested questions) and the filled dashboard behind it | 1× | zoom out | none | 8 s |
| 5 | 0:59–1:06 | Chat scrolls up to the **redacted bill image**, holds, then scrolls back down | 1× | zoom on the bill image in the chat | **"Personal details are blacked out before the image is saved."** | 7 s |
| 6 | 1:07–1:21 | Dashboard scrolls: where the money goes, things to know, outlook, bills table | **1.5×** | none | **"One bill fills the dashboard: charts, charges, alerts, forecast."** | 9 s |
| 7 | 1:21–1:25 | "View full details" → the detail modal opens | 1× | none | **"Every line is read from the bill and checked against its printed totals."** | 4 s |
| 8 | 1:34–1:42 | "Charges & taxes" tab → scrolling through the charges and taxes tables | 1× | zoom on the tables | (same caption) | 8 s |
| 9 | 1:46–1:54 | "Show bill image": the full redacted bill at the top of the modal | 1× | zoom on the black bars and the amounts | none | 8 s |
| 10 | 2:03–2:07 | Modal closes, "Compare with last year" is clicked | 1× | zoom on the chat | **"Ask questions. The model writes the answer; code computes every number."** | 4 s |
| 11 | 2:07–2:27 | Answer generating | **4×** | keep zoom | (same caption) | 5 s |
| 12 | 2:27–2:33 | Q1 answer text and year-on-year chart | 1× | keep zoom | none | 6 s |
| 13 | 2:39–2:43 | Typing "What will next month's bill likely be?" | 1× | keep zoom | none | 4 s |
| 14 | 2:43–3:04 | Answer generating | **4×** | keep zoom | none | 5 s |
| 15 | 3:05–3:11 | Answer text: the estimate and the method | 1× | keep zoom | **"Estimates are labelled and show the method."** | 6 s |
| 16 | 3:17–3:21 | Typing "Have I been paying every bill?" | 1× | keep zoom | none | 4 s |
| 17 | 3:21–3:42 | Answer generating | **4×** | keep zoom | none | 5 s |
| 18 | 3:43–3:53 | Q3 answer + payments table | 1× | keep zoom, zoom out at the end | none | 10 s |
| 19 | 3:57–4:00 | "Generate CSVs" is clicked → the CSV page opens | 1× | none | **"Generate level1.csv and level2.csv for the 10 test bills, with the same code as npm run generate."** | 3 s |
| 20 | 4:17–4:29 | 10 bills listed as Queued, "Templates: level1.csv (10 rows) · level2.csv (120 rows)" → **Process bills** is clicked (~4:25) → the first row shows "Reading bill" | 1× | zoom on the templates line and the table | (same caption) | 10 s (cut the still part) |
| 21 | 4:29–12:41 | Rows go Reading → Answering → Done and the progress bar fills. Keep **4:29–4:33**, a 2 s clip at **~5:57** (4 of 10 done), a 2 s clip at **~7:22** (8 of 10 done), and **12:36–12:41** (finishing). Cut the rest, including the two OpenRouter connection failures and their retry (~11:20–12:15) | cut | full frame on the table | **"10 bills read and 120 questions answered (sped up)."** | 12 s |
| 22 | 12:41–12:44 + 13:45–13:55 | "10 of 10 bills done", 100% → page scrolls to top → **Download CSVs** is clicked (~13:49) → Chrome's download bubble shows both files | 1× | zoom on the progress bar, then on the download bubble | **"Both CSVs downloaded: 10 rows and 120 rows, no empty cells."** | 10 s |
| 23 | 14:05–14:13 + 14:17–14:29 | Dashboard now shows 11 bills across 9 connections with Peer comparison on → scrolls down to the connection list | 1× then **1.5×** for the scroll | none | **"Every bill added makes the dashboard more complete."** | 10 s |
| 24 | (end) | Freeze the last frame, or use a plain background | none | none | **"Bijlli · 10P App Challenge 001"** | 5 s |

**Total ≈ 2:50.** If the export comes out over 3:00, shorten segment 18 to 7 s and segment 23 to 7 s.

## 3. Cut list (remove completely)
- Everything before the reload
- 0:10–0:16
- 0:57–0:59
- 1:25–1:34
- 1:42–1:46
- 1:54–2:03
- 2:33–2:39
- 3:11–3:17
- 3:53–3:57
- 4:00–4:17
- 4:29–12:41, except the short clips in segment 21
- 12:44–13:45
- 13:55–14:05
- 14:13–14:17
- Everything after 14:29

## 4. Before exporting
- Watch the whole timeline once at 1×. Every caption should be readable. The bill image, the answers and the CSV step must each be clearly visible (guide §8.6).
- Check that the duration is under 3:00.
