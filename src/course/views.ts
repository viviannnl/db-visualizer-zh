/**
 * 引擎状态 → 画面数据。
 *
 * 这一层只做「取快照」，不做判断：哪个键该高亮由课程层指定，
 * 这里只负责把引擎里的结构原样抄成纯数据。
 */

import type {
  BTreeScreen,
  ClusterScreen,
  IndexScreen,
  ItemView,
  JoinScreen,
  PageView,
  State,
  TableView,
  TxnScreen,
  TxnView,
  WalScreen,
} from "./frame.js";
import type { TreeView } from "../engine/btree/btree.js";
import type { Table, Row } from "../engine/query/tables.js";
import type { HashBucket } from "../engine/query/joins.js";
import type { ScanReport } from "../engine/query/index-scan.js";
import type { Version } from "../engine/txn/mvcc.js";
import type { Cluster } from "../engine/replication/cluster.js";
import type { LogRecord } from "../engine/recovery/wal.js";
import type { WalStore } from "../engine/recovery/wal.js";

export interface BTreeMarks {
  /** 光标停在这个节点 */
  cursor?: string | null;
  compare?: BTreeScreen["compare"];
  nodeStates?: Record<string, State>;
  keyStates?: Array<{ nodeId: string; index: number; state: State }>;
  picked?: number[];
  missAt?: string | null;
  /** 只给画面看：往这个节点里临时多画一个键（演示“放不下”那一刻） */
  inject?: { nodeId: string; key: number } | null;
}

export function btreeScreen(tree: TreeView, marks: BTreeMarks = {}): BTreeScreen {
  const nodes: BTreeScreen["nodes"] = [];
  const queue: string[] = tree.root === null ? [] : [tree.root];

  while (queue.length > 0) {
    const id = queue.shift() as string;
    const node = tree.node(id);
    let keys = [...node.keys];
    if (marks.inject !== undefined && marks.inject !== null && marks.inject.nodeId === id) {
      const injected = marks.inject.key;
      const at = keys.findIndex((k) => k > injected);
      keys = at < 0 ? [...keys, injected] : [...keys.slice(0, at), injected, ...keys.slice(at)];
    }

    nodes.push({
      id: node.id,
      leaf: node.leaf,
      keys: keys.map((value, index) => ({
        value,
        state:
          marks.keyStates?.find((k) => k.nodeId === id && k.index === index)?.state ??
          (marks.picked?.includes(value) === true ? "done" : "idle"),
      })),
      children: [...node.children],
      next: node.next,
      state:
        marks.nodeStates?.[id] ??
        (marks.cursor === id ? "reading" : marks.missAt === id ? "writing" : "idle"),
    });

    for (const child of node.children) queue.push(child);
  }

  return {
    kind: "btree",
    root: tree.root,
    nodes,
    compare: marks.compare ?? null,
    picked: marks.picked ?? [],
    missAt: marks.missAt ?? null,
  };
}

// ---------------------------------------------------------------- 表

export function tableView(t: Table, states: Record<string, State> = {}): TableView {
  return {
    title: t.name,
    columns: [...t.columns],
    rows: t.rows.map((row) => ({
      id: row.id,
      cells: [...row.cells],
      state: states[row.id] ?? "idle",
    })),
  };
}

export function joinScreen(input: {
  left: Table;
  right: Table;
  leftStates?: Record<string, State>;
  rightStates?: Record<string, State>;
  counters: Array<{ label: string; value: number }>;
  buckets?: HashBucket[] | null;
  resultColumns: string[];
  result: Array<Array<string | number>>;
  cursor?: { left: string | null; right: string | null };
}): JoinScreen {
  return {
    kind: "join",
    left: tableView(input.left, input.leftStates ?? {}),
    right: tableView(input.right, input.rightStates ?? {}),
    counters: input.counters.map((c) => ({ ...c })),
    buckets:
      input.buckets === undefined || input.buckets === null
        ? null
        : input.buckets.map((b) => ({
            key: b.key,
            rowIds: [...b.rowIds],
            state: "done" as State,
          })),
    resultColumns: [...input.resultColumns],
    result: input.result.map((r) => [...r]),
    cursor: input.cursor ?? { left: null, right: null },
  };
}

// ---------------------------------------------------------------- 索引

export function indexScreen(input: {
  table: Table;
  indexColumns: string[] | null;
  entries: Array<{ key: Array<string | number>; rowId: string; state: State }> | null;
  report: ScanReport;
  queryText: string;
  rowStates?: Record<string, State>;
}): IndexScreen {
  const report = input.report;
  return {
    kind: "index",
    table: tableView(input.table, input.rowStates ?? {}),
    index:
      input.indexColumns === null || input.entries === null
        ? null
        : {
            columns: [...input.indexColumns],
            entries: input.entries.map((e) => ({ key: [...e.key], rowId: e.rowId, state: e.state })),
          },
    query: {
      text: input.queryText,
      usedIndex: report.usedIndex,
      rowsExamined: report.rowsExamined,
      tableFetches: report.tableFetches,
      matched: report.matched,
    },
    resultColumns: [...report.columns],
    result: report.rows.map((r) => [...r]),
  };
}

