# Coding-agent prompts

Every prompt typed to Claude Code while building Bijlli, in time order, scrubbed of emails and long ID-like numbers. Full sessions are in [`claude-code/`](claude-code/).

## 1. 2026-12-04 16:16 UTC · 01-kickoff

Read the App Challenge word doc, and also the actual provided data in the folders (CSVs and Actual Bills).

Create a plan to build a compelling project. Use Vercel for deployment using the connected MCP, and BoardUI MCP (use free components).

The MCP instructions for claude code:
claude mcp add boardui -- npx -y boardui@latest mcp

## 2. 2026-12-04 16:16 UTC · 01-kickoff

[Request interrupted by user]

## 3. 2026-12-04 16:17 UTC · 01-kickoff

/autocompact 
            
            auto all

## 4. 2026-12-04 16:17 UTC · 01-kickoff

Install this first:
The MCP instructions for claude code:
claude mcp add boardui -- npx -y boardui@latest mcp

## 5. 2026-12-04 16:19 UTC · 01-kickoff

Restart first

## 6. 2026-12-04 16:20 UTC · 03-main-build

Read the App Challenge word doc and the data in the folders, then create a plan to build the project. Use Vercel for deployment and BoardUI MCP (free components).

## 7. 2026-12-04 16:25 UTC · 03-main-build

Build using the Anthropic SDK. Confirm if the option to use Anthropic SDK on personal 1 person project is still available for people on Pro plan, and then implement.

## 8. 2026-12-04 16:31 UTC · 02-design-system

Are you able Extract the design system from this codebase and make a new design system by reading each and every one of the MDs fully?

<pasted_content id="f4b8">
<page url="/skill">
# Agent Skills

**Category**: docs
**URL**: https://www.boardui.com/skill
**MCP server**: `npx -y boardui@latest mcp`
**Agent skill**: `npx boardui@latest skill`
> The BoardUI agent skill teaches Claude Code, Codex, Cursor and other coding agents every BoardUI component, the design rules and the patterns. Install it with npx skills add, as a Claude Code plugin, or with the BoardUI CLI.

***

One command gives your AI assistant full knowledge of BoardUI: every component and template, the design rules, theming, patterns, and motion. Claude Code, Codex, and other skill-capable agents load it automatically and build with real BoardUI components instead of inventing lookalikes.

Skills follow the open `SKILL.md` standard: markdown your agent discovers on its own, no server needed. The BoardUI CLI fetches the skill fresh from boardui.com on every install, and the public BoardUI repository carries the same skill for the skills CLI and Claude Code's plugin system.

## Install

One command, run from your project root. Pick the tab for where it should live: the default writes to `.claude/skills/boardui` in the project, so the skill rides your repo and your whole team's agents pick it up. Global and the agents directory cover user-wide installs and clients like Codex or Gemini.

The skill also installs with the open skills CLI, which asks which agents to set it up for (Claude Code, Codex, Cursor and dozens more), or as a Claude Code plugin that brings the BoardUI MCP server along with it:

Already connected to the BoardUI MCP server? Just ask your agent to run `install_skill`, no terminal needed.

## What's inside

A lean `SKILL.md` the agent always loads, plus reference files it reads on demand (progressive disclosure, per the skills standard):

### SKILL.md

The core file your agent always loads: the build workflow (detect setup, discover, install, compose, verify), a digest of the design rules, guidance on choosing the right component for the job, known gotchas, and how Pro licensing works.

### references/components.md

The full catalog, generated from the live registry: every component and template with description, install command, and a usage example.

### references/theming.md

Token architecture, the semantic color families, the composite type scale, dark mode mechanics, and how to rebrand the accent ramp.

### references/patterns.md

Page anatomy recipes: dashboard, table page, auth, AI chat, and settings, each as an annotated skeleton with real imports.

### references/motion.md

The hand-tuned micro-animation language: the duration scale, signature easings, the blur-in entrance, press feedback, springs.

## Where it goes per client

Claude Code discovers skills in the project's `.claude/skills/` (the default install) and in `~/.claude/skills/` (`--global`). Codex, Gemini CLI, and other clients that share the agents convention read `~/.agents/skills/` (`--client codex`). Anything else: `--path` puts the folder wherever your client looks. Skills load when a session starts, so restart your agent or open a fresh chat after installing.

## Updating

The skill carries a version stamp in its frontmatter, and the registry rebuilds it on every deploy: new components appear in the catalog automatically. Re-run the install with `--force` to update in place; the command prints installed and fetched versions so you can see what changed.

