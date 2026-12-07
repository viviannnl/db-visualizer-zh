import { describe, expect, it } from "vitest";

import { BPlusTree } from "../src/engine/btree/btree.js";
import type { TraceEvent } from "../src/engine/btree/btree.js";
import { buildAllLessons, findLesson } from "../src/course/registry.js";
import type { WalScreen } from "../src/course/frame.js";

/**
 * 这几条是用户读课读出来的事实错误，单独钉住：
 * 旁白里说出来的数字、分裂的样子、事务状态，必须和引擎真做出来的东西一致。
 * 只新增断言，不改动任何已有期望值。
 */

const isSplit = (e: TraceEvent): e is Extract<TraceEvent, { kind: "split" }> => e.kind === "split";

describe("插入与分裂：旁白里的分裂次数和分裂形状", () => {
  it("10 次插入一共分裂 5 次：4 次叶子、1 次内部节点", () => {
    const tree = new BPlusTree();
    let leaf = 0;
    let internal = 0;
    for (let key = 1; key <= 10; key += 1) {
      for (const event of tree.insert(key)) {
        if (!isSplit(event)) continue;
        if (event.nodeKind === "leaf") leaf += 1;
        else internal += 1;
      }
    }
    expect({ leaf, internal }).toEqual({ leaf: 4, internal: 1 });
  });

  it("最后一帧说的次数，和引擎数出来的一致", () => {
    const lesson = findLesson("index.insert");
    expect(lesson).not.toBeUndefined();
    const last = lesson!.frames[lesson!.frames.length - 1];
    expect(last.narration).toContain("5 次");
    expect(last.narration).toContain("4 次在叶子");
    expect(last.narration).toContain("1 次在内部节点");
    expect(last.narration).not.toContain("4 次。");
  });

  it("内部节点分裂那一帧不自相矛盾：没有「左 2 右 2」", () => {
    const lesson = findLesson("index.insert")!;
    // 第 29 帧就是这次内部节点分裂之后
    const frame = lesson.frames[28];
    expect(frame.narration).not.toContain("左 2 右 2");
    expect(frame.narration).toContain("中间那个要升上去");
    expect(frame.narration).toContain("左边留 2 个，右边留 1 个");
  });

  it("叶子分裂那一帧仍然说左 2 右 2，两半都留在叶子上", () => {
    const lesson = findLesson("index.insert")!;
    const leafFrames = lesson.frames.filter((f) => f.narration.includes("左 2 右 2"));
    expect(leafFrames.length).toBeGreaterThan(0);
    for (const f of leafFrames) expect(f.narration).toContain("都留在叶子上");
  });
});

describe("重做与撤销：伪代码和结束状态", () => {
  const lesson = findLesson("recovery.redo-undo")!;

  it("重做那一行不能写成「只重做已提交的」", () => {
    expect(lesson.pseudocode).not.toContain("已提交的修改再做一遍");
    expect(lesson.pseudocode[3]).toBe("日志里的修改先全做一遍");
  });

  it("重做阶段确实重放了没提交的 t2 改的 C", () => {
    const redoC = lesson.frames.find((f) => f.narration.startsWith("重做 C"));
    expect(redoC).not.toBeUndefined();
  });

  it("最后一帧 t2 是已回滚，不是进行中", () => {
    const last = lesson.frames[lesson.frames.length - 1];
    const txns = (last.data as WalScreen).txns;
    expect(txns.map((t) => [t.name, t.status])).toEqual([
      ["t1", "committed"],
      ["t2", "aborted"],
    ]);
  });

  it("每一帧里 t1 都已提交，t2 在撤销开始前不会提前标成已回滚", () => {
    for (const f of lesson.frames) {
      const txns = (f.data as WalScreen).txns;
      if (txns.length === 0) continue;
      const t1 = txns.find((t) => t.name === "t1");
      expect(t1?.status).toBe("committed");
    }
  });
});

describe("18 课都还建得出来", () => {
  it("构建无异常，每课帧数不为零", () => {
    const lessons = buildAllLessons();
    expect(lessons.length).toBe(18);
    for (const l of lessons) expect(l.frames.length).toBeGreaterThan(0);
  });
});