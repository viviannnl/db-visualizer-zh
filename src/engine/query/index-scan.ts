/**
 * 复合索引与覆盖索引的扫描器。
 *
 * 计数口径（写进交接文档，供测试和界面共用）：
 * - rowsExamined：一共读了多少“行”，读索引项和读表行都算一行；
 * - tableFetches：其中回表读了多少行。
 *
 * 只有查询条件从索引最左列开始连续匹配，才用得上索引。
 */

import type { Cell } from "../../course/frame.js";
import { columnIndex, rowValue, type Row, type Table } from "./tables.js";

export interface IndexEntry {
  key: Cell[];
  rowId: string;
}

export interface ScanReport {
  columns: string[];
  rows: Cell[][];
  rowsExamined: number;
  tableFetches: number;
  matched: number;
  usedIndex: boolean;
  /** 读到的索引项，按索引顺序 */
  entriesRead: IndexEntry[];
}

function compareCell(a: Cell, b: Cell): number {
  if (typeof a === "number" && typeof b === "number") return a - b;
  const sa = String(a);
  const sb = String(b);
  return sa < sb ? -1 : sa > sb ? 1 : 0;
}

/** 建索引：按键排序，键相同按表里的原顺序，保证确定性 */
export function buildIndex(table: Table, columns: string[]): IndexEntry[] {
  const indices = columns.map((c) => columnIndex(table, c));
  const entries = table.rows.map((row, order) => ({
    key: indices.map((i) => row.cells[i]),
    rowId: row.id,
    order,
  }));
  entries.sort((a, b) => {
    for (let i = 0; i < a.key.length; i += 1) {
      const c = compareCell(a.key[i], b.key[i]);
      if (c !== 0) return c;
    }
    return a.order - b.order;
  });
  return entries.map(({ key, rowId }) => ({ key, rowId }));
}

function rowById(table: Table, id: string): Row {
  const row = table.rows.find((r) => r.id === id);
  if (row === undefined) throw new Error(`没有这一行: ${id}`);
  return row;
}

/** 从索引最左列开始按前缀查找，可选再对下一列设下限（索引里能继续往下裁） */
export function seekIndex(
  table: Table,
  index: IndexEntry[],
  indexColumns: string[],
  prefix: Cell[],
  selectColumns: string[],
  nextColumnMin?: number,
): ScanReport {
  const rows: Cell[][] = [];
  const entriesRead: IndexEntry[] = [];
  let started = false;

  for (const entry of index) {
    let matchesPrefix = true;
    for (let i = 0; i < prefix.length; i += 1) {
      if (entry.key[i] !== prefix[i]) {
        matchesPrefix = false;
        break;
      }
    }
    if (!matchesPrefix) {
      if (started) break;
      continue;
    }
    if (nextColumnMin !== undefined) {
      const nextValue = entry.key[prefix.length];
      if (typeof nextValue !== "number" || nextValue < nextColumnMin) continue;
    }
    started = true;
    entriesRead.push(entry);
    const row = rowById(table, entry.rowId);
    rows.push(selectColumns.map((c) => rowValue(row, table, c)));
  }

  const covered = selectColumns.every((c) => indexColumns.includes(c));
  return {
    columns: selectColumns,
    rows,
    rowsExamined: entriesRead.length,
    tableFetches: covered ? 0 : entriesRead.length,
    matched: rows.length,
    usedIndex: true,
    entriesRead,
  };
}

/** 用不上索引时：整张表从头读到尾 */
export function fullScan(
  table: Table,
  selectColumns: string[],
  filter: (row: Row) => boolean,
): ScanReport {
  const rows: Cell[][] = [];
  for (const row of table.rows) {
    if (filter(row)) rows.push(selectColumns.map((c) => rowValue(row, table, c)));
  }
  return {
    columns: selectColumns,
    rows,
    rowsExamined: table.rows.length,
    tableFetches: table.rows.length,
    matched: rows.length,
    usedIndex: false,
    entriesRead: [],
  };
}