// ---------------------------------------------------------------- 事务

export function txnScreen(input: {
  items: Array<{
    name: string;
    value: number;
    state?: State;
    versions?: Version[] | null;
  }>;
  txns: Array<{
    name: string;
    status: TxnView["status"];
    holds?: Array<{ item: string; mode: "S" | "X" }>;
    waitsFor?: string | null;
  }>;
  isolation?: string | null;
  reads?: Array<{ txn: string; value: number }>;
  waitGraph?: Array<{ from: string; to: string }>;
}): TxnScreen {
  const items: ItemView[] = input.items.map((item) => ({
    name: item.name,
    value: item.value,
    state: item.state ?? "idle",
    versions:
      item.versions === undefined || item.versions === null
        ? null
        : item.versions.map((v) => ({
            value: v.value,
            writer: v.writer,
            committed: v.commitSeq !== null,
            state: v.commitSeq === null ? "writing" : "done",
          })),
  }));

  return {
    kind: "txn",
    items,
    txns: input.txns.map((t) => ({
      name: t.name,
      status: t.status,
      state: t.status === "waiting" ? "writing" : t.status === "active" ? "reading" : "done",
      holds: (t.holds ?? []).map((h) => ({ ...h })),
      waitsFor: t.waitsFor ?? (input.waitGraph ?? []).find((e) => e.from === t.name)?.to ?? null,
    })),
    isolation: input.isolation ?? null,
    reads: (input.reads ?? []).map((r) => ({ ...r })),
    waitGraph: (input.waitGraph ?? []).map((e) => ({ ...e })),
  };
}

// ---------------------------------------------------------------- 日志

function logView(record: LogRecord, state: State = "idle"): WalScreen["disk"]["log"][number] {
  return {
    lsn: record.lsn,
    txn: record.txn,
    kind: record.kind,
    item: record.item,
    oldValue: record.oldValue,
    newValue: record.newValue,
    state,
  };
}

function pagesView(pages: Array<{ item: string; value: number }>, states: Record<string, State> = {}): PageView[] {
  return pages.map((p) => ({ item: p.item, value: p.value, state: states[p.item] ?? "idle" }));
}

export function walScreen(input: {
  store: WalStore;
  alive?: boolean;
  pageStates?: Record<string, State>;
  logStates?: Record<number, State>;
  bufferStates?: Record<number, State>;
  txns: Array<{ name: string; status: "active" | "committed" | "aborted" }>;
  phase: WalScreen["phase"];
}): WalScreen {
  const store = input.store;
  return {
    kind: "wal",
    memory: {
      alive: input.alive ?? true,
      pages: pagesView(store.memPagesView(), input.pageStates ?? {}),
      logBuffer: store.bufferView().map((r) => logView(r, input.bufferStates?.[r.lsn] ?? "writing")),
    },
    disk: {
      pages: pagesView(store.diskPagesView(), input.pageStates ?? {}),
      log: store.diskLogView().map((r) => logView(r, input.logStates?.[r.lsn] ?? "idle")),
    },
    txns: input.txns.map((t) => ({
      ...t,
      state: t.status === "active" ? "reading" : t.status === "committed" ? "done" : "writing",
    })),
    phase: input.phase,
  };
}

// ---------------------------------------------------------------- 复制

export function clusterScreen(input: {
  cluster: Cluster;
  mode: "async" | "sync";
  client: { waiting: boolean; lastValue: number | null };
  lost?: number | null;
  states?: Record<string, State>;
}): ClusterScreen {
  return {
    kind: "cluster",
    nodes: input.cluster.nodeIds().map((id) => {
      const v = input.cluster.view(id);
      return {
        id: v.id,
        role: v.role,
        alive: v.alive,
        entries: [...v.entries],
        lag: v.lag,
        state: input.states?.[id] ?? (v.alive ? "idle" : "writing"),
      };
    }),
    mode: input.mode,
    client: {
      waiting: input.client.waiting,
      acks: input.cluster.acks(),
      lastValue: input.client.lastValue,
    },
    lost: input.lost ?? null,
  };
}

/** 一行数据按列取出来，画结果表用 */
export function rowToCells(t: Table, row: Row, columns: string[]): Array<string | number> {
  return columns.map((c) => row.cells[t.columns.indexOf(c)]);
}