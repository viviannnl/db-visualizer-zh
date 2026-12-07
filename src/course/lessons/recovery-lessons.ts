/**
 * 模块四：恢复（3 课）
 *
 * 「崩溃」和「重做与撤销」是连着演的：后一课从前一课结束时那块磁盘开始。
 */

import { WalStore } from "../../engine/recovery/wal.js";
import { makeCourse } from "../build.js";
import type { Course } from "../frame.js";
import { walScreen } from "../views.js";

const ACCOUNTS = { A: 100, B: 100, C: 100, D: 100 };

/** 固定的脚本：一笔提交了，一笔没提交，中间穿插写盘 */
function runScript(store: WalStore): void {
  store.init(ACCOUNTS);

  store.begin("t1");
  store.write("t1", "A", 60);
  store.write("t1", "B", 140);
  store.flushLog();
  store.commit("t1");
  store.flushLog();
  store.flushPage("B");

  store.begin("t2");
  store.write("t2", "C", 70);
  store.flushLog();
  store.flushPage("C");
  store.write("t2", "D", 130);
}

export function walLesson(): Course {
  return makeCourse(
    {
      id: "recovery.wal",
      module: "恢复",
      title: "预写日志",
      question: "凭什么说数据不会丢？",
      pseudocode: [
        "转账：A 减 40",
        "先写日志再改内存",
        "日志写盘",
        "再改磁盘上的页",
        "B 加 40，同样先日志",
        "提交记录写盘才算提交",
      ],
    },
    (rec) => {
      const store = new WalStore();
      store.init({ A: 100, B: 100 });

      rec.add(
        walScreen({ store, txns: [], phase: "normal" }),
        "A 和 B 各 100，内存和磁盘一模一样。现在要从 A 转 40 给 B。",
        0,
      );

      store.begin("t1");
      rec.add(
        walScreen({ store, txns: [{ name: "t1", status: "active" }], phase: "normal" }),
        "事务开始，先往日志里记一条「开始了」。这条日志现在只在内存里。",
        1,
      );

      store.write("t1", "A", 60);
      rec.add(
        walScreen({
          store,
          txns: [{ name: "t1", status: "active" }],
          phase: "normal",
          pageStates: { A: "writing" },
          bufferStates: { 2: "writing" },
        }),
        "先写一条日志：A 从 100 改成 60。日志记下了，才去改内存里的 A。",
        1,
      );

      store.flushLog();
      rec.add(
        walScreen({
          store,
          txns: [{ name: "t1", status: "active" }],
          phase: "normal",
          pageStates: { A: "writing" },
          logStates: { 1: "done", 2: "done" },
        }),
        "日志刷到磁盘。这一步之后，即使现在断电，也知道 A 该改成多少。",
        2,
      );

      store.flushPage("A");
      rec.add(
        walScreen({
          store,
          txns: [{ name: "t1", status: "active" }],
          phase: "normal",
          pageStates: { A: "done" },
        }),
        "日志已经在盘上了，才把 A 这一页写盘。顺序不能反过来。",
        3,
      );

      store.write("t1", "B", 140);
      store.flushLog();
      rec.add(
        walScreen({
          store,
          txns: [{ name: "t1", status: "active" }],
          phase: "normal",
          pageStates: { B: "writing" },
          logStates: { 3: "done" },
        }),
        "B 这边一样：先记「B 从 100 改成 140」，再改内存，再把日志刷盘。",
        4,
      );

      store.commit("t1");
      rec.add(
        walScreen({
          store,
          txns: [{ name: "t1", status: "active" }],
          phase: "normal",
          pageStates: { B: "writing" },
          bufferStates: { 5: "writing" },
        }),
        "提交记录写进日志了，但还在内存里。这时候断电，这次提交等于没发生。",
        5,
      );

      store.flushLog();
      rec.add(
        walScreen({
          store,
          txns: [{ name: "t1", status: "committed" }],
          phase: "normal",
          pageStates: { B: "writing" },
          logStates: { 5: "done" },
        }),
        "提交记录落盘，这才算真的提交。B 还没写盘也不怕，日志能把它重做出来。",
        5,
      );
    },
  );
}

