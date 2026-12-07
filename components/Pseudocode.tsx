"use client";

import type { CSSProperties } from "react";

interface Props {
  lines: ReadonlyArray<string>;
  highlight: number;
  intro: boolean;
  delay?: number;
}

/**
 * 伪代码：一小块玻璃窗。当前行是一条亮带，前面一个 ▸。
 * 34 个字符以内的短行，所以不折行；字号用 clamp，窄屏也不溢出。
 */
export function Pseudocode({ lines, highlight, intro, delay = 260 }: Props) {
  const style = { ["--d" as string]: `${delay}ms` } as CSSProperties;
  return (
    <section className={`code-panel ${intro ? "enter" : ""}`} style={intro ? style : undefined} aria-label="伪代码">
      <div className="code-head">
        <span className="label code-label">伪代码 · PSEUDOCODE</span>
        <span className="code-count">{String(highlight + 1).padStart(2, "0")}</span>
      </div>
      <div className="glass glass-sm code-glass">
        <ol className="code-list">
          {lines.map((line, i) => (
            <li key={i} className={`code-line ${i === highlight ? "is-now" : ""}`}>
              <span className="code-no">{String(i + 1).padStart(2, "0")}</span>
              <span className="code-text">
                {i === highlight ? <span className="code-caret" aria-hidden="true">▸</span> : null}
                {line}
              </span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}