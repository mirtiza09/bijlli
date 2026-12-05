# App Challenge project plan

Claude Code session `b14d5116` (01-kickoff). 2026-12-04T16:16:26.370Z to 2026-12-04T16:19:27.630Z.

Tool results, images and reasoning are omitted; each tool call is listed on one line. Emails and long ID-like numbers are removed.

## User

Read the App Challenge word doc, and also the actual provided data in the folders (CSVs and Actual Bills).

Create a plan to build a compelling project. Use Vercel for deployment using the connected MCP, and BoardUI MCP (use free components).

The MCP instructions for claude code:
claude mcp add boardui -- npx -y boardui@latest mcp

- `mcp__ccd_turn__update_plan`
- `Bash: List project folder contents`
- `Bash: Extract doc text and preview CSVs`

## User

[Request interrupted by user]

## User

/autocompact 
            
            auto all

## User

Install this first:
The MCP instructions for claude code:
claude mcp add boardui -- npx -y boardui@latest mcp

- `mcp__ccd_turn__update_plan`
- `PowerShell: Add BoardUI MCP server to Claude Code`

## Claude

PowerShell 5.1 swallowed the `--` separator, so I'll run it through Bash instead.

- `Bash: Add BoardUI MCP server and confirm it`
- `Bash: Download boardui package and show its help`

## Claude

The package is cached now. I'll re-register it with the Windows `cmd /c` wrapper so it starts reliably.

- `Bash: Re-register BoardUI MCP with Windows wrapper and check it`

## Claude

Git Bash turned `/c` into `C:/`. I'll stop that path conversion and register it again.

- `Bash: Re-register BoardUI MCP without path conversion and check it`

## Claude

It connects now. I'll check whether its tools are already available in this session.

- `ToolSearch: boardui`

## Claude

BoardUI MCP is installed and connected for this project. Running `claude mcp get boardui` shows **✔ Connected**.

**What it took:**
- PowerShell 5.1 drops the `--` in the original command, so I ran it from Bash instead.
- The first attempt timed out. On Windows, `npx` servers need a `cmd /c` wrapper, so it's now registered as `cmd /c npx -y boardui@latest mcp`.
- It's saved in your local config, which is private to you and limited to this project folder.

**One catch:** a new MCP server isn't loaded into a session that's already running. I checked, and the BoardUI tools aren't available in this one yet. To use them, start a new session in this folder or restart the app.

Before you stopped me, I'd read the challenge guide. It's "Challenge 001: Utility Bill Decoder" and has three required parts. Level 1 extracts bill details into a JSON for each bill in `level1.csv`. Level 2 answers 12 questions per bill in `level2.csv`. The third part is an app where someone uploads a bill and asks questions. There are 10 test bills and 5 training bills from IESCO, K-Electric and LESCO.

Do you want to restart now so the plan can use BoardUI, or should I keep planning here and use its command-line tool (`npx boardui list`) to see the components?

## User

Restart first

- `Write: C:\Users\<user>\.claude\projects\C--Users-<user>-Desktop-Apps-2027-10P-App-Challenge\memory\utility-bill-decoder-challenge.md`
- `Write: C:\Users\<user>\.claude\projects\C--Users-<user>-Desktop-Apps-2027-10P-App-Challenge\memory\boardui-mcp-windows-setup.md`
- `Write: C:\Users\<user>\.claude\projects\C--Users-<user>-Desktop-Apps-2027-10P-App-Challenge\memory\MEMORY.md`

## Claude

I can't restart the app myself, so you'll need to do that part. Before you do, I saved notes to memory so the new session can pick up from here: what the challenge needs, the deadline (Sunday 6 Dec, 11:59 PM PKT), your Vercel and BoardUI choices, and the Windows workaround BoardUI needed.

**To restart:** quit and reopen the Claude app, or start a new session in the `10P App Challenge` folder. The BoardUI server is set up for this folder only, so it has to be that one.

**Then send:**
> Read the App Challenge word doc and the data in the folders, then create a plan to build the project. Use Vercel for deployment and BoardUI MCP (free components).

The new session should then have the BoardUI tools loaded. If they're missing, check that the session is open in this project folder.
