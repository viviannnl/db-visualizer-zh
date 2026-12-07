"use client";

import type { CSSProperties } from "react";

import type { BTreeScreen as BTreeData, BTreeNodeView, State } from "@/src/course/frame";
import { coolingOf, type LitMap } from "@/lib/cooling";
import { toneVars } from "@/lib/tone";
import { useMeasure } from "@/lib/useMeasure";

const MIN_ROW_H = 54;
const NODE_H = 32;
const PAD = 5;

/** 键窄到这个程度就把字也缩小，不然两位数字会顶出格子 */
const keyFont = (keyW: number) => (keyW < 15 ? 8.5 : keyW < 20 ? 9.5 : keyW < 28 ? 11 : 13.5);

interface Placed {
  node: BTreeNodeView;
  x: number;
  depth: number;
  w: number;
  keyW: number;
}

const toneOf = (state: State) => (state === "reading" ? "compare" : state === "writing" ? "swap" : "sorted");

function place(data: BTreeData, width: number): { placed: Placed[]; rows: number } {
  const byId = new Map(data.nodes.map((n) => [n.id, n]));
  const leaves = data.nodes.filter((n) => n.leaf);
  const colW = leaves.length > 0 ? width / leaves.length : width;
  // 手机上一层九个叶子时，键必须跟着列宽缩，宁可字小也不能互相压住
  const pad = colW < 62 ? 2 : PAD;
  // 键宽还要受「这一层最多几个键」约束：叶子有 3 个键时不能按 2 个键算宽度，否则会顶出玻璃
  const keysPerLeaf = Math.max(2, ...leaves.map((l) => l.keys.length));
  const keyW = Math.max(11, Math.min(56, (colW - pad * 2) / 2.6, (colW - pad * 2) / keysPerLeaf));

  const depth = new Map<string, number>();
  if (data.root !== null) {
    const queue: Array<[string, number]> = [[data.root, 0]];
    while (queue.length > 0) {
      const [id, d] = queue.shift() as [string, number];
      depth.set(id, d);
      const node = byId.get(id);
      if (node === undefined) continue;
      for (const child of node.children) queue.push([child, d + 1]);
    }
  }

  const slotOf = new Map<string, number>();
  leaves.forEach((leaf, i) => slotOf.set(leaf.id, i));
  const xOf = new Map<string, number>();
  for (const leaf of leaves) xOf.set(leaf.id, ((slotOf.get(leaf.id) ?? 0) + 0.5) * colW);
  for (const node of [...data.nodes].reverse()) {
    if (node.leaf) continue;
    const xs = node.children.map((c) => xOf.get(c)).filter((v): v is number => v !== undefined);
    if (xs.length > 0) xOf.set(node.id, xs.reduce((a, b) => a + b, 0) / xs.length);
  }

  const rows = Math.max(1, ...Array.from(depth.values())) + 1;
  const placed = data.nodes.map((node) => ({
    node,
    x: xOf.get(node.id) ?? width / 2,
    depth: depth.get(node.id) ?? 0,
    w: node.keys.length * keyW + pad * 2,
    keyW,
  }));

  return { placed, rows };
}

function litFrom(data: BTreeData | null): LitMap | null {
  if (data === null) return null;
  const map: LitMap = new Map();
  for (const node of data.nodes) {
    if (node.state !== "idle") map.set(`n:${node.id}`, node.state);
    node.keys.forEach((k, i) => {
      if (k.state !== "idle") map.set(`k:${node.id}:${i}:${k.value}`, k.state);
    });
  }
  return map;
}

const veil = (state: State): CSSProperties => ({ ["--cool" as string]: `var(--${toneOf(state)})` }) as CSSProperties;

