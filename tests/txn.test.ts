import { describe, expect, it } from "vitest";

import { LockManager } from "../src/engine/txn/lock.js";
import { MvccStore, type Isolation } from "../src/engine/txn/mvcc.js";

describe("第 1 条：一个数据项上的锁形态", () => {
  it("排他锁独占，共享锁可以多个", () => {
    const manager = new LockManager();
    expect(manager.acquire("甲", "x", "exclusive")).toBe("granted");
    expect(manager.acquire("乙", "x", "exclusive")).toBe("blocked");
    expect(manager.violations()).toEqual([]);

    expect(manager.acquire("丙", "y", "shared")).toBe("granted");
    expect(manager.acquire("丁", "y", "shared")).toBe("granted");
    expect(manager.acquire("戊", "y", "exclusive")).toBe("blocked");
    expect(manager.violations()).toEqual([]);

    const snapshot = manager.snapshot();
    const y = snapshot.held.find((h) => h.item === "y");
    expect(y?.mode).toBe("shared");
    expect(y?.owners).toEqual(["丙", "丁"]);
  });
});

describe("第 2 条：提交或回滚之前不释放锁", () => {
  it("事务一直拿着锁，别人进不来", () => {
    const manager = new LockManager();
    manager.acquire("甲", "x", "exclusive");
    manager.acquire("乙", "x", "exclusive");

    expect(manager.holds("甲")).toEqual([{ item: "x", mode: "exclusive" }]);
    expect(manager.isWaiting("乙")).toBe(true);

    manager.releaseAll("甲");
    expect(manager.holds("甲")).toEqual([]);
    expect(manager.holds("乙")).toEqual([{ item: "x", mode: "exclusive" }]);
  });
});

describe("第 3 条：先来先得", () => {
  it("锁释放后，排在最前面的等待者得到锁", () => {
    const manager = new LockManager();
    manager.acquire("甲", "x", "exclusive");
    expect(manager.acquire("乙", "x", "exclusive")).toBe("blocked");
    expect(manager.acquire("丙", "x", "exclusive")).toBe("blocked");

    const granted = manager.releaseAll("甲");
    expect(granted).toEqual(["乙"]);
    expect(manager.holds("乙")).toEqual([{ item: "x", mode: "exclusive" }]);
    expect(manager.isWaiting("丙")).toBe(true);
  });
});

describe("第 4 条：丢失更新", () => {
  it("不加锁交错执行，结果 150", () => {
    let x = 100;
    const 甲读 = x;
    const 乙读 = x;
    x = 甲读 + 50;
    x = 乙读 + 50;
    expect(x).toBe(150);
  });

  it("加锁后结果 200", () => {
    const manager = new LockManager();
    let x = 100;

    manager.acquire("甲", "x", "exclusive");
    const 甲读 = x;
    x = 甲读 + 50;
    manager.releaseAll("甲");

    expect(manager.acquire("乙", "x", "exclusive")).toBe("granted");
    const 乙读 = x;
    x = 乙读 + 50;
    manager.releaseAll("乙");

    expect(x).toBe(200);
  });
});

describe("第 5 条：死锁", () => {
  it("发现等待成环，回滚最晚开始的那个，另一个完成，被回滚的重试也能完成", () => {
    const manager = new LockManager();
    manager.register("甲");
    manager.register("乙");

    expect(manager.acquire("甲", "A", "exclusive")).toBe("granted");
    expect(manager.acquire("乙", "B", "exclusive")).toBe("granted");
    expect(manager.acquire("甲", "B", "exclusive")).toBe("blocked");
    expect(manager.acquire("乙", "A", "exclusive")).toBe("blocked");

    const deadlock = manager.detectDeadlock();
    expect(deadlock).not.toBeNull();
    expect(deadlock?.victim).toBe("乙");

    manager.releaseAll("乙");
    expect(manager.acquire("甲", "B", "exclusive")).toBe("granted");
    expect(manager.holds("甲").map((h) => h.item).sort()).toEqual(["A", "B"]);
    manager.releaseAll("甲");

    expect(manager.acquire("乙", "B", "exclusive")).toBe("granted");
    expect(manager.acquire("乙", "A", "exclusive")).toBe("granted");
    manager.releaseAll("乙");
    expect(manager.violations()).toEqual([]);
  });
});

describe("第 6 条：快照读", () => {
  it("只看开始之前已提交的版本，以及自己写的版本；读不等写", () => {
    const store = new MvccStore();
    store.init("x", 100);

    const snapshot = store.begin();
    store.write("乙", "x", 150);

    expect(store.read("x", "甲", "rr", snapshot)).toBe(100);

    store.commit("乙");
    expect(store.read("x", "甲", "rr", snapshot)).toBe(100);
    expect(store.read("x", "丙", "rr", store.begin())).toBe(150);

    store.write("甲", "x", 120);
    expect(store.read("x", "甲", "rr", snapshot)).toBe(120);
    expect(store.read("x", "丙", "rr", store.begin())).toBe(150);
  });
});

describe("第 7 条：隔离级别", () => {
  const levels: Array<{ key: Isolation; reads: [number, number, number] }> = [
    { key: "ru", reads: [100, 150, 150] },
    { key: "rc", reads: [100, 100, 150] },
    { key: "rr", reads: [100, 100, 100] },
  ];

  for (const level of levels) {
    it(`${level.key}：同一个时间表读到 ${level.reads.join("、")}`, () => {
      const store = new MvccStore();
      store.init("x", 100);
      const snapshot = store.begin();

      const first = store.read("x", "甲", level.key, snapshot);
      store.write("乙", "x", 150);
      const second = store.read("x", "甲", level.key, snapshot);
      store.commit("乙");
      const third = store.read("x", "甲", level.key, snapshot);

      expect([first, second, third]).toEqual(level.reads);
    });
  }
});