"use client";

import type { CSSProperties } from "react";

import type { JoinScreen as JoinData, State } from "@/src/course/frame";
import { LedgerTable } from "./LedgerTable";
import { toneVars } from "@/lib/tone";

function litFrom(data: JoinData | null) {
  if (data === null) return null;
  const map = new Map<string, State>();
  for (const row of data.left.rows) if (row.state !== "idle") map.set(`l:${row.id}`, row.state);
  for (const row of data.right.rows) if (row.state !== "idle") map.set(`r:${row.id}`, row.state);
  if (data.buckets !== null) data.buckets.forEach((b, i) => b.state !== "idle" && map.set(`b:${i}`, b.state));
  return map;
}

export function JoinScreen({ data, prev }: { data: JoinData; prev: JoinData | null }) {
  const lit = litFrom(prev);

  return (
    <div className="jn">
      <div className="jn-stats">
        {data.counters.map((c) => (
          <div key={c.label} className="stat">
            <span className="stat-label">{c.label}</span>
            <span className="stat-num">{c.value}</span>
          </div>
        ))}
        <div className="jn-cursor">
          <span className="label-inline">游标</span>
          <span className="jn-cursor-val">{data.cursor.left ?? "—"}</span>
          <span className="jn-cursor-arrow" aria-hidden="true">→</span>
          <span className="jn-cursor-val">{data.cursor.right ?? "—"}</span>
        </div>
      </div>

      <div className="jn-tables">
        <div className="jn-side">
          <LedgerTable table={data.left} cursor={data.cursor.left} lit={lit} prefix="l" />
        </div>
        <div className="jn-join-mark" aria-hidden="true">
          <span>⋈</span>
        </div>
        <div className="jn-side">
          <LedgerTable table={data.right} cursor={data.cursor.right} lit={lit} prefix="r" />
        </div>
      </div>

      {data.buckets !== null ? (
        <div className="jn-buckets">
          <span className="label glass-label">哈希桶</span>
          <div className="bucket-row">
            {data.buckets.map((b, i) => (
              <div key={`${String(b.key)}-${i}`} className="bucket" style={toneVars(b.state)} data-state={b.state}>
                <span className="bucket-key">{String(b.key)}</span>
                <span className="bucket-rows">{b.rowIds.join(" ")}</span>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <div className="jn-result">
        <div className="jn-result-head">
          <span className="label glass-label">结果</span>
          <span className="ledger-count">{data.result.length} 行</span>
        </div>
        <div className="result-grid" style={{ ["--cols" as string]: `repeat(${data.resultColumns.length}, minmax(0, 1fr))` } as CSSProperties}>
          <div className="ledger-row ledger-headrow">
            {data.resultColumns.map((c, i) => (
              <span key={`${c}-${i}`} className="ledger-col">
                {c}
              </span>
            ))}
          </div>
          <div className="result-rows scroll-quiet">
            {data.result.length === 0 ? (
              <div className="result-empty">（还没有行）</div>
            ) : (
              data.result.map((cells, i) => (
                <div key={i} className="ledger-row">
                  {cells.map((cell, j) => (
                    <span key={j} className="ledger-cell">
                      {String(cell)}
                    </span>
                  ))}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}