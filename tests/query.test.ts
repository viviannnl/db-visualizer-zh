import { describe, expect, it } from "vitest";

import { hashJoin, nestedLoopJoin, sameRows } from "../src/engine/query/joins.js";
import { buildIndex, fullScan, seekIndex } from "../src/engine/query/index-scan.js";
import { ORDERS, PEOPLE, USERS } from "../src/engine/query/tables.js";
import type { Cell } from "../src/course/frame.js";

/** 最笨的写法：两层循环逐对比较，测试拿它当标准答案 */
function naiveJoin(): Cell[][] {
  const rows: Cell[][] = [];
  for (const user of USERS.rows) {
    for (const order of ORDERS.rows) {
      if (user.cells[0] === order.cells[1]) rows.push([...user.cells, ...order.cells]);
    }
  }
  return rows;
}

describe("第 1 条：两种连接的结果都等于逐对比较", () => {
  it("嵌套循环连接", () => {
    const outcome = nestedLoopJoin(USERS, ORDERS, "id", "用户 id");
    expect(sameRows(outcome.rows, naiveJoin())).toBe(true);
  });

  it("哈希连接", () => {
    const outcome = hashJoin(USERS, ORDERS, "id", "用户 id");
    expect(sameRows(outcome.rows, naiveJoin())).toBe(true);
  });
});

describe("第 2 条：嵌套循环比较 24 次", () => {
  it("4 × 6 = 24", () => {
    const outcome = nestedLoopJoin(USERS, ORDERS, "id", "用户 id");
    expect(outcome.operations).toBe(24);
    expect(outcome.steps.length).toBe(24);
  });
});

describe("第 3 条：哈希连接操作 10 次", () => {
  it("建表 4 次 + 探测 6 次", () => {
    const outcome = hashJoin(USERS, ORDERS, "id", "用户 id");
    expect(outcome.buildCount).toBe(4);
    expect(outcome.probeCount).toBe(6);
    expect(outcome.operations).toBe(10);
  });
});

describe("第 4 条：复合索引（城市，年龄）", () => {
  const indexColumns = ["城市", "年龄"];
  const entries = buildIndex(PEOPLE, indexColumns);

  it("只按城市查，用得上索引，检查行数等于命中行数", () => {
    const report = seekIndex(PEOPLE, entries, indexColumns, ["上海"], ["年龄"]);
    expect(report.usedIndex).toBe(true);
    expect(report.matched).toBeGreaterThan(0);
    expect(report.rowsExamined).toBe(report.matched);
  });

  it("按城市加年龄查，用得上索引，检查行数等于命中行数", () => {
    const report = seekIndex(PEOPLE, entries, indexColumns, ["上海"], ["年龄"], 26);
    expect(report.usedIndex).toBe(true);
    expect(report.matched).toBeGreaterThan(0);
    expect(report.rowsExamined).toBe(report.matched);
  });

  it("只按年龄查，用不上索引，要检查全部 8 行", () => {
    const report = fullScan(PEOPLE, ["年龄"], (row) => (row.cells[2] as number) >= 26);
    expect(report.usedIndex).toBe(false);
    expect(report.rowsExamined).toBe(8);
  });
});

describe("第 5 条：三种查询的结果都等于全表扫描", () => {
  const indexColumns = ["城市", "年龄"];
  const entries = buildIndex(PEOPLE, indexColumns);

  it("只按城市", () => {
    const withIndex = seekIndex(PEOPLE, entries, indexColumns, ["上海"], ["年龄"]);
    const table = fullScan(PEOPLE, ["年龄"], (row) => row.cells[1] === "上海");
    expect(sameRows(withIndex.rows, table.rows)).toBe(true);
  });

  it("按城市加年龄", () => {
    const withIndex = seekIndex(PEOPLE, entries, indexColumns, ["上海"], ["年龄"], 26);
    const table = fullScan(
      PEOPLE,
      ["年龄"],
      (row) => row.cells[1] === "上海" && (row.cells[2] as number) >= 26,
    );
    expect(sameRows(withIndex.rows, table.rows)).toBe(true);
  });

  it("只按年龄", () => {
    const report = fullScan(PEOPLE, ["年龄"], (row) => (row.cells[2] as number) >= 26);
    const table = fullScan(PEOPLE, ["年龄"], (row) => (row.cells[2] as number) >= 26);
    expect(sameRows(report.rows, table.rows)).toBe(true);
  });
});

describe("第 6 条：覆盖索引", () => {
  const single = buildIndex(PEOPLE, ["城市"]);
  const both = buildIndex(PEOPLE, ["城市", "年龄"]);

  it("索引只建在城市上，回表次数等于命中行数", () => {
    const report = seekIndex(PEOPLE, single, ["城市"], ["上海"], ["年龄"]);
    expect(report.tableFetches).toBe(report.matched);
    expect(report.matched).toBe(3);
  });

  it("索引建在（城市，年龄）上，回表 0 次", () => {
    const report = seekIndex(PEOPLE, both, ["城市", "年龄"], ["上海"], ["年龄"]);
    expect(report.tableFetches).toBe(0);
    expect(report.matched).toBe(3);
  });

  it("两种索引的结果相同", () => {
    const a = seekIndex(PEOPLE, single, ["城市"], ["上海"], ["年龄"]);
    const b = seekIndex(PEOPLE, both, ["城市", "年龄"], ["上海"], ["年龄"]);
    expect(sameRows(a.rows, b.rows)).toBe(true);
  });
});