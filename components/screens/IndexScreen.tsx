"use client";

import type { CSSProperties } from "react";

import type { IndexScreen as IndexData, State } from "@/src/course/frame";
import { LedgerTable } from "./LedgerTable";
import { toneVars } from "@/lib/tone";

function litFrom(data: IndexData | null) {
  if (data === null) return null;
  const map = new Map<string, State>();
  for (const row of data.table.rows) if (row.state !== "idle") map.set(`t:${row.id}`, row.state);
  if (data.index !== null) data.index.entries.forEach((e) => e.state !== "idle" && map.set(`i:${e.rowId}`, e.state));
  return map;
}

export function IndexScreen({ data, prev }: { data: IndexData; prev: IndexData | null }) {
  const lit = litFrom(prev);
  const entries = data.index?.entries ?? [];
  const used = data.query.usedIndex;

  return (
    <div className="ix">
      <div className="ix-query">
        <span className={`tag ${used ? "tag-on" : "tag-off"}`}>{used ? "用上索引" : "用不上索引"}</span>
        <span className="ix-query-text">{data.query.text}</span>
      </div>

      <div className="ix-top">
        <div className="ix-table">
          <LedgerTable table={data.table} lit={lit} prefix="t" />
        </div>

        <div className="ix-index">
          <div className="ledger-head">
            <span className="label glass-label">索引{data.index !== null ? `（${data.index.columns.join("，")}）` : ""}</span>
            <span className="ledger-count">{entries.length} 项</span>
          </div>
          {data.index === null ? (
            <div className="ix-noindex">这一帧没有建索引</div>
          ) : (
            <div className="ix-entries scroll-quiet">
              {entries.map((e, i) => (
                <div key={`${e.rowId}-${i}`} className={`ix-entry ${e.state !== "idle" ? "is-lit" : ""}`} style={toneVars(e.state)} data-state={e.state}>
                  <span className="ix-key">
                    {e.key.map((k, j) => (
                      <span key={j} className="ix-key-part">
                        {String(k)}
                      </span>
                    ))}
                  </span>
                  <span className="ix-arrow" aria-hidden="true">→</span>
                  <span className="ix-rowid">{e.rowId}</span>
                </div>
              ))}
            </div>
          )}

          <div className="ix-result">
            <div className="ix-result-head">
              <span className="label glass-label">结果</span>
              <span className="ledger-count">{data.result.length} 行</span>
            </div>
            <div className="ix-result-cells scroll-quiet">
              <div className="ledger-row ledger-headrow" style={{ ["--cols" as string]: `repeat(${Math.max(1, data.resultColumns.length)}, minmax(0,1fr))` } as CSSProperties}>
                {data.resultColumns.map((c, i) => (
                  <span key={`${c}-${i}`} className="ledger-col">
                    {c}
                  </span>
                ))}
              </div>
              {data.result.length === 0 ? (
                <div className="result-empty">（还没有行）</div>
              ) : (
                data.result.map((cells, i) => (
                  <div key={i} className="ledger-row" style={{ ["--cols" as string]: `repeat(${Math.max(1, cells.length)}, minmax(0,1fr))` } as CSSProperties}>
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

      <div className="ix-stats">
        <div className="stat">
          <span className="stat-label">检查行数</span>
          <span className="stat-num">{data.query.rowsExamined}</span>
        </div>
        <div className="stat">
          <span className="stat-label">回表</span>
          <span className={`stat-num ${data.query.tableFetches === 0 ? "stat-good" : ""}`}>{data.query.tableFetches}</span>
        </div>
        <div className="stat">
          <span className="stat-label">命中</span>
          <span className="stat-num">{data.query.matched}</span>
        </div>
      </div>
    </div>
  );
}
