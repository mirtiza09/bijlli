# Trajectory: LLM interaction history and prompts

Guide section 8.4 asks for the LLM interaction history, the AI API prompts, and the coding-agent prompts used to build the solution. They are all here or linked from here.

| What | Where |
|---|---|
| **AI API calls** made by the solution while generating `output/level1.csv` and `output/level2.csv` | [`api-calls.jsonl`](api-calls.jsonl): one JSON object per model call, with the time, purpose (`extract`, `repair`, `answer`, …), bill id, model, prompt file, the full user content (images replaced by their size), the model's output, stop reason, token usage and duration. Written by `npm run generate`. |
| **AI API prompts** (system prompts) | [`../source/prompts/extract-system.md`](../source/prompts/extract-system.md) (reading a bill), [`../source/prompts/answer-system.md`](../source/prompts/answer-system.md) (answering questions), [`../source/prompts/identity-system.md`](../source/prompts/identity-system.md) (privacy step in the app), [`../source/prompts/chat-format.md`](../source/prompts/chat-format.md) (charts and tables in chat). Per-call user prompts are built in `source/lib/extract.ts`, `source/lib/answer.ts` and `source/lib/identity.ts`, and appear verbatim in `api-calls.jsonl`. |
| **Coding-agent prompts** | [`coding-agent-prompts.md`](coding-agent-prompts.md): every prompt typed to Claude Code, in time order. |
| **Coding-agent sessions** | [`claude-code/`](claude-code/): each Claude Code session as Markdown, with the user's prompts, Claude's replies and one line per tool call. |

## How the session files were made

`source/scripts/export-trajectory.mjs` converts Claude Code's local session logs (JSONL) into the Markdown files:

```bash
cd source
node scripts/export-trajectory.mjs ~/.claude/projects/<project-folder> ../trajectory/claude-code
```

To keep the files readable and free of personal data, the export:

- keeps prompts, replies and a one-line summary of each tool call;
- leaves out tool results (file contents, command output, OCR text), images, model reasoning and system reminders;
- removes email addresses, long ID-like numbers and the local user name in file paths.

The test bills used during development include the author's own electricity bills, which is why tool output and images are not exported.

| File | Session |
|---|---|
| `01-kickoff.md` | First look at the guide and data; BoardUI MCP setup |
| `02-design-system.md` | Design system work |
| `03-main-build.md` | Main build: plan, extraction, answers, app, dashboard, privacy, README |
| `04-main-build-fork-a.md`, `06-main-build-fork-b.md` | Later turns from forks of the main session (shared turns are shown once, in `03`) |
| `05-demo-video.md` | Recording and editing the demo video |

Coding assistant: Claude Code in the Claude desktop app, model Claude Opus 5.5.
