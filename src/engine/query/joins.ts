/**
 * 两种连接。
 *
 * 嵌套循环：左边每一行，把右边从头到尾比一遍。
 * 哈希连接：先把左边建成哈希表，再逐条探测右边。
 *
 * 两个函数都返回结果、计数和逐步动作，课程层照着动作录帧。
 */

import type { Cell } from "../../course/frame.js";
import { columnIndex, type Row, type Table } from "./tables.js";

export interface JoinStep {
  kind: "compare" | "build" | "probe";
  leftId: string | null;
  rightId: string;
  hit: boolean;
  /** 探测时命中的左边行 */
  matchedLeftIds: string[];
}

export interface JoinOutcome {
  columns: string[];
  rows: Cell[][];
  /** 比较或用表的次数，两个连接各有一条计数规则 */
  operations: number;
  steps: JoinStep[];
}

/** 左表按 keyColumn，右表按同名列。列名要一致，比如都用 id。 */
export function nestedLoopJoin(left: Table, right: Table, leftKey: string, rightKey: string): JoinOutcome {
  const leftIdx = columnIndex(left, leftKey);
  const rightIdx = columnIndex(right, rightKey);
  const rows: Cell[][] = [];
  const steps: JoinStep[] = [];
  let comparisons = 0;

  for (const l of left.rows) {
    for (const r of right.rows) {
      comparisons += 1;
      const hit = l.cells[leftIdx] === r.cells[rightIdx];
      steps.push({ kind: "compare", leftId: l.id, rightId: r.id, hit, matchedLeftIds: hit ? [l.id] : [] });
      if (hit) rows.push([...l.cells, ...r.cells]);
    }
  }

  return {
    columns: [...left.columns, ...right.columns.map((c) => `${right.name}.${c}`)],
    rows,
    operations: comparisons,
    steps,
  };
}

export interface HashBucket {
  key: Cell;
  rowIds: string[];
}

export interface HashJoinOutcome extends JoinOutcome {
  buckets: HashBucket[];
  buildCount: number;
  probeCount: number;
}

/** 左边建表，右边探测。operations = 左边行数 + 右边行数 */
export function hashJoin(left: Table, right: Table, leftKey: string, rightKey: string): HashJoinOutcome {
  const leftIdx = columnIndex(left, leftKey);
  const rightIdx = columnIndex(right, rightKey);
  const buckets: HashBucket[] = [];
  const byKey = new Map<Cell, Row[]>();
  const steps: JoinStep[] = [];

  for (const l of left.rows) {
    const key = l.cells[leftIdx];
    const bucket = byKey.get(key);
    if (bucket === undefined) {
      const fresh: Row[] = [l];
      byKey.set(key, fresh);
      buckets.push({ key, rowIds: [l.id] });
    } else {
      bucket.push(l);
      buckets.find((b) => b.key === key)?.rowIds.push(l.id);
    }
    steps.push({ kind: "build", leftId: l.id, rightId: "", hit: false, matchedLeftIds: [] });
  }

  const rows: Cell[][] = [];
  for (const r of right.rows) {
    const key = r.cells[rightIdx];
    const bucket = byKey.get(key) ?? [];
    const matchedLeftIds = bucket.map((l) => l.id);
    steps.push({
      kind: "probe",
      leftId: matchedLeftIds[0] ?? null,
      rightId: r.id,
      hit: bucket.length > 0,
      matchedLeftIds,
    });
    for (const l of bucket) rows.push([...l.cells, ...r.cells]);
  }

  return {
    columns: [...left.columns, ...right.columns.map((c) => `${right.name}.${c}`)],
    rows,
    operations: left.rows.length + right.rows.length,
    steps,
    buckets,
    buildCount: left.rows.length,
    probeCount: right.rows.length,
  };
}

/** 不计顺序地比较两个结果集 */
export function sameRows(a: Cell[][], b: Cell[][]): boolean {
  const key = (rows: Cell[][]): string[] => rows.map((r) => JSON.stringify(r)).sort();
  const ka = key(a);
  const kb = key(b);
  return ka.length === kb.length && ka.every((v, i) => v === kb[i]);
}