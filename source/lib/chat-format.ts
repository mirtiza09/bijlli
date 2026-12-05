import { generateSystemPrompt, type LibrarySpec } from "@openuidev/lang-core";
import { loadPrompt } from "./llm";
import spec from "./openui/spec.json";

/**
 * Extra system instructions for chat answers only (not the CSV answers):
 * Markdown text, plus an optional OpenUI Lang visual drawn from the
 * assistant's component library (lib/openui/library.tsx → spec.json).
 */

const EXAMPLE = `Your usage peaked in **July 2026 at 822 units**, and the last three months were higher than the same months last year.

\`\`\`openui-lang
root = Card([usage])
usage = BarChart("Units by month", ["Aug 26", "Sep 26", "Oct 26"], [thisYear, lastYear], "units")
thisYear = Series("This year", [506, 412, 406])
lastYear = Series("Last year", [462, 380, 475])
\`\`\``;

let cached: string | null = null;

export function chatFormatPrompt(): string {
  if (cached) return cached;
  const openui = generateSystemPrompt({
    library: spec as LibrarySpec,
    promptOptions: {
      preamble: "# OpenUI Lang reference\n\nThe visual inside the ```openui-lang fence is an OpenUI Lang program. Write only the program inside the fence.",
      examples: [EXAMPLE],
      additionalRules: [
        "Use at most one Card, holding one to three blocks.",
        "Every chart and Breakdown takes its own title, which is the card heading. Pass null for an optional argument you skip in the middle, for example LineChart(\"Billed amount\", labels, series, null, \"latest\").",
        "Numbers in Series, Segment and Table values are plain numbers: no commas, currency or unit text.",
      ],
    },
  });
  cached = `${loadPrompt("chat-format.md").trim()}\n\n${openui.trim()}`;
  return cached;
}
