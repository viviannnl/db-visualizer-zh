"use client";

import type { CSSProperties } from "react";

import type { ClusterScreen as ClusterData, State } from "@/src/course/frame";

const toneOf = (state: State) => (state === "idle" ? "idle" : state === "reading" ? "compare" : state === "writing" ? "swap" : "sorted");
const veil = (state: State): CSSProperties => ({ ["--cool" as string]: `var(--${toneOf(state)})` }) as CSSProperties;

export function ClusterScreen({ data, prev }: { data: ClusterData; prev: ClusterData | null }) {
  const prevLit = prev === null ? null : new Map(prev.nodes.filter((n) => n.state !== "idle").map((n) => [n.id, n.state]));
  const alive = data.nodes.filter((n) => n.alive).length;

  return (
    <div className="cl">
      <div className="cl-head">
        <span className={`tag ${data.mode === "sync" ? "tag-good" : "tag-iso"}`}>{data.mode === "sync" ? "同步复制" : "异步复制"}</span>
        {data.lost !== null ? <span className="tag tag-bad">丢了 {data.lost} 条</span> : null}
        <span className="cl-head-note">
          {alive} / {data.nodes.length} 个节点在线
        </span>
      </div>

      <div className="cl-nodes">
        {data.nodes.map((n) => {
          const cool = prevLit?.get(n.id) !== undefined && n.state === "idle" ? prevLit?.get(n.id) : undefined;
          return (
            <div key={n.id} className={`cl-node ${n.alive ? "" : "is-dead"}`} data-role={n.role} data-state={n.state}>
              <header className="cl-node-head">
                <span className="cl-node-name">{n.id}</span>
                <span className={`role-chip ${n.role === "master" ? "role-master" : "role-replica"}`}>{n.role === "master" ? "主" : "从"}</span>
                <span className="cl-node-led" data-on={n.alive ? "true" : "false"} aria-hidden="true" />
              </header>

              <div className="cl-log">
                <span className="cl-log-label">日志</span>
                {n.entries.length === 0 ? (
                  <span className="cl-empty">空日志</span>
                ) : (
                  n.entries.map((v, i) => (
                    <span key={`${v}-${i}`} className="cl-entry" style={{ ["--i" as string]: `${i}` } as CSSProperties}>
                      {v}
                    </span>
                  ))
                )}
              </div>

              <footer className="cl-node-foot">
                <span className="cl-count">{n.entries.length} 条</span>
                <span className={`cl-lag ${n.lag > 0 ? "is-behind" : ""}`}>{n.lag > 0 ? `落后 ${n.lag}` : "追平"}</span>
              </footer>
              {cool !== undefined ? <span className="cool-veil" style={veil(cool)} /> : null}
            </div>
          );
        })}
      </div>

      <div className="cl-client">
        <span className="label glass-label">客户端</span>
        <span className="cl-client-val">{data.client.lastValue ?? "—"}</span>
        <span className={`cl-client-state ${data.client.waiting ? "is-waiting" : "is-ok"}`}>{data.client.waiting ? "等答复" : "已答复"}</span>
        <span className="cl-client-acks">已答复 {data.client.acks} 次</span>
      </div>
    </div>
  );
}