export function BTreeScreen({ data, prev }: { data: BTreeData; prev: BTreeData | null }) {
  const { ref, w, h } = useMeasure<HTMLDivElement>();
  const lit = litFrom(prev);
  const { placed, rows } = place(data, Math.max(240, w - 4));
  const rowH = Math.max(MIN_ROW_H, Math.min(186, (h - 78) / rows));
  const canvasH = rows * rowH + 8;
  const byId = new Map(placed.map((p) => [p.node.id, p]));
  const yOf = (p: Placed) => p.depth * rowH + rowH / 2;
  const compare = data.compare;

  return (
    <div className="bt" ref={ref}>
      <div className="bt-lane">
        {compare !== null ? (
          <span className="chip chip-live">
            <span className="chip-key">{compare.probe}</span>
            <span className="chip-op">{compare.result === "eq" ? "=" : compare.result === "lt" ? "<" : "≥"}</span>
            <span className="chip-key">{compare.against}</span>
            <span className="chip-note">{compare.result === "eq" ? "相等" : compare.result === "lt" ? "往左" : "往右"}</span>
          </span>
        ) : (
          <span className="chip chip-quiet">这一帧没有比较</span>
        )}
      </div>

      <div className="bt-canvas" style={{ height: canvasH, marginBlock: "auto" }}>
        <svg className="bt-edges" width="100%" height={canvasH} aria-hidden="true">
          {placed.flatMap((p) =>
            p.node.children.map((childId) => {
              const child = byId.get(childId);
              if (child === undefined) return null;
              const y1 = yOf(p) + NODE_H / 2;
              const y2 = yOf(child) - NODE_H / 2;
              const mid = (y1 + y2) / 2;
              return <path key={`${p.node.id}-${childId}`} d={`M ${p.x} ${y1} C ${p.x} ${mid}, ${child.x} ${mid}, ${child.x} ${y2}`} className="bt-edge" />;
            }),
          )}
          {placed
            .filter((p) => p.node.leaf && p.node.next !== null)
            .map((p) => {
              const next = byId.get(p.node.next as string);
              if (next === undefined) return null;
              const x1 = p.x + p.w / 2 + 4;
              const x2 = next.x - next.w / 2 - 6;
              const y = yOf(p);
              return (
                <g key={`next-${p.node.id}`}>
                  <path d={`M ${x1} ${y} L ${x2} ${y}`} className="bt-edge bt-edge-next" />
                  <path d={`M ${x2 + 6} ${y} l -5 -3.2 M ${x2 + 6} ${y} l -5 3.2`} className="bt-edge bt-edge-next" />
                </g>
              );
            })}
        </svg>

        {placed.map((p) => {
          const nodeCool = coolingOf(lit, `n:${p.node.id}`, p.node.state);
          return (
            <div
              key={p.node.id}
              className={`bt-node ${p.node.leaf ? "is-leaf" : "is-inner"}`}
              style={{ left: p.x - p.w / 2, top: yOf(p) - NODE_H / 2, width: p.w, ...toneVars(p.node.state) }}
              data-state={p.node.state}
            >
              {p.node.keys.map((k, i) => {
                const cool = coolingOf(lit, `k:${p.node.id}:${i}:${k.value}`, k.state);
                return (
                  <span
                    key={`${k.value}-${i}`}
                    className="bt-key"
                    style={{ width: p.keyW, fontSize: keyFont(p.keyW), ...toneVars(k.state) }}
                    data-state={k.state}
                  >
                    {k.value}
                    {cool !== null ? <span className="cool-veil" style={veil(cool)} /> : null}
                  </span>
                );
              })}
              {nodeCool !== null ? <span className="cool-veil" style={veil(nodeCool)} /> : null}
              {data.missAt === p.node.id ? (
                <span className="bt-miss" aria-label="这里没有这个键">
                  ✕
                </span>
              ) : null}
            </div>
          );
        })}
      </div>

      <div className="bt-foot">
        <span className="label">已取出</span>
        {data.picked.length === 0 ? <span className="bt-picked-empty">—</span> : data.picked.map((v, i) => <span key={`${v}-${i}`} className="bt-picked">{v}</span>)}
        <span className="bt-hint">叶子之间的箭头：可以从左往右扫</span>
      </div>
    </div>
  );
}