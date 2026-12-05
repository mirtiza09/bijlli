/**
 * Writes lib/openui/spec.json from the assistant's OpenUI component library.
 * The server builds the chat prompt from this file (lib/chat-format.ts), so
 * re-run it after changing lib/openui/library.tsx:  npm run openui:spec
 */
import fs from "node:fs";
import path from "node:path";
import { chatLibrary } from "../lib/openui/library";

const out = path.join(process.cwd(), "lib", "openui", "spec.json");
fs.writeFileSync(out, JSON.stringify(chatLibrary.toSpec(), null, 2) + "\n");
console.log(`Wrote ${path.relative(process.cwd(), out)}`);
