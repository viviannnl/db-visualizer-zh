/**
 * 查询模块写死的数据。不用随机数，每次构建都是同一份。
 */

import type { Cell } from "../../course/frame.js";

export interface Row {
  id: string;
  cells: Cell[];
}

export interface Table {
  name: string;
  columns: string[];
  rows: Row[];
}

function table(name: string, columns: string[], rows: Array<[string, ...Cell[]]>): Table {
  return { name, columns, rows: rows.map(([id, ...cells]) => ({ id, cells })) };
}

/** 4 行用户表 */
export const USERS: Table = table(
  "用户表",
  ["id", "姓名"],
  [
    ["u1", 1, "艾丽"],
    ["u2", 2, "博文"],
    ["u3", 3, "陈曦"],
    ["u4", 4, "达娜"],
  ],
);

/** 6 行订单表，每个订单属于某个用户 */
export const ORDERS: Table = table(
  "订单表",
  ["订单号", "用户 id", "金额"],
  [
    ["o1", 101, 1, 120],
    ["o2", 102, 1, 80],
    ["o3", 103, 2, 200],
    ["o4", 104, 3, 65],
    ["o5", 105, 3, 45],
    ["o6", 106, 4, 300],
  ],
);

/** 8 行人员表，城市只有三种 */
export const PEOPLE: Table = table(
  "人员表",
  ["id", "城市", "年龄"],
  [
    ["p1", 1, "上海", 24],
    ["p2", 2, "上海", 26],
    ["p3", 3, "上海", 31],
    ["p4", 4, "天津", 22],
    ["p5", 5, "天津", 29],
    ["p6", 6, "天津", 35],
    ["p7", 7, "成都", 27],
    ["p8", 8, "成都", 33],
  ],
);

export function columnIndex(t: Table, column: string): number {
  const index = t.columns.indexOf(column);
  if (index < 0) throw new Error(`表 ${t.name} 没有列 ${column}`);
  return index;
}

export function rowValue(row: Row, t: Table, column: string): Cell {
  return row.cells[columnIndex(t, column)];
}