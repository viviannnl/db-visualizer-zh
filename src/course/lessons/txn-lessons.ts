/**
 * 模块三：事务（5 课）
 *
 * 前两课与死锁用单版本加锁模型；多版本那两课读不加锁。
 * 这是规格里那句「读用共享锁」的唯一例外，已与需求方确认。
 */

import { LockManager } from "../../engine/txn/lock.js";
import { MvccStore, type Isolation, type Version } from "../../engine/txn/mvcc.js";
import { makeCourse } from "../build.js";
import type { Course, State, TxnScreen } from "../frame.js";
import { txnScreen } from "../views.js";

type TxnStatus = "active" | "waiting" | "committed" | "rolledback";

function screen(input: {
  items: Array<{ name: string; value: number; state?: State; versions?: Version[] | null }>;
  txns: Array<{ name: string; status: TxnStatus }>;
  manager?: LockManager;
  isolation?: string | null;
  reads?: Array<{ txn: string; value: number }>;
}): TxnScreen {
  const snapshot = input.manager?.snapshot();
  return txnScreen({
    items: input.items,
    txns: input.txns.map((t) => ({
      name: t.name,
      status: t.status,
      holds:
        input.manager === undefined
          ? []
          : input.manager.holds(t.name).map((h) => ({ item: h.item, mode: h.mode === "exclusive" ? "X" : "S" })),
      waitsFor: null,
    })),
    isolation: input.isolation ?? null,
    reads: input.reads ?? [],
    waitGraph: snapshot?.waitGraph ?? [],
  });
}

export function lostUpdateLesson(): Course {
  return makeCourse(
    {
      id: "txn.lost-update",
      module: "事务",
      title: "丢失更新",
      question: "两个人同时改一个数，会怎样？",
      pseudocode: [
        "甲读出余额 100",
        "乙也读出 100",
        "甲加 50 写回",
        "乙也加 50 写回",
        "乙的写覆盖了甲的",
      ],
    },
    (rec) => {
      const reads: Array<{ txn: string; value: number }> = [];
      const status: Record<string, TxnStatus> = { 甲: "active", 乙: "active" };

      rec.add(
        screen({ items: [{ name: "x", value: 100 }], txns: [{ name: "甲", status: "active" }, { name: "乙", status: "active" }] }),
        "余额 x 是 100，甲和乙都想给它加 50。两个人各自读出 100，各自算 150。",
        0,
      );

      reads.push({ txn: "甲", value: 100 });
      rec.add(
        screen({
          items: [{ name: "x", value: 100, state: "reading" }],
          txns: [{ name: "甲", status: "active" }, { name: "乙", status: "active" }],
          reads: [...reads],
        }),
        "甲先读出 100，在手里算 100 加 50。",
        0,
      );

      reads.push({ txn: "乙", value: 100 });
      rec.add(
        screen({
          items: [{ name: "x", value: 100, state: "reading" }],
          txns: [{ name: "甲", status: "active" }, { name: "乙", status: "active" }],
          reads: [...reads],
        }),
        "乙也读出 100。甲还没写回去，所以乙看到的还是旧值。",
        1,
      );

      rec.add(
        screen({
          items: [{ name: "x", value: 150, state: "writing" }],
          txns: [{ name: "甲", status: "active" }, { name: "乙", status: "active" }],
          reads: [...reads],
        }),
        "甲把 150 写回，x 现在是 150。",
        2,
      );

      rec.add(
        screen({
          items: [{ name: "x", value: 150, state: "writing" }],
          txns: [{ name: "甲", status: "active" }, { name: "乙", status: "active" }],
          reads: [...reads],
        }),
        "乙也把 150 写回——它手里算的还是 100 加 50。",
        3,
      );

      status.甲 = "committed";
      rec.add(
        screen({
          items: [{ name: "x", value: 150, state: "done" }],
          txns: [{ name: "甲", status: "committed" }, { name: "乙", status: "active" }],
          reads: [...reads],
        }),
        "甲提交。",
        4,
      );

      status.乙 = "committed";
      rec.add(
        screen({
          items: [{ name: "x", value: 150, state: "done" }],
          txns: [{ name: "甲", status: "committed" }, { name: "乙", status: "committed" }],
          reads: [...reads],
        }),
        "乙提交。两次各加 50，余额却只多了 50：甲的那次被乙盖掉了。",
        4,
      );
    },
  );
}