export function crashLesson(): Course {
  return makeCourse(
    {
      id: "recovery.crash",
      module: "恢复",
      title: "崩溃",
      question: "断电的那一刻，磁盘上是什么样？",
      pseudocode: [
        "断电前先看磁盘",
        "已提交的日志在盘上",
        "它改的页可能还没写盘",
        "没提交的事务也有页写盘了",
        "断电：内存全丢",
        "磁盘留下不一致",
      ],
    },
    (rec) => {
      const store = new WalStore();
      runScript(store);

      rec.add(
        walScreen({ store, txns: [{ name: "t1", status: "committed" }, { name: "t2", status: "active" }], phase: "normal" }),
        "脚本跑到这里：t1 提交了，t2 改了两处还没提交。先看断电前的磁盘。",
        0,
      );

      rec.add(
        walScreen({
          store,
          txns: [{ name: "t1", status: "committed" }, { name: "t2", status: "active" }],
          phase: "normal",
          logStates: { 1: "done", 2: "done", 3: "done", 4: "done" },
        }),
        "磁盘上的日志里有 t1 的全部修改，还有它的提交记录。",
        1,
      );

      rec.add(
        walScreen({
          store,
          txns: [{ name: "t1", status: "committed" }, { name: "t2", status: "active" }],
          phase: "normal",
          pageStates: { B: "done" },
        }),
        "t1 改的 B 已经写盘，磁盘上是 140。",
        2,
      );

      rec.add(
        walScreen({
          store,
          txns: [{ name: "t1", status: "committed" }, { name: "t2", status: "active" }],
          phase: "normal",
          pageStates: { A: "writing" },
        }),
        "可 t1 改的 A 还没写盘，磁盘上仍然是 100。同一个事务，一半在盘上一半不在。",
        2,
      );

      rec.add(
        walScreen({
          store,
          txns: [{ name: "t1", status: "committed" }, { name: "t2", status: "active" }],
          phase: "normal",
          pageStates: { C: "writing" },
        }),
        "更麻烦的是 C：t2 根本没提交，它改的 C 却已经写盘成 70 了。",
        3,
      );

      rec.add(
        walScreen({
          store,
          txns: [{ name: "t1", status: "committed" }, { name: "t2", status: "active" }],
          phase: "normal",
          pageStates: { D: "writing" },
        }),
        "t2 改的 D 还留在内存里，磁盘上是 100。",
        3,
      );

      store.crash();
      rec.add(
        walScreen({ store, alive: false, txns: [], phase: "crash" }),
        "断电。内存整个消失，A 的 60、D 的 130 都没了。磁盘上留下一个不一致的状态。",
        4,
      );

      rec.add(
        walScreen({ store, alive: false, txns: [], phase: "crash" }),
        "磁盘上是 A=100、B=140、C=70、D=100。日志还在，下一页就从这里救回来。",
        5,
      );
    },
  );
}

export function redoUndoLesson(): Course {
  return makeCourse(
    {
      id: "recovery.redo-undo",
      module: "恢复",
      title: "重做与撤销",
      question: "怎样从日志里恢复？",
      pseudocode: [
        "第一步：分析日志",
        "找出哪些事务提交了",
        "第二步：重做",
        "日志里的修改先全做一遍",
        "第三步：撤销",
        "没提交的按反序改回去",
        "结果和只执行已提交的一样",
      ],
    },
    (rec) => {
      const store = new WalStore();
      runScript(store);
      store.crash();

      const txns = () => [
        { name: "t1", status: "committed" as const },
        { name: "t2", status: "active" as const },
      ];

      rec.add(
        walScreen({ store, alive: false, txns: [], phase: "crash" }),
        "从崩溃后的磁盘开始：A=100、B=140、C=70、D=100，日志完整地躺在盘上。",
        0,
      );

      const plan = store.recover(0);
      rec.add(
        walScreen({
          store,
          alive: false,
          txns: txns(),
          phase: "analyze",
          logStates: { 5: "done" },
        }),
        "分析：日志里 t1 已经提交，t2 只有开始没有提交，是没做完的事务。",
        1,
      );

      let applied = 0;
      for (let i = 1; i <= plan.actions.length; i += 1) {
        store.recover(i);
        const action = plan.actions[i - 1];
        applied = i;
        rec.add(
          walScreen({
            store,
            alive: false,
            txns: txns(),
            phase: action.kind === "redo" ? "redo" : "undo",
            pageStates: { [action.item]: action.kind === "redo" ? "done" : "writing" },
            logStates: { [action.lsn]: "reading" },
          }),
          action.kind === "redo"
            ? `重做 ${action.item}：日志说它该是 ${action.value}，写回去。`
            : `撤销 ${action.item}：日志说它原来是 ${action.value}，改回去。`,
          action.kind === "redo" ? 3 : 5,
        );
      }

      store.reopen();
      rec.add(
        walScreen({
          store,
          alive: true,
          txns: [
            { name: "t1", status: "committed" as const },
            { name: "t2", status: "aborted" as const },
          ],
          phase: "done",
        }),
        `做完 ${applied} 步：A=60、B=140 是 t1 的，C=100、D=100 回到原样。只有提交过的 t1 留下了。`,
        6,
      );
    },
  );
}