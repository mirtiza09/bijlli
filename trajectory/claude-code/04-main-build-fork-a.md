# App Challenge project plan

Claude Code session `3507c292` (04-main-build-fork-a). 2026-12-05T18:07:33.834Z to 2026-12-05T18:07:40.895Z.

This session was forked from an earlier one; only the turns after the fork are shown (2704 shared turns omitted).

Tool results, images and reasoning are omitted; each tool call is listed on one line. Emails and long ID-like numbers are removed.

## Claude

No response requested.

## User

whats level 1 and level 2 in this brief?

## Claude

The challenge brief (the participant guide) splits the scored work into two levels:

**Level 1: extraction**
- Read each test bill image and output its billing details as one JSON object.
- The fields include:
  - provider (KE, LESCO or IESCO), tariff and sanctioned load;
  - bill month, reading date, issue date and due date;
  - previous and current meter readings, and units consumed;
  - each charge and tax line, plus their totals;
  - current bill, arrears, and the amount payable before and after the due date.
- The output goes in `output/level1.csv`: 10 rows, one per test bill, with the columns `bill_id` and `json`.
- It's scored on how many fields are correct. Missing fields and made-up values count against you, so null is better than a guess. Personal identifiers must be left out.

**Level 2: answering questions**
- Answer 12 questions (Q1 to Q12) about each bill in plain English, using the bill's printed history and figures.
- The questions cover things like:
  - averages and the highest month;
  - same month last year;
  - summer against winter;
  - payments;
  - the 3-month trend;
  - a next-month forecast;
  - the tax share.
- The output goes in `output/level2.csv`: 120 rows (10 bills × 12 questions), with the columns `bill_id`, `question_id`, `question` and `answer`.
- It's scored on correct, specific answers with accurate numbers, and on saying clearly when the bill doesn't have the information.

In Bijlli, the model reads the bill for Level 1. For Level 2, the code ([lib/facts.ts](source/lib/facts.ts)) calculates every number and the model only writes the answer around them.