export function lockingLesson(): Course {
  return makeCourse(
    {
      id: "txn.locking",
      module: "事务",
      title: "加锁",
      question: "怎样让他们排队？",
      pseudocode: [
        "甲先申请 x 的排他锁",
        "拿到锁才能读改",
        "乙申请同一把锁",
        "拿不到就排队等",
        "甲提交后释放",
        "乙拿到锁再读改",
      ],
    },
    (rec) => {
      const manager = new LockManager();
      manager.register("甲");
      manager.register("乙");
      const reads: Array<{ txn: string; value: number }> = [];
      let x = 100;

      rec.add(
        screen({ items: [{ name: "x", value: x }], txns: [{ name: "甲", status: "active" }, { name: "乙", status: "active" }], manager }),
        "同样两个人，这次先抢锁：想改 x，得先拿到 x 的排他锁。",
        0,
      );

      manager.acquire("甲", "x", "exclusive");
      rec.add(
        screen({ items: [{ name: "x", value: x, state: "writing" }], txns: [{ name: "甲", status: "active" }, { name: "乙", status: "active" }], manager }),
        "甲拿到排他锁。锁在它手上，别人碰不了 x。",
        0,
      );

      manager.acquire("乙", "x", "exclusive");
      rec.add(
        screen({ items: [{ name: "x", value: x, state: "writing" }], txns: [{ name: "甲", status: "active" }, { name: "乙", status: "waiting" }], manager }),
        "乙也来申请同一把锁，拿不到，只能排队等。",
        3,
      );

      reads.push({ txn: "甲", value: x });
      rec.add(
        screen({ items: [{ name: "x", value: x, state: "reading" }], txns: [{ name: "甲", status: "active" }, { name: "乙", status: "waiting" }], manager, reads: [...reads] }),
        "甲读 100，算 150。乙还在等，动不了这一行。",
        1,
      );

      x = 150;
      rec.add(
        screen({ items: [{ name: "x", value: x, state: "writing" }], txns: [{ name: "甲", status: "active" }, { name: "乙", status: "waiting" }], manager, reads: [...reads] }),
        "甲写回 150。",
        1,
      );

      manager.releaseAll("甲");
      rec.add(
        screen({ items: [{ name: "x", value: x, state: "writing" }], txns: [{ name: "甲", status: "committed" }, { name: "乙", status: "active" }], manager, reads: [...reads] }),
        "甲提交，锁一次全部释放。排在最前面的乙自然拿到锁。",
        4,
      );

      reads.push({ txn: "乙", value: x });
      rec.add(
        screen({ items: [{ name: "x", value: x, state: "reading" }], txns: [{ name: "甲", status: "committed" }, { name: "乙", status: "active" }], manager, reads: [...reads] }),
        "乙这才读到 150——甲改完的那一版。",
        5,
      );

      x = 200;
      rec.add(
        screen({ items: [{ name: "x", value: x, state: "writing" }], txns: [{ name: "甲", status: "committed" }, { name: "乙", status: "active" }], manager, reads: [...reads] }),
        "乙加 50，写成 200。",
        5,
      );

      manager.releaseAll("乙");
      rec.add(
        screen({ items: [{ name: "x", value: x, state: "done" }], txns: [{ name: "甲", status: "committed" }, { name: "乙", status: "committed" }], manager, reads: [...reads] }),
        "乙提交。两次各加 50，这次余额是 200，一次都没丢。",
        5,
      );
    },
  );
}

