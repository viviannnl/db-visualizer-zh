import { describe, expect, it } from "vitest";

import { WalStore } from "../src/engine/recovery/wal.js";

const ACCOUNTS = { A: 100, B: 100, C: 100, D: 100 };
const ITEMS = Object.keys(ACCOUNTS);

type Step = (store: WalStore) => void;

/** 固定脚本：一笔提交了，一笔没提交，中间穿插写盘 */
const STEPS: Step[] = [
  (s) => s.begin("t1"),
  (s) => s.write("t1", "A", 60),
  (s) => s.write("t1", "B", 140),
  (s) => s.flushLog(),
  (s) => s.commit("t1"),
  (s) => s.flushLog(),
  (s) => s.flushPage("B"),
  (s) => s.begin("t2"),
  (s) => s.write("t2", "C", 70),
  (s) => s.flushLog(),
  (s) => s.flushPage("C"),
  (s) => s.write("t2", "D", 130),
  (s) => s.flushLog(),
];

function fresh(): WalStore {
  const store = new WalStore();
  store.init(ACCOUNTS);
  return store;
}

function run(store: WalStore, count: number): void {
  for (let i = 0; i < count; i += 1) STEPS[i](store);
}

/** 只把提交记录已写盘的事务完整执行一遍 */
function expectedState(store: WalStore): Record<string, number> {
  const state: Record<string, number> = { ...ACCOUNTS };
  const committed = new Set(
    store.diskLogView().filter((r) => r.kind === "commit").map((r) => r.txn),
  );
  for (const record of store.diskLogView()) {
    if (record.kind === "update" && record.item !== null && record.newValue !== null && committed.has(record.txn)) {
      state[record.item] = record.newValue;
    }
  }
  return state;
}

function diskState(store: WalStore): Record<string, number> {
  return Object.fromEntries(ITEMS.map((item) => [item, store.diskValue(item)]));
}

describe("第 1 条：改数据之前日志先写盘", () => {
  it("脚本每一步之后，磁盘上的修改都有更早的日志", () => {
    const store = fresh();
    for (let i = 0; i < STEPS.length; i += 1) {
      STEPS[i](store);
      expect(store.violations(), `第 ${i + 1} 步之后`).toEqual([]);
    }
  });
});

describe("第 2 条：任何一步崩溃再恢复，都等于只执行已提交的事务", () => {
  for (let k = 0; k <= STEPS.length; k += 1) {
    it(`跑到第 ${k} 步就崩溃`, () => {
      const store = fresh();
      run(store, k);
      store.crash();

      const expected = expectedState(store);
      store.recover();

      expect(diskState(store)).toEqual(expected);
    });
  }
});

describe("第 3 条：转账前后总额不变", () => {
  it("脚本跑完内存里总额 400，恢复之后磁盘上也是 400", () => {
    const store = fresh();
    run(store, STEPS.length);

    const memTotal = ITEMS.reduce((sum, item) => sum + (store.memValue(item) ?? 0), 0);
    expect(memTotal).toBe(400);

    store.crash();
    store.recover();
    expect(store.totalOnDisk(ITEMS)).toBe(400);
  });
});

describe("第 4 条：恢复做两遍和做一遍一样", () => {
  it("连做两次结果不变", () => {
    const store = fresh();
    run(store, STEPS.length);
    store.crash();

    store.recover();
    const once = diskState(store);
    store.recover();
    expect(diskState(store)).toEqual(once);
  });
});

describe("第 5 条：恢复做到一半再崩溃", () => {
  it("重新恢复，结果和一次做完相同", () => {
    const reference = fresh();
    run(reference, STEPS.length);
    reference.crash();
    const plan = reference.recover();
    const target = diskState(reference);

    const store = fresh();
    run(store, STEPS.length);
    store.crash();
    store.recover(Math.floor(plan.actions.length / 2));
    store.crash();
    store.recover();

    expect(diskState(store)).toEqual(target);
  });
});