Installed with the skills CLI? Run `npx skills update`. As a Claude Code plugin, it updates from the `/plugin` panel, or with `claude plugin update boardui@boardui` in your shell.

## Skill vs MCP

They complement each other. The skill is knowledge the agent always has: the catalog, the rules, the patterns, loaded every session with zero setup. The MCP server is live tooling: full component source on demand, installs without a terminal, project init, and Pro license activation in chat. Best setup: install both. The skill makes the agent plan with real BoardUI components; MCP lets it execute.

## BoardUI Pro

The skill's catalog covers Pro components and templates too, marked PRO, with public usage examples but never source. With a Pro license activated once (`npx boardui@latest login <key>`, key in your purchase email), your agent installs Pro items exactly like free ones. Without one, it knows what exists and points you to pricing instead of guessing at a lookalike.

</page>
</pasted_content id="f4b8">

## 9. 2026-12-04 20:06 UTC · 02-design-system

Yes, fix layout

## 10. 2026-12-04 20:08 UTC · 03-main-build

run the app on localhost

## 11. 2026-12-04 20:13 UTC · 03-main-build

<pasted_content id="0b8c">
Yes, you are thinking of Claude Agent SDK authentication via Claude Code OAuth, which Anthropic allows for local, personal use—though the rules around it went through major back-and-forth changes in 2026. [1] (https://www.reddit.com/r/ClaudeAI/comments/1r8t6mn/anthropic_just_updated_claude_code_docs_to_ban/), [2] (https://www.stacksweep.dev/anthropic-claude-subscription-switcharoo/)

What Anthropic Actually Allows (and What Changed)

• Local Personal Agents (Allowed): When you install Claude Code locally and sign in with your Claude Pro/Max account (claude auth login), the Claude Agent SDK automatically picks up that local OAuth login if ANTHROPIC_API_KEY isn't set. Anthropic confirmed in February 2026 that using your subscription quota for personal use and local experimentation through the Agent SDK is allowed. (They also announced a separate $20/month SDK credit cap in May 2026, then paused it before rollout, leaving it tied to your standard 5-hour/weekly plan limits). [1] (https://www.reddit.com/r/ClaudeCode/comments/1p4sw78/can_you_use_a_promax_subscription_through_the_sdk/), [2] (https://code.claude.com/docs/en/authentication), [3] (https://www.stacksweep.dev/anthropic-claude-subscription-switcharoo/), [4] (https://runpane.com/use-your-claude-subscription)
• Standard Anthropic Messages SDK (@anthropic-ai/sdk / anthropic): The standard REST API SDKs do not accept OAuth subscription tokens—they strictly require a sk-ant-... API key. Anthropic also deployed server-side blocks in early 2026 preventing consumer OAuth tokens from being spoofed in standard API calls or third-party clients. [1] (https://platform.claude.com/docs/en/get-api-key), [2] (https://squad-kit.com/docs/auth/), [3] (https://docs.moltis.org/anthropic-oauth.html)
• Deployed / Hosted Projects (Not Allowed): Under Anthropic's Claude Code Legal and Compliance Terms, you cannot deploy an application to a server or offer a product/service that routes requests through a consumer Pro/Max OAuth login—even if you are the primary user. Deployed apps and external products must use a pay-as-you-go API key from the Claude Console. [1] (https://code.claude.com/docs/en/legal-and-compliance), [2] (https://www.stacksweep.dev/anthropic-claude-subscription-switcharoo/), [3] (https://platform.claude.com/docs/en/get-api-key)

Quick Summary: Which Setup Fits Your Project?


Project Setup	SDK Used	Can You Use Pro Login?
Local script / personal CLI tool running on your own machine	Claude Agent SDK	Yes (uses your local claude CLI OAuth session)
Local script calling the REST API directly	Standard Anthropic SDK	No (requires a Console API key)
Deployed web app / cloud server / shared tool	Either SDK	No (must use a Console API key)

(Note: While forum users on Reddit and GitHub have debated workarounds like local OAuth proxies, Anthropic explicitly prohibits extracting or forwarding consumer OAuth tokens into external services). [1] (https://code.claude.com/docs/en/legal-and-compliance), [2] (https://www.reddit.com/r/ClaudeAI/comments/1r8t6mn/anthropic_just_updated_claude_code_docs_to_ban/)
If you tell me where your project is hosted (e.g., running locally on your laptop vs. deployed to Vercel/AWS/a VPS) and whether anyone else will access it, I can confirm the exact authentication setup you should use.
</pasted_content id="0b8c">

---
Confirm if we can implement a feature to login using one's claude account and use Claude Agent SDK authentication for this app?

## 12. 2026-12-04 20:14 UTC · 03-main-build

use openrouter API key then. I'll add it in the env locally and production as well.

## 13. 2026-12-04 20:21 UTC · 03-main-build

The model rejected the request: 400 The compiled grammar is too large, which would cause performance issues. Simplify your tool schemas or reduce the number of strict tools. (request_id: gen-[number removed]-fGqLChbIUEIK6yjuDB7d, path: /api/v1/messages, type: invalid_request_error)

## 14. 2026-12-04 20:33 UTC · 03-main-build

[image]
[image]
Firstly, the UI sucks. The first page should be a dashboard summary of electricity for the user and data extracted per run should be additive to that base set based on which the dashboard is visible. 

There's enough data to have an excellent dashboard over here mate.

Then there should be a AI Chat icon button at top which opens a sidechat with the bill ingestion flow that we currently have. Use BoardUI's available free options liberally.

## 15. 2026-12-04 20:58 UTC · 03-main-build

[image]
The donut chart looks really ugly. Please update it drastically to match the overall vibe.

## 16. 2026-12-04 21:04 UTC · 03-main-build

[image]
All the icons look cheap and the colors of the placeholders of icons are screaming. Buttons should never have icons in them, and make buttons pill-shaped instead of rounded squares

## 17. 2026-12-04 21:12 UTC · 03-main-build

Add option to be able to upload PDFs in addition to Images of bills

## 18. 2026-12-04 21:17 UTC · 03-main-build

[image]
Add an option to rename directly from this dropdown. A pencil icon can appear on hover. Pressing that Pencil should allow us to rename.

## 19. 2026-12-04 21:21 UTC · 03-main-build

The Add or ask about a bill flow should automatically group related bills per connection by matching to the Customer number or equivalent UUID from the Bills and aggregate and add to that connection, and name should also be of the Person from the bill.

## 20. 2026-12-04 21:33 UTC · 03-main-build

Make the Units used over 12 months bar chart neon green as well to match the other areas. Make the Buttons that color as well.

## 21. 2026-12-04 21:35 UTC · 03-main-build

Perhaps light mode can use the lighter shade of neon for buttons and the current shade can work with the dark mode?

## 22. 2026-12-04 21:36 UTC · 03-main-build

Remove the duplicate AI button from the header.

## 23. 2026-12-04 21:37 UTC · 03-main-build

Update the Bill Assistant things as well to be compliant with the Neon green scheme now.

## 24. 2026-12-04 21:40 UTC · 03-main-build

[image]
Remove the AI circle and its icon inside. Same for Bill Assistant Header.

## 25. 2026-12-04 21:41 UTC · 03-main-build

[image]
Make the 'Add or ask about a bill' button like this. Use this as a canonical component button for all buttons.

## 26. 2026-12-04 21:43 UTC · 03-main-build

[image]
Not for these dear. They stay shades of grey.

Add option of not selecting a particular bill in the dropdown.

## 27. 2026-12-04 21:45 UTC · 03-main-build

[image]
Use the same color scheme for the buttons in the chat user's message as well.

## 28. 2026-12-04 21:47 UTC · 03-main-build

https://www.openui.com/dashboards

User this in the Bill Assistant. If an answer can benefit from OpenUI, show a visualization through it.

Use remarkgfm in the chat to render the markdown neatly that is produced by LLM.

## 29. 2026-12-04 21:55 UTC · 03-main-build

Undo the Serif - maybe just use it in the dashboard card heading?

## 30. 2026-12-04 21:57 UTC · 03-main-build

[image]
Re-use boardUI for rendering OpenUI generated charts?

## 31. 2026-12-05 08:16 UTC · 03-main-build

Read the original brief now. How complaint are we, and how are our chances of winning?

## 32. 2026-12-05 08:19 UTC · 03-main-build

When we upload a bill image or PDF or whatever, can we detect the PII such as Name of the Biller and their Address, for example, and only use the UUID?

## 33. 2026-12-05 08:21 UTC · 03-main-build

Can we also change the Image by adding black bars to the PIIs in the stored images?

## 34. 2026-12-05 08:28 UTC · 03-main-build

[image]
PII is still appearing. Make it robust.

## 35. 2026-12-05 08:54 UTC · 05-demo-video

Can we create the demo video that is required for the submission by using this:
https://recordly.dev/

And planning a script showing features, and using browser use and this, creating the demo video?

## 36. 2026-12-05 09:19 UTC · 05-demo-video

done

## 37. 2026-12-05 10:01 UTC · 05-demo-video

Recording

## 38. 2026-12-05 10:27 UTC · 05-demo-video

I was away. Did the recording go through?

## 39. 2026-12-05 10:39 UTC · 05-demo-video

I've closed recodly as its UI was not appearing ahead no matter how many times I swtiched to it? Have we lost all progress? if yes then repeat.

## 40. 2026-12-05 10:47 UTC · 05-demo-video

Recording

## 41. 2026-12-05 11:08 UTC · 05-demo-video

done?

## 42. 2026-12-05 11:10 UTC · 05-demo-video

Error: Timed out waiting for windows to stop recording. the export is huge (20 minutes +) because

## 43. 2026-12-05 11:14 UTC · 05-demo-video

No, let's re-record. I've increased the screen timeout and sleep to 2 hours plugged in.

## 44. 2026-12-05 11:16 UTC · 05-demo-video

Is entire display necessary? I was just using Bijlli window?

## 45. 2026-12-05 11:42 UTC · 05-demo-video

why is recordly so slow? I have high end hardware with GPU!

## 46. 2026-12-05 12:04 UTC · 05-demo-video

reset the app. I'm doing the recording myself.

## 47. 2026-12-05 12:23 UTC · 05-demo-video

What a shitty software. Laggy and recording laggy video and lagging the system as well. Are there any other software?

## 48. 2026-12-05 12:24 UTC · 05-demo-video

The creamy zooms and cursor following and backgrounds will be not available in these? Any other alternatives? I guess Screenstudio is mac only and paid?

## 49. 2026-12-05 12:26 UTC · 05-demo-video

Cap doesn't allow for usage with lcoal mp4export? What's the catch?

## 50. 2026-12-05 12:28 UTC · 05-demo-video

Delete all project files and raw files for recordly. What a waste of time.

## 51. 2026-12-05 12:32 UTC · 05-demo-video

[image]
Press start recording does nothin in 'crap' studio

## 52. 2026-12-05 12:44 UTC · 05-demo-video

Good. I'mma do it manually now. Now give me a concise list of what to show for the competition for the final video. Also comment on our submision readiness overall.

## 53. 2026-12-05 12:48 UTC · 05-demo-video

Load everything in the app so that I just have to press process during the demo.

## 54. 2026-12-05 12:51 UTC · 05-demo-video

Yes. empty the app

## 55. 2026-12-05 16:51 UTC · 03-main-build

Create the world-class Readme as per the instructions in the word file.

## 56. 2026-12-05 18:06 UTC · 03-main-build

start the app fresh for the demo video recording.

## 57. 2026-12-05 18:07 UTC · 04-main-build-fork-a

whats level 1 and level 2 in this brief?

## 58. 2026-12-05 18:27 UTC · 03-main-build

Done. Let's deploy this app to Netlify (ideal) and Vercel. Add persistent storage this time so that once we process all the docs it gives the connections on dashboard on every load. MCPs for all are available, as well as Github CLI is available as we might need to publish this to our Github First and then deploy from there.

## 59. 2026-12-05 18:37 UTC · 06-main-build-fork-b

Create the Submission Packet. This includes Readme.md, and all other things required (the word doc is your best friend).

## 60. 2026-12-05 18:52 UTC · 03-main-build

Install GitHub CLI

## 61. 2026-12-05 18:59 UTC · 03-main-build

Vercel is not needed if this runs on Netlify.

https://bijlli.netlify.app/

through browser use confirm if the app is not working. It isn't for me. Openrouter API Key was set in Netlify.

## 62. 2026-12-05 19:02 UTC · 03-main-build

Works now after changing ISP. Added Openrouter API key in ENV in there. Can you again redeploy it to take effect as right now it says openrouter is not available.

## 63. 2026-12-05 19:06 UTC · 03-main-build

[image]




504s returning from openrouter in prod.

## 64. 2026-12-05 19:12 UTC · 03-main-build

Yes, push it

## 65. 2026-12-05 19:16 UTC · 03-main-build

Perfect, I think we are done. 

Remove the Zip file, the github repo itself is the submission. Do a final check if everything is perfect (demo video length is a known exception but deliberate). Ensure no secrets are leaked when we make the final commit to origin and no PII is being leaked and all submissions are A-grade and created.