export function deadlockLesson(): Course {
  return makeCourse(
    {
      id: "txn.deadlock",
      module: "事务",
      title: "死锁",
      question: "两个人互相等，怎么办？",
      pseudocode: [
        "甲锁住 A",
        "乙锁住 B",
        "甲再要 B，等",
        "乙再要 A，等",
        "等待关系连成一个圈",
        "回滚最晚开始的那个",
        "它重试后也能完成",
      ],
    },
    (rec) => {
      const manager = new LockManager();
      manager.register("甲");
      manager.register("乙");
      const values: Record<string, number> = { A: 100, B: 100 };

      const items = (states: Record<string, State> = {}) =>
        Object.entries(values).map(([name, value]) => ({ name, value, state: states[name] ?? ("idle" as State) }));

      rec.add(
        screen({ items: items(), txns: [{ name: "甲", status: "active" }, { name: "乙", status: "active" }], manager }),
        "甲要把 A 的钱转到 B，乙要把 B 的钱转到 A。两边都先锁住自己要先改的那一行。",
        0,
      );

      manager.acquire("甲", "A", "exclusive");
      rec.add(
        screen({ items: items({ A: "writing" }), txns: [{ name: "甲", status: "active" }, { name: "乙", status: "active" }], manager }),
        "甲锁住 A。",
        0,
      );

      manager.acquire("乙", "B", "exclusive");
      rec.add(
        screen({ items: items({ A: "writing", B: "writing" }), txns: [{ name: "甲", status: "active" }, { name: "乙", status: "active" }], manager }),
        "乙锁住 B。",
        1,
      );

      manager.acquire("甲", "B", "exclusive");
      rec.add(
        screen({ items: items({ A: "writing", B: "writing" }), txns: [{ name: "甲", status: "waiting" }, { name: "乙", status: "active" }], manager }),
        "甲再要 B：B 在乙手上，甲只能等。",
        2,
      );

      manager.acquire("乙", "A", "exclusive");
      rec.add(
        screen({ items: items({ A: "writing", B: "writing" }), txns: [{ name: "甲", status: "waiting" }, { name: "乙", status: "waiting" }], manager }),
        "乙再要 A：A 在甲手上，乙也只能等。",
        3,
      );

      const deadlock = manager.detectDeadlock();
      rec.add(
        screen({ items: items({ A: "writing", B: "writing" }), txns: [{ name: "甲", status: "waiting" }, { name: "乙", status: "waiting" }], manager }),
        `甲等乙、乙等甲，等待关系连成一个圈，这就是死锁。圈里最晚开始的是${deadlock?.victim ?? "乙"}。`,
        4,
      );

      manager.releaseAll("乙");
      rec.add(
        screen({ items: items({ A: "writing", B: "writing" }), txns: [{ name: "甲", status: "active" }, { name: "乙", status: "rolledback" }], manager }),
        "回滚乙，它的锁全部释放，甲马上拿到了 B。",
        5,
      );

      values.A = 60;
      values.B = 140;
      manager.releaseAll("甲");
      rec.add(
        screen({ items: items({ A: "done", B: "done" }), txns: [{ name: "甲", status: "committed" }, { name: "乙", status: "rolledback" }], manager }),
        "甲把 A 改成 60、B 改成 140，提交。",
        5,
      );

      manager.acquire("乙", "B", "exclusive");
      manager.acquire("乙", "A", "exclusive");
      rec.add(
        screen({ items: items({ A: "writing", B: "writing" }), txns: [{ name: "甲", status: "committed" }, { name: "乙", status: "active" }], manager }),
        "乙重试：先拿 B，再拿 A，这次两个锁都能拿到。",
        6,
      );

      values.A = 200;
      values.B = 0;
      manager.releaseAll("乙");
      rec.add(
        screen({ items: items({ A: "done", B: "done" }), txns: [{ name: "甲", status: "committed" }, { name: "乙", status: "committed" }], manager }),
        "乙这次把 B 转给 A 也做完了。死锁不是错误，是排队排出来的一个圈。",
        6,
      );
    },
  );
}

export function mvccLesson(): Course {
  return makeCourse(
    {
      id: "txn.mvcc",
      module: "事务",
      title: "多版本快照（MVCC）",
      question: "读能不能不等写？",
      pseudocode: [
        "甲开始时记下快照",
        "乙改出新版本 150",
        "新版本还没提交",
        "甲读自己快照里的 100",
        "乙提交，150 生效",
        "甲仍读 100",
        "之后开始的丙读 150",
      ],
    },
    (rec) => {
      const store = new MvccStore();
      store.init("x", 100);
      const reads: Array<{ txn: string; value: number }> = [];
      const items = (state: State = "idle") => [
        { name: "x", value: store.currentValue("x"), state, versions: store.chain("x") },
      ];

      rec.add(
        screen({ items: items(), txns: [{ name: "甲", status: "active" }] }),
        "x 现在只有一个版本，值是 100。甲开始，拿到一个快照。",
        0,
      );

      const snapshotA = store.begin();

      rec.add(
        screen({ items: items("reading"), txns: [{ name: "甲", status: "active" }] }),
        "快照里记着：此刻能看见的是 100 这一版。",
        0,
      );

      store.write("乙", "x", 150);
      rec.add(
        screen({ items: items("writing"), txns: [{ name: "甲", status: "active" }, { name: "乙", status: "active" }] }),
        "乙把 x 改成 150，产生一个新版本。这个版本还没提交。",
        1,
      );

      const first = store.read("x", "甲", "rr", snapshotA);
      reads.push({ txn: "甲", value: first });
      rec.add(
        screen({ items: items("reading"), txns: [{ name: "甲", status: "active" }, { name: "乙", status: "active" }], reads: [...reads] }),
        "甲读 x：它只看自己快照里的版本，读到 100，完全不用等乙。",
        3,
      );

      store.commit("乙");
      rec.add(
        screen({ items: items("done"), txns: [{ name: "甲", status: "active" }, { name: "乙", status: "committed" }], reads: [...reads] }),
        "乙提交，150 这一版从此对别人可见。",
        4,
      );

      const second = store.read("x", "甲", "rr", snapshotA);
      reads.push({ txn: "甲", value: second });
      rec.add(
        screen({ items: items("reading"), txns: [{ name: "甲", status: "active" }, { name: "乙", status: "committed" }], reads: [...reads] }),
        "甲再读一次，还是 100：快照在事务开始时就定住了，后面提交的它看不到。",
        5,
      );

      const snapshotC = store.begin();
      const third = store.read("x", "丙", "rr", snapshotC);
      reads.push({ txn: "丙", value: third });
      rec.add(
        screen({ items: items("reading"), txns: [{ name: "甲", status: "committed" }, { name: "乙", status: "committed" }, { name: "丙", status: "active" }], reads: [...reads] }),
        "之后才开始的事务丙，快照里已经有 150，它读到 150。",
        6,
      );
    },
  );
}

