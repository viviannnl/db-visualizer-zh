"use client";

import type { CSSProperties } from "react";

import type { LogView, PageView, State, WalScreen as WalData } from "@/src/course/frame";

const PHASE_WORD: Record<WalData["phase"], string> = {
  normal: "正常",
  crash: "断电",
  analyze: "分析",
  redo: "重做",
  undo: "撤销",
  done: "结束",
};

const KIND_WORD: Record<LogView["kind"], string> = {
  begin: "begin",
  update: "update",
  commit: "commit",
  abort: "abort",
};

const toneOf = (state: State) => (state === "idle" ? "idle" : state === "reading" ? "compare" : state === "writing" ? "swap" : "sorted");
const veil = (state: State): CSSProperties => ({ ["--cool" as string]: `var(--${toneOf(state)})` }) as CSSProperties;

function litFrom(data: WalData | null) {
  if (data === null) return null;
  const map = new Map<string, State>();
  for (const p of data.memory.pages) if (p.state !== "idle") map.set(`mp:${p.item}`, p.state);
  for (const p of data.disk.pages) if (p.state !== "idle") map.set(`dp:${p.item}`, p.state);
  for (const r of data.memory.logBuffer) if (r.state !== "idle") map.set(`ml:${r.lsn}`, r.state);
  for (const r of data.disk.log) if (r.state !== "idle") map.set(`dl:${r.lsn}`, r.state);
  return map;
}

function Pages({ pages, where }: { pages: PageView[]; where: "m" | "d" }) {
  return (
    <div className="wal-pages">
      {pages.map((p) => (
        <div key={p.item} className="wal-page" style={{ ["--tone" as string]: `var(--${toneOf(p.state)})` } as CSSProperties} data-state={p.state}>
          <span className="wal-page-name">{p.item}</span>
          <span className="wal-page-val">{p.value}</span>
          {p.state !== "idle" ? <span className="wal-page-dot" aria-hidden="true" data-where={where} /> : null}
        </div>
      ))}
    </div>
  );
}

function LogList({ rows, lit, prefix }: { rows: LogView[]; lit: Map<string, State> | null; prefix: "ml" | "dl" }) {
  if (rows.length === 0) return <div className="wal-log-empty">（空）</div>;
  return (
    <ol className="wal-log scroll-quiet">
      {rows.map((r) => {
        const cool = lit?.get(`${prefix}:${r.lsn}`);
        const nowIdle = r.state === "idle";
        return (
          <li key={r.lsn} className="wal-logrow" style={{ ["--tone" as string]: `var(--${toneOf(r.state)})` } as CSSProperties} data-state={r.state} data-kind={r.kind}>
            <span className="wal-lsn">{String(r.lsn).padStart(2, "0")}</span>
            <span className="wal-txn">{r.txn}</span>
            <span className="wal-kind">{KIND_WORD[r.kind]}</span>
            <span className="wal-change">{r.item === null ? "—" : `${r.item} ${r.oldValue} → ${r.newValue}`}</span>
            {cool !== undefined && nowIdle ? <span className="cool-veil" style={veil(cool)} /> : null}
          </li>
        );
      })}
    </ol>
  );
}

export function WalScreen({ data, prev }: { data: WalData; prev: WalData | null }) {
  const lit = litFrom(prev);
  const alive = data.memory.alive;

  return (
    <div className="wal">
      <div className="wal-head">
        <span className={`tag ${data.phase === "crash" ? "tag-bad" : data.phase === "done" ? "tag-good" : "tag-iso"}`}>{PHASE_WORD[data.phase]}</span>
        <div className="wal-txns">
          {data.txns.map((t) => (
            <span key={t.name} className="wal-txn-chip" data-status={t.status} style={{ ["--tone" as string]: `var(--${t.status === "committed" ? "sorted" : t.status === "aborted" ? "swap" : "compare"})` } as CSSProperties}>
              {t.name}
              <span className="wal-txn-status">{t.status === "committed" ? "已提交" : t.status === "aborted" ? "已回滚" : "进行中"}</span>
            </span>
          ))}
        </div>
      </div>

      <div className="wal-cols">
        <section className={`wal-side ${alive ? "" : "is-dead"}`} aria-label="内存">
          <header className="wal-side-head">
            <span className="label glass-label">内存</span>
            {alive ? <span className="wal-side-note">掉电就没了</span> : <span className="wal-dead">断电 · 全部丢失</span>}
          </header>
          <div className="wal-body">
            {alive ? (
              <>
                <div className="wal-block">
                  <span className="wal-sub">数据页</span>
                  <Pages pages={data.memory.pages} where="m" />
                </div>
                <div className="wal-block">
                  <span className="wal-sub">未写盘的日志</span>
                  <LogList rows={data.memory.logBuffer} lit={lit} prefix="ml" />
                </div>
              </>
            ) : (
              <div className="wal-block wal-block-void">
                <span className="wal-sub">数据页与未写盘的日志</span>
                <div className="wal-void" aria-hidden="true" />
              </div>
            )}
          </div>
        </section>

        <div className="wal-divider" aria-hidden="true" />

        <section className="wal-side" aria-label="磁盘">
          <header className="wal-side-head">
            <span className="label glass-label">磁盘</span>
            <span className="wal-side-note">断电也在</span>
          </header>
          <div className="wal-body">
            <div className="wal-block">
              <span className="wal-sub">数据页</span>
              <Pages pages={data.disk.pages} where="d" />
            </div>
            <div className="wal-block">
              <span className="wal-sub">日志文件</span>
              <LogList rows={data.disk.log} lit={lit} prefix="dl" />
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}