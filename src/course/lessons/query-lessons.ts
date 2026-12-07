/**
 * 模块二：查询（4 课）
 */

import { hashJoin, nestedLoopJoin } from "../../engine/query/joins.js";
import { buildIndex, fullScan, seekIndex, type IndexEntry, type ScanReport } from "../../engine/query/index-scan.js";
import { ORDERS, PEOPLE, USERS } from "../../engine/query/tables.js";
import type { Cell } from "../frame.js";
import { makeCourse } from "../build.js";
import type { Course, State } from "../frame.js";
import { indexScreen, joinScreen } from "../views.js";

export function nestedLoopLesson(): Course {
  return makeCourse(
    {
      id: "query.nested-loop",
      module: "查询",
      title: "嵌套循环连接",
      question: "把两张表对起来，最笨的办法要比多少次？",
      pseudocode: [
        "取用户表的第一行",
        "取订单表的第一行",
        "比较两个用户 id 是否相等",
        "相等就拼进结果",
        "订单看完换下一个用户",
      ],
    },
    (rec) => {
      const outcome = nestedLoopJoin(USERS, ORDERS, "id", "用户 id");
      const total = USERS.rows.length * ORDERS.rows.length;

      rec.add(
        joinScreen({
          left: USERS,
          right: ORDERS,
          counters: [
            { label: "比较次数", value: 0 },
            { label: "结果行数", value: 0 },
          ],
          resultColumns: outcome.columns,
          result: [],
        }),
        `用户表 4 行，订单表 6 行。最笨的办法是一行一行地对：一共要比 ${total} 次。`,
        0,
      );

      let comparisons = 0;
      let resultCount = 0;
      const doneLeft = new Set<string>();

      for (const step of outcome.steps) {
        if (step.kind !== "compare") continue;
        comparisons += 1;
        if (step.hit) {
          resultCount += 1;
          if (step.leftId !== null) doneLeft.add(step.leftId);
        }

        const leftRow = USERS.rows.find((r) => r.id === step.leftId);
        const rightRow = ORDERS.rows.find((r) => r.id === step.rightId);
        const leftStates: Record<string, State> = {};
        for (const id of doneLeft) leftStates[id] = "done";
        if (step.leftId !== null) leftStates[step.leftId] = "reading";

        rec.add(
          joinScreen({
            left: USERS,
            right: ORDERS,
            leftStates,
            rightStates: { [step.rightId]: "reading" },
            counters: [
              { label: "比较次数", value: comparisons },
              { label: "结果行数", value: resultCount },
            ],
            resultColumns: outcome.columns,
            result: outcome.rows.slice(0, resultCount),
            cursor: { left: step.leftId, right: step.rightId },
          }),
          step.hit
            ? `${leftRow?.cells[1]} 和订单 ${rightRow?.cells[0]} 比：用户 id 都是 ${leftRow?.cells[0]}，拼进结果。`
            : `${leftRow?.cells[1]} 和订单 ${rightRow?.cells[0]} 比：${leftRow?.cells[0]} 和 ${rightRow?.cells[2]} 不等，跳过。`,
          step.hit ? 3 : 2,
        );
      }

      rec.add(
        joinScreen({
          left: USERS,
          right: ORDERS,
          counters: [
            { label: "比较次数", value: comparisons },
            { label: "结果行数", value: resultCount },
          ],
          resultColumns: outcome.columns,
          result: outcome.rows,
        }),
        `比完 ${comparisons} 次，得到 ${resultCount} 行。每比一次只前进一点点，这就是它慢的原因。`,
        4,
      );
    },
  );
}