export function isolationLesson(): Course {
  const levels: Array<{ key: Isolation; name: string; expect: [number, number, number] }> = [
    { key: "ru", name: "读未提交", expect: [100, 150, 150] },
    { key: "rc", name: "读已提交", expect: [100, 100, 150] },
    { key: "rr", name: "可重复读", expect: [100, 100, 100] },
  ];

  return makeCourse(
    {
      id: "txn.isolation",
      module: "事务",
      title: "隔离级别",
      question: "隔离级别到底差在哪？",
      pseudocode: [
        "甲第一次读 x",
        "乙把 x 改成 150",
        "乙还没提交",
        "甲第二次读 x",
        "乙提交",
        "甲第三次读 x",
        "换一个隔离级别再来一遍",
        "比三次读到的值",
      ],
    },
    (rec) => {
      rec.add(
        screen({ items: [{ name: "x", value: 100 }], txns: [{ name: "甲", status: "active" }], isolation: "同一个时间表，三个隔离级别" }),
        "同一个时间表跑三遍：甲读、乙改但不提交、甲再读、乙提交、甲第三次读。",
        0,
      );

      for (const level of levels) {
        const store = new MvccStore();
        store.init("x", 100);
        const reads: Array<{ txn: string; value: number }> = [];
        const items = (state: State = "idle") => [
          { name: "x", value: store.currentValue("x"), state, versions: store.chain("x") },
        ];

        const snapshot = store.begin();

        const r1 = store.read("x", "甲", level.key, snapshot);
        reads.push({ txn: "甲", value: r1 });
        rec.add(
          screen({ items: items("reading"), txns: [{ name: "甲", status: "active" }], isolation: level.name, reads: [...reads] }),
          `${level.name}：甲第一次读 x，读到 ${r1}。`,
          0,
        );

        store.write("乙", "x", 150);
        rec.add(
          screen({ items: items("writing"), txns: [{ name: "甲", status: "active" }, { name: "乙", status: "active" }], isolation: level.name, reads: [...reads] }),
          `${level.name}：乙把 x 改成 150，还没提交。`,
          1,
        );

        const r2 = store.read("x", "甲", level.key, snapshot);
        reads.push({ txn: "甲", value: r2 });
        rec.add(
          screen({ items: items("reading"), txns: [{ name: "甲", status: "active" }, { name: "乙", status: "active" }], isolation: level.name, reads: [...reads] }),
          r2 === 150
            ? `${level.name}：甲第二次读，读到 150——它看见了乙没提交的改动。`
            : `${level.name}：甲第二次读，还是 ${r2}，乙没提交的改动看不见。`,
          3,
        );

        store.commit("乙");
        const r3 = store.read("x", "甲", level.key, snapshot);
        reads.push({ txn: "甲", value: r3 });
        rec.add(
          screen({ items: items("done"), txns: [{ name: "甲", status: "active" }, { name: "乙", status: "committed" }], isolation: level.name, reads: [...reads] }),
          `乙提交。${level.name}：甲第三次读，读到 ${r3}。`,
          5,
        );
      }

      rec.add(
        screen({
          items: [{ name: "x", value: 150, state: "done" }],
          txns: [{ name: "甲", status: "committed" }],
          isolation: "三次读到的值",
          reads: [
            { txn: "读未提交", value: 100 },
            { txn: "读未提交", value: 150 },
            { txn: "读未提交", value: 150 },
            { txn: "读已提交", value: 100 },
            { txn: "读已提交", value: 100 },
            { txn: "读已提交", value: 150 },
            { txn: "可重复读", value: 100 },
            { txn: "可重复读", value: 100 },
            { txn: "可重复读", value: 100 },
          ],
        }),
        "三个级别分别读到 100/150/150、100/100/150、100/100/100。级别越高，看见的变动越少。",
        7,
      );
    },
  );
}