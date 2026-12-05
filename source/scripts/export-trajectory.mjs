// Turns Claude Code session logs (JSONL) into readable, privacy-scrubbed Markdown.
// Usage (from source/): node scripts/export-trajectory.mjs ~/.claude/projects/<project-folder> ../trajectory/claude-code
// Keeps: the user's prompts, Claude's replies, and a one-line note per tool call.
// Drops: tool results (file contents, command output, OCR text of bills), images,
// thinking, system reminders and attachments. Scrubs emails and long ID-like numbers.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const [logsDir, outDir] = process.argv.slice(2);
// The OS user name shows up in file paths and in the logs folder name; replace it there.
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const USER_RE = new RegExp(escapeRe(os.userInfo().username), "gi");
const USER_PATHS = new RegExp(`Users[\\\\/-]+${escapeRe(os.userInfo().username)}`, "gi");
fs.mkdirSync(outDir, { recursive: true });

const ORDER = [
  ["b14d5116", "01-kickoff"],
  ["2c92db22", "02-design-system"],
  ["1fa315b4", "03-main-build"],
  ["3507c292", "04-main-build-fork-a"],
  ["79a7cbed", "05-demo-video"],
  ["7784beb0", "06-main-build-fork-b"],
];

const scrub = (s) =>
  s
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[email removed]")
    .replace(/\b\d{5}-\d{7}-\d\b/g, "[ID removed]")
    .replace(/(?<![\d.,])\d{7,}(?![\d.,]*\d)/g, "[number removed]")
    .replace(/sk-(or-v1|ant)-[A-Za-z0-9_-]+/g, "[key removed]")
    .replace(USER_PATHS, (m) => m.replace(USER_RE, "<user>"));

const clean = (s) =>
  s
    .replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, "")
    .replace(/<local-command-caveat>[\s\S]*?<\/local-command-caveat>/g, "")
    .replace(/<local-command-stdout>[\s\S]*?<\/local-command-stdout>/g, "")
    .replace(/<command-message>[\s\S]*?<\/command-message>/g, "")
    .replace(/<command-name>([\s\S]*?)<\/command-name>/g, "$1 ")
    .replace(/<command-args>([\s\S]*?)<\/command-args>/g, "$1")
    .trim();

function toolNote(b) {
  const i = b.input ?? {};
  const short = (v) => scrub(String(v)).replace(/\s+/g, " ").slice(0, 160);
  if (i.description) return `${b.name}: ${short(i.description)}`;
  if (i.file_path) return `${b.name}: ${short(String(i.file_path).replace(/^.*10P App Challenge[\\/]/, ""))}`;
  if (i.pattern) return `${b.name}: ${short(i.pattern)}`;
  if (i.url) return `${b.name}: ${short(i.url)}`;
  if (i.query) return `${b.name}: ${short(i.query)}`;
  return b.name.replace(/^mcp__[^_]+__/, "mcp:");
}

function textOf(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((b) => (b.type === "text" ? b.text : b.type === "image" ? "[image]" : ""))
    .filter(Boolean)
    .join("\n");
}

const isPrompt = (r) =>
  r.type === "user" &&
  !r.isMeta &&
  !r.isCompactSummary &&
  !r.toolUseResult &&
  !(Array.isArray(r.message?.content) && r.message.content.some((b) => b.type === "tool_result"));

const seen = new Set();
const prompts = [];
const index = [];

for (const [id, name] of ORDER) {
  const file = fs.readdirSync(logsDir).find((f) => f.startsWith(id) && f.endsWith(".jsonl"));
  if (!file) continue;
  const rows = fs
    .readFileSync(path.join(logsDir, file), "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => {
      try {
        return JSON.parse(l);
      } catch {
        return null;
      }
    })
    .filter((r) => r && (r.type === "user" || r.type === "assistant") && !r.isSidechain && r.uuid);
  const title = scrub(clean(
    (fs.readFileSync(path.join(logsDir, file), "utf8").match(/"customTitle":"([^"]+)"/) ?? [])[1] ?? name,
  ));
  const fresh = rows.filter((r) => !seen.has(r.uuid));
  rows.forEach((r) => seen.add(r.uuid));
  if (!fresh.length) continue;

  const out = [`# ${title}`, "", `Claude Code session \`${id}\` (${name}). ${fresh[0].timestamp} to ${fresh[fresh.length - 1].timestamp}.`];
  if (fresh.length < rows.length) out.push("", `This session was forked from an earlier one; only the turns after the fork are shown (${rows.length - fresh.length} shared turns omitted).`);
  out.push("", "Tool results, images and reasoning are omitted; each tool call is listed on one line. Emails and long ID-like numbers are removed.", "");
  let tools = [];
  const flushTools = () => {
    if (tools.length) out.push(...tools.map((t) => `- \`${t}\``), "");
    tools = [];
  };
  for (const r of fresh) {
    const c = r.message?.content;
    if (r.type === "user") {
      if (r.isCompactSummary) {
        flushTools();
        out.push("## Context summary (conversation compacted)", "", "_Summary written by Claude Code when the context window filled; omitted here._", "");
        continue;
      }
      if (!isPrompt(r)) continue;
      const t = scrub(clean(textOf(c)));
      if (!t) continue;
      flushTools();
      const automated = /^<(task-notification|side-sessions-event|ci-monitor-event)/.test(t) || r.isMeta;
      out.push(automated ? "## Automated event" : "## User", "", t.split("\n").map((l) => (automated ? `> ${l}` : l)).join("\n"), "");
      if (!automated) prompts.push({ ts: r.timestamp, session: name, text: t });
    } else if (Array.isArray(c)) {
      for (const b of c) {
        if (b.type === "tool_use") tools.push(toolNote(b));
        else if (b.type === "text" && b.text.trim()) {
          flushTools();
          out.push("## Claude", "", scrub(b.text.trim()), "");
        }
      }
    }
  }
  flushTools();
  fs.writeFileSync(path.join(outDir, `${name}.md`), out.join("\n"));
  index.push({ name, title, id, turns: fresh.length });
}

prompts.sort((a, b) => a.ts.localeCompare(b.ts));
fs.writeFileSync(
  path.join(outDir, "..", "coding-agent-prompts.md"),
  [
    "# Coding-agent prompts",
    "",
    "Every prompt typed to Claude Code while building Bijlli, in time order, scrubbed of emails and long ID-like numbers. Full sessions are in [`claude-code/`](claude-code/).",
    "",
    ...prompts.flatMap((p, i) => [`## ${i + 1}. ${p.ts.slice(0, 16).replace("T", " ")} UTC · ${p.session}`, "", p.text, ""]),
  ].join("\n"),
);
console.log(JSON.stringify(index, null, 1), "prompts:", prompts.length);
