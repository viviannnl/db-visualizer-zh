"use client";

import type { CSSProperties } from "react";

import type { State, TxnScreen as TxnData } from "@/src/course/frame";
import { coolingOf } from "@/lib/cooling";
import { toneVars } from "@/lib/tone";

const STATUS_WORD: Record<string, string> = {
  active: "干活中",
  waiting: "等锁",
  committed: "已提交",
  rolledback: "已回滚",
};

const toneOf = (state: State) => (state === "idle" ? "idle" : state === "reading" ? "compare" : state === "writing" ? "swap" : "sorted");
const veil = (state: State): CSSProperties => ({ ["--cool" as string]: `var(--${toneOf(state)})` }) as CSSProperties;

function litFrom(data: TxnData | null) {
  if (data === null) return null;
  const map = new Map<string, State>();
  for (const item of data.items) if (item.state !== "idle") map.set(`i:${item.name}`, item.state);
  for (const t of data.txns) if (t.state !== "idle") map.set(`x:${t.name}`, t.state);
  return map;
}

export function TxnScreen({ data, prev }: { data: TxnData; prev: TxnData | null }) {
  const lit = litFrom(prev);
  const hasVersions = data.items.some((i) => i.versions !== null);

  return (
    <div className="tx">
      <div className="tx-head">
        {data.isolation !== null ? <span className="tag tag-iso">{data.isolation}</span> : <span className="tag tag-quiet">单版本 · 加锁</span>}
        <span className="tx-head-note">{hasVersions ? "每个版本记着谁写的、提交了没有" : "读和写都先拿锁"}</span>
      </div>

      <div className="tx-body">
        <div className="tx-items">
          {data.items.map((item) => {
            const cool = coolingOf(lit, `i:${item.name}`, item.state);
            return (
              <div key={item.name} className="tx-item" data-state={item.state} style={toneVars(item.state)}>
                <div className="tx-item-top">
                  <span className="tx-item-name">{item.name}</span>
                  <span className="tx-item-state">{item.state === "idle" ? "" : item.state === "reading" ? "正在读" : item.state === "writing" ? "正在改" : "已确定"}</span>
                </div>
                <div className={`tx-item-val ${item.state !== "idle" ? "phosphor" : ""}`} style={{ color: `var(--${toneOf(item.state)})` }}>
                  {item.value}
                </div>
                {item.versions !== null ? (
                  <div className="tx-versions">
                    {item.versions.map((v, i) => (
                      <span key={`${v.value}-${i}`} className="version" data-committed={v.committed ? "true" : "false"} style={toneVars(v.state)}>
                        <span className="version-val">{v.value}</span>
                        <span className="version-who">{v.writer}</span>
                        <span className="version-flag">{v.committed ? "已提交" : "未提交"}</span>
                      </span>
                    ))}
                  </div>
                ) : null}
                {cool !== null ? <span className="cool-veil" style={veil(cool)} /> : null}
              </div>
            );
          })}
        </div>

        <div className="tx-txns">
          <div className="ledger-head">
            <span className="label glass-label">事务</span>
            <span className="ledger-count">{data.txns.length}</span>
          </div>
          {data.txns.map((t) => {
            const cool = coolingOf(lit, `x:${t.name}`, t.state);
            const tstate: State = t.status === "waiting" ? "writing" : t.status === "active" ? "reading" : "done";
            return (
              <div key={t.name} className={`tx-txn ${t.status === "waiting" ? "is-waiting" : ""}`} data-status={t.status} style={toneVars(tstate)}>
                <span className="tx-name">{t.name}</span>
                <span className="tx-status">{STATUS_WORD[t.status] ?? t.status}</span>
                <span className="tx-holds">
                  {t.holds.length === 0 ? <span className="tx-hold-none">无锁</span> : t.holds.map((h, i) => (
                    <span key={`${h.item}-${i}`} className={`lock ${h.mode === "X" ? "lock-x" : "lock-s"}`}>
                      {h.item} {h.mode}
                    </span>
                  ))}
                </span>
                {t.waitsFor !== null ? <span className="tx-wait">← 等 {t.waitsFor}</span> : null}
                {cool !== null ? <span className="cool-veil" style={veil(cool)} /> : null}
              </div>
            );
          })}
          {data.waitGraph.length > 0 ? (
            <div className="tx-graph">
              <span className="label glass-label">谁在等谁</span>
              {data.waitGraph.map((e, i) => (
                <span key={`${e.from}-${e.to}-${i}`} className="wait-edge">
                  <span className="wait-from">{e.from}</span>
                  <span className="wait-arrow" aria-hidden="true">⟶</span>
                  <span className="wait-to">{e.to}</span>
                </span>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      <div className="tx-reads">
        <span className="label glass-label">读到的值</span>
        {data.reads.length === 0 ? (
          <span className="tx-read-empty">还没有读</span>
        ) : (
          data.reads.map((r, i) => (
            <span key={i} className="read-chip">
              <span className="read-who">{r.txn}</span>
              <span className="read-val">{r.value}</span>
            </span>
          ))
        )}
      </div>
    </div>
  );
}