export function hashJoinLesson(): Course {
  return makeCourse(
    {
      id: "query.hash-join",
      module: "查询",
      title: "哈希连接",
      question: "能不能每行只看一次？",
      pseudocode: [
        "先建哈希表",
        "把用户按 id 放进去",
        "再逐条读订单",
        "用 user_id 去哈希表里找",
        "找到就拼进结果",
      ],
    },
    (rec) => {
      const outcome = hashJoin(USERS, ORDERS, "id", "用户 id");

      rec.add(
        joinScreen({
          left: USERS,
          right: ORDERS,
          counters: [
            { label: "建表次数", value: 0 },
            { label: "探测次数", value: 0 },
          ],
          buckets: [],
          resultColumns: outcome.columns,
          result: [],
        }),
        "这次先把用户表变成一张哈希表：用 id 直接算出该放哪个桶，不用逐个比。",
        0,
      );

      let built = 0;
      let probed = 0;
      let resultCount = 0;
      const builtBuckets = new Set<string>();

      for (const step of outcome.steps) {
        if (step.kind === "build") {
          built += 1;
          const row = USERS.rows.find((r) => r.id === step.leftId);
          if (step.leftId !== null) builtBuckets.add(step.leftId);
          const buckets = outcome.buckets.filter((b) =>
            b.rowIds.some((id) => builtBuckets.has(id)),
          );
          rec.add(
            joinScreen({
              left: USERS,
              right: ORDERS,
              leftStates: Object.fromEntries([...builtBuckets].map((id) => [id, "done" as State])),
              counters: [
                { label: "建表次数", value: built },
                { label: "探测次数", value: 0 },
              ],
              buckets,
              resultColumns: outcome.columns,
              result: [],
              cursor: { left: step.leftId, right: null },
            }),
            `把 ${row?.cells[1]} 放进桶 ${row?.cells[0]}，一次就够，不用和别人比。`,
            1,
          );
          continue;
        }

        probed += 1;
        resultCount += step.matchedLeftIds.length;
        const order = ORDERS.rows.find((r) => r.id === step.rightId);
        rec.add(
          joinScreen({
            left: USERS,
            right: ORDERS,
            leftStates: Object.fromEntries([...builtBuckets].map((id) => [id, "done" as State])),
            rightStates: { [step.rightId]: "reading" },
            counters: [
              { label: "建表次数", value: outcome.buildCount },
              { label: "探测次数", value: probed },
            ],
            buckets: outcome.buckets,
            resultColumns: outcome.columns,
            result: outcome.rows.slice(0, resultCount),
            cursor: { left: step.leftId, right: step.rightId },
          }),
          step.hit
            ? `订单 ${order?.cells[0]} 算出来的桶里正好有人，直接拼进结果。`
            : `订单 ${order?.cells[0]} 算出来的桶是空的，没有匹配。`,
          3,
        );
      }

      rec.add(
        joinScreen({
          left: USERS,
          right: ORDERS,
          counters: [
            { label: "建表次数", value: outcome.buildCount },
            { label: "探测次数", value: outcome.probeCount },
          ],
          buckets: outcome.buckets,
          resultColumns: outcome.columns,
          result: outcome.rows,
        }),
        `建表 4 次加探测 6 次，一共 10 次，比 24 次少了一半多。`,
        4,
      );
    },
  );
}

function neutralReport(columns: string[]): ScanReport {
  return {
    columns,
    rows: [],
    rowsExamined: 0,
    tableFetches: 0,
    matched: 0,
    usedIndex: false,
    entriesRead: [],
  };
}

function entriesWithState(entries: IndexEntry[], matched: Set<string>): Array<{ key: Cell[]; rowId: string; state: State }> {
  return entries.map((e) => ({ key: [...e.key], rowId: e.rowId, state: matched.has(e.rowId) ? "done" : "idle" }));
}

export function compositeIndexLesson(): Course {
  return makeCourse(
    {
      id: "query.composite-index",
      module: "查询",
      title: "复合索引",
      question: "两列的索引，什么时候用不上？",
      pseudocode: [
        "看查询条件用到了哪几列",
        "从索引最左列开始匹配",
        "条件含最左列就能用索引",
        "定位到命中的那一段",
        "只读这一段里的行",
        "缺了最左列就只能全表扫",
      ],
    },
    (rec) => {
      const indexColumns = ["城市", "年龄"];
      const entries = buildIndex(PEOPLE, indexColumns);
      const idle = entriesWithState(entries, new Set());

      rec.add(
        indexScreen({
          table: PEOPLE,
          indexColumns,
          entries: idle,
          report: neutralReport(["城市", "年龄"]),
          queryText: "索引建在（城市，年龄）上",
        }),
        "人员表 8 行。索引按城市排，同一个城市里再按年龄排。",
        0,
      );

      rec.add(
        indexScreen({
          table: PEOPLE,
          indexColumns,
          entries: idle,
          report: neutralReport(["城市", "年龄"]),
          queryText: "索引的排列顺序",
        }),
        "注意顺序：先城市后年龄。查的时候也必须从城市这一头开始，不能直接跳到年龄。",
        1,
      );

      const q1 = seekIndex(PEOPLE, entries, indexColumns, ["上海"], ["年龄"]);
      const q1Entries = entriesWithState(entries, new Set(q1.entriesRead.map((e) => e.rowId)));

      rec.add(
        indexScreen({
          table: PEOPLE,
          indexColumns,
          entries: q1Entries,
          report: { ...q1, rows: [], rowsExamined: 0, matched: 0 },
          queryText: "查上海的人的年龄",
        }),
        `条件里有最左列城市：上海那一段是连续的 ${q1.matched} 项，一找就找到，不用从头翻。`,
        3,
      );

      rec.add(
        indexScreen({
          table: PEOPLE,
          indexColumns,
          entries: q1Entries,
          report: q1,
          queryText: "查上海的人的年龄",
        }),
        `读完这一段：检查 ${q1.rowsExamined} 行，命中 ${q1.matched} 行，一行都没白读。`,
        4,
      );

      const q2 = seekIndex(PEOPLE, entries, indexColumns, ["上海"], ["年龄"], 26);
      const q2Entries = entriesWithState(entries, new Set(q2.entriesRead.map((e) => e.rowId)));

      rec.add(
        indexScreen({
          table: PEOPLE,
          indexColumns,
          entries: q2Entries,
          report: { ...q2, rows: [], rowsExamined: 0, matched: 0 },
          queryText: "查上海且年龄不小于 26 的人的年龄",
        }),
        "城市加年龄：先定位到上海，再顺着年龄往后走，连前面那些年龄小的都跳过去了。",
        3,
      );

      rec.add(
        indexScreen({
          table: PEOPLE,
          indexColumns,
          entries: q2Entries,
          report: q2,
          queryText: "查上海且年龄不小于 26 的人的年龄",
        }),
        `只读 ${q2.rowsExamined} 行，命中 ${q2.matched} 行。两列都在条件里，索引裁得很干净。`,
        4,
      );

      const q3 = fullScan(PEOPLE, ["年龄"], (row) => (row.cells[2] as number) >= 26);
      rec.add(
        indexScreen({
          table: PEOPLE,
          indexColumns,
          entries: idle,
          report: { ...q3, rows: [], rowsExamined: 0, matched: 0 },
          queryText: "只查年龄不小于 26 的人",
        }),
        "现在只给年龄：索引的第一列是城市，跳不过去，这条路走不通。",
        5,
      );

      rec.add(
        indexScreen({
          table: PEOPLE,
          indexColumns,
          entries: idle,
          report: q3,
          queryText: "只查年龄不小于 26 的人",
        }),
        `只能全表扫：8 行全读一遍，最后留下 ${q3.matched} 行。索引还在，就是用不上。`,
        5,
      );
    },
  );
}

export function coveringIndexLesson(): Course {
  return makeCourse(
    {
      id: "query.covering-index",
      module: "查询",
      title: "覆盖索引",
      question: "怎样连表都不用回？",
      pseudocode: [
        "看查询要的列",
        "索引里有没有这些列",
        "有就不回表",
        "没有就得回表取值",
        "比较两种索引的回表次数",
      ],
    },
    (rec) => {
      const single = buildIndex(PEOPLE, ["城市"]);
      const both = buildIndex(PEOPLE, ["城市", "年龄"]);

      const withSingle = seekIndex(PEOPLE, single, ["城市"], ["上海"], ["年龄"]);
      const withBoth = seekIndex(PEOPLE, both, ["城市", "年龄"], ["上海"], ["年龄"]);

      const singleMatched = entriesWithState(single, new Set(withSingle.entriesRead.map((e) => e.rowId)));
      const bothMatched = entriesWithState(both, new Set(withBoth.entriesRead.map((e) => e.rowId)));

      rec.add(
        indexScreen({
          table: PEOPLE,
          indexColumns: ["城市"],
          entries: entriesWithState(single, new Set()),
          report: neutralReport(["年龄"]),
          queryText: "只要年龄，条件是城市是上海",
        }),
        "查询只要年龄这一列。第一个索引只建在城市上。",
        0,
      );

      rec.add(
        indexScreen({
          table: PEOPLE,
          indexColumns: ["城市"],
          entries: singleMatched,
          report: { ...withSingle, rows: [], rowsExamined: 0, matched: 0 },
          queryText: "只要年龄，条件是城市是上海",
        }),
        "索引里只有城市，没有年龄：命中是哪几行很快能找到，但年龄不在索引里。",
        1,
      );

      rec.add(
        indexScreen({
          table: PEOPLE,
          indexColumns: ["城市"],
          entries: singleMatched,
          report: withSingle,
          queryText: "只要年龄，条件是城市是上海",
          rowStates: Object.fromEntries(withSingle.entriesRead.map((e) => [e.rowId, "reading" as State])),
        }),
        `读 ${withSingle.rowsExamined} 个索引项，还得按地址回到表里取 ${withSingle.tableFetches} 次年龄。`,
        3,
      );

      rec.add(
        indexScreen({
          table: PEOPLE,
          indexColumns: ["城市", "年龄"],
          entries: entriesWithState(both, new Set()),
          report: neutralReport(["年龄"]),
          queryText: "只要年龄，条件是城市是上海",
        }),
        "把索引改成（城市，年龄）。现在年龄就在索引里，伸手就能拿到。",
        1,
      );

      rec.add(
        indexScreen({
          table: PEOPLE,
          indexColumns: ["城市", "年龄"],
          entries: bothMatched,
          report: { ...withBoth, rows: [], rowsExamined: 0, matched: 0 },
          queryText: "只要年龄，条件是城市是上海",
        }),
        "同样定位到上海那一段。区别是：要的列全在索引里，不用回表。",
        2,
      );

      rec.add(
        indexScreen({
          table: PEOPLE,
          indexColumns: ["城市", "年龄"],
          entries: bothMatched,
          report: withBoth,
          queryText: "只要年龄，条件是城市是上海",
        }),
        `读 ${withBoth.rowsExamined} 个索引项，回表 0 次，结果还是那 ${withBoth.matched} 个数。`,
        2,
      );

      rec.add(
        indexScreen({
          table: PEOPLE,
          indexColumns: ["城市", "年龄"],
          entries: bothMatched,
          report: withBoth,
          queryText: "两种索引对比",
        }),
        `回表从 ${withSingle.tableFetches} 次降到 0 次。要的列索引里全有，这就叫覆盖索引。`,
        4,
      );
    },
  );
}
