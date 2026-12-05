"use client";

import { Renderer } from "@openuidev/react-lang";
import { Component, type ReactNode } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { chatLibrary } from "@/lib/openui/library";
import { cx } from "@/utils/cx";

/**
 * An assistant answer: GitHub-flavored Markdown, with any ```openui-lang
 * block drawn as a visual from the assistant's OpenUI component library.
 */

type Part = { kind: "markdown"; text: string } | { kind: "visual"; code: string };

const FENCE = /```[ \t]*openui(?:-lang)?[ \t]*\r?\n([\s\S]*?)(?:```|$)/g;

export function splitAnswer(text: string): Part[] {
  const parts: Part[] = [];
  let last = 0;
  for (const m of text.matchAll(FENCE)) {
    const before = text.slice(last, m.index).trim();
    if (before) parts.push({ kind: "markdown", text: before });
    if (m[1].trim()) parts.push({ kind: "visual", code: m[1].trim() });
    last = (m.index ?? 0) + m[0].length;
  }
  const rest = text.slice(last).trim();
  if (rest) parts.push({ kind: "markdown", text: rest });
  return parts;
}

export function ChatAnswer({ text }: { text: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {splitAnswer(text).map((p, i) =>
        p.kind === "markdown" ? (
          <div key={i} className="flex min-w-0 flex-col gap-2.5 text-body-regular text-text-primary">
            <ReactMarkdown remarkPlugins={[remarkGfm]} components={MARKDOWN}>
              {p.text}
            </ReactMarkdown>
          </div>
        ) : (
          <VisualBoundary key={i}>
            <Renderer response={p.code} library={chatLibrary} isStreaming={false} />
          </VisualBoundary>
        ),
      )}
    </div>
  );
}

/** A visual that fails to render is dropped; the text still answers the question. */
class VisualBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

const MARKDOWN: Components = {
  p: ({ children }) => <p className="text-body-regular text-text-primary">{children}</p>,
  strong: ({ children }) => <strong className="font-semibold text-text-primary">{children}</strong>,
  em: ({ children }) => <em className="italic">{children}</em>,
  h1: ({ children }) => <h3 className="text-headline-semibold text-text-primary">{children}</h3>,
  h2: ({ children }) => <h3 className="text-headline-semibold text-text-primary">{children}</h3>,
  h3: ({ children }) => <h3 className="text-body-semibold text-text-primary">{children}</h3>,
  h4: ({ children }) => <h4 className="text-body-semibold text-text-primary">{children}</h4>,
  ul: ({ children }) => <ul className="flex list-disc flex-col gap-1 ps-5 marker:text-foreground-icon-tertiary">{children}</ul>,
  ol: ({ children }) => <ol className="flex list-decimal flex-col gap-1 ps-5 marker:text-text-secondary">{children}</ol>,
  li: ({ children }) => <li className="ps-0.5 text-body-regular text-text-primary">{children}</li>,
  a: ({ children, href }) => (
    <a href={href} target="_blank" rel="noopener noreferrer" className="text-brand-text underline underline-offset-2">
      {children}
    </a>
  ),
  code: ({ children, className }) => (
    <code className={cx("rounded-md bg-background-secondary-default px-1 py-0.5 font-mono text-[0.85em]", className)}>{children}</code>
  ),
  pre: ({ children }) => <pre className="overflow-x-auto rounded-xl bg-background-secondary-default p-3 text-body-2-regular">{children}</pre>,
  blockquote: ({ children }) => <blockquote className="border-s-2 border-separator-border ps-3 text-text-secondary">{children}</blockquote>,
  hr: () => <hr className="border-separator-border" />,
  table: ({ children }) => (
    <div className="overflow-x-auto rounded-xl border border-border-table">
      <table className="w-full text-body-2-regular">{children}</table>
    </div>
  ),
  thead: ({ children }) => <thead className="bg-background-secondary-default">{children}</thead>,
  tr: ({ children }) => <tr className="border-b border-separator-border last:border-b-0">{children}</tr>,
  th: ({ children, style }) => (
    <th style={style} className="px-3 py-2 text-start text-caption-1-medium font-medium text-text-secondary">
      {children}
    </th>
  ),
  td: ({ children, style }) => (
    <td style={style} className="px-3 py-2 text-text-primary tabular-nums">
      {children}
    </td>
  ),
  img: () => null,
};
