"use client";

import type { ReactNode } from "react";

function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function renderInlineTokens(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern =
    /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\((https?:\/\/[^\s)]+)\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let tokenIdx = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    const token = match[0];
    const tokenKey = `${keyPrefix}-${tokenIdx++}`;

    if (token.startsWith("**") && token.endsWith("**")) {
      nodes.push(
        <strong key={tokenKey} className="font-semibold text-white">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      nodes.push(
        <code
          key={tokenKey}
          className="rounded border border-white/[0.08] bg-white/[0.06] px-1.5 py-0.5 font-mono text-[12px] text-zinc-100"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith("[")) {
      const linkMatch = token.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
      if (linkMatch?.[1] && linkMatch[2] && isSafeHttpUrl(linkMatch[2])) {
        nodes.push(
          <a
            key={tokenKey}
            href={linkMatch[2]}
            target="_blank"
            rel="noreferrer"
            className="text-zinc-100 underline decoration-white/30 underline-offset-2 transition-colors hover:decoration-[#10B981]"
          >
            {linkMatch[1]}
          </a>
        );
      } else {
        nodes.push(token);
      }
    }

    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

export function ResearchMarkdown({ content }: { content: string }) {
  const blocks = content.replace(/\r\n/g, "\n").trim().split(/\n{2,}/);

  return (
    <div className="space-y-3 text-[13.5px] leading-[1.65] text-zinc-300">
      {blocks.map((block, blockIdx) => {
        const lines = block
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean);

        if (lines.length === 0) return null;

        const isBulletList = lines.every((line) => /^[-*]\s+/.test(line));
        if (isBulletList) {
          return (
            <ul key={`block-${blockIdx}`} className="space-y-2 pl-0.5">
              {lines.map((line, lineIdx) => (
                <li
                  key={`li-${blockIdx}-${lineIdx}`}
                  className="flex items-start gap-2.5 leading-[1.6]"
                >
                  <span
                    aria-hidden="true"
                    className="mt-[9px] h-[5px] w-[5px] shrink-0 rounded-full bg-[#10B981]"
                  />
                  <span className="min-w-0 flex-1">
                    {renderInlineTokens(
                      line.replace(/^[-*]\s+/, ""),
                      `b-${blockIdx}-l-${lineIdx}`
                    )}
                  </span>
                </li>
              ))}
            </ul>
          );
        }

        // Handle heading line + bullets inside same block
        if (
          lines.length > 1 &&
          /^\*\*[^*]+\*\*$/.test(lines[0]) &&
          lines.slice(1).every((line) => /^[-*]\s+/.test(line))
        ) {
          return (
            <div key={`block-${blockIdx}`} className="space-y-2">
              <p className="text-[11.5px] font-semibold uppercase tracking-[0.08em] text-zinc-400">
                {lines[0].slice(2, -2)}
              </p>
              <ul className="space-y-2 pl-0.5">
                {lines.slice(1).map((line, lineIdx) => (
                  <li
                    key={`li-${blockIdx}-${lineIdx}`}
                    className="flex items-start gap-2.5 leading-[1.6]"
                  >
                    <span
                      aria-hidden="true"
                      className="mt-[9px] h-[5px] w-[5px] shrink-0 rounded-full bg-[#10B981]"
                    />
                    <span className="min-w-0 flex-1">
                      {renderInlineTokens(
                        line.replace(/^[-*]\s+/, ""),
                        `b-${blockIdx}-h-${lineIdx}`
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          );
        }

        const isStandaloneHeading =
          lines.length === 1 && /^\*\*[^*]+\*\*$/.test(lines[0]);
        if (isStandaloneHeading) {
          return (
            <p
              key={`block-${blockIdx}`}
              className="pt-0.5 text-[11.5px] font-semibold uppercase tracking-[0.08em] text-zinc-400"
            >
              {lines[0].slice(2, -2)}
            </p>
          );
        }

        return (
          <p key={`block-${blockIdx}`}>
            {renderInlineTokens(lines.join(" "), `p-${blockIdx}`)}
          </p>
        );
      })}
    </div>
  );
}
