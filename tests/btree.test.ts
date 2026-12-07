import { describe, expect, it } from "vitest";

import { BPlusTree } from "../src/engine/btree/btree.js";
import { checkInvariants } from "../src/engine/btree/invariants.js";

/** 1..50 升序 */
const ASC = Array.from({ length: 50 }, (_, i) => i + 1);
/** 50..1 降序 */
const DESC = [...ASC].reverse();
/** 写死的乱序（固定种子生成，非随机） */
const SHUFFLE = [
  47, 18, 41, 43, 29, 48, 15, 12, 32, 11, 42, 4, 26, 36, 46, 21, 28, 35, 14, 9, 45, 13, 40, 20, 16,
  30, 6, 24, 37, 50, 49, 33, 8, 23, 10, 44, 22, 17, 38, 27, 31, 7, 19, 25, 1, 5, 3, 34, 39, 2,
];

const ORDERS: Array<{ name: string; keys: number[] }> = [
  { name: "升序", keys: ASC },
  { name: "降序", keys: DESC },
  { name: "乱序", keys: SHUFFLE },
];

describe("插入过程中的结构不变量（第 1–6 条）", () => {
  for (const order of ORDERS) {
    it(`${order.name}：每插入一个键之后都成立`, () => {
      const tree = new BPlusTree();
      const inserted: number[] = [];

      for (const key of order.keys) {
        tree.insert(key);
        inserted.push(key);
        const violations = checkInvariants(tree);
        expect(violations, `插入 ${key} 之后违规: ${JSON.stringify(violations)}`).toEqual([]);
      }
    });
  }
});

describe("第 6 条：叶子链就是全部键", () => {
  for (const order of ORDERS) {
    it(`${order.name}：沿 next 走一遍得到全部键，不多不少，从小到大`, () => {
      const tree = new BPlusTree();
      for (const key of order.keys) tree.insert(key);

      const walked = tree.leavesInOrder().flatMap((leaf) => leaf.keys);
      expect(walked).toEqual([...order.keys].sort((a, b) => a - b));
    });
  }
});

describe("第 7 条：查得到、查不到", () => {
  for (const order of ORDERS) {
    it(`${order.name}：插入过的键都查得到`, () => {
      const tree = new BPlusTree();
      for (const key of order.keys) tree.insert(key);

      for (const key of order.keys) {
        expect(tree.search(key).found, `键 ${key} 应当查得到`).toBe(true);
      }
    });
  }

  it("没插入过的键查不到", () => {
    const tree = new BPlusTree();
    for (const key of ASC) tree.insert(key);

    for (const key of [-100, -1, 0, 51, 99, 1000]) {
      expect(tree.search(key).found, `键 ${key} 不应查得到`).toBe(false);
    }
  });

  it("空树查不到任何键", () => {
    const tree = new BPlusTree();
    expect(tree.search(1).found).toBe(false);
    expect(tree.search(0).found).toBe(false);
  });
});

describe("第 8 条：范围查询", () => {
  const ranges: Array<[number, number]> = [
    [1, 50],
    [10, 25],
    [13, 13],
    [5, 5],
    [0, 3],
    [48, 60],
    [51, 60],
    [0, 0],
    [-10, -1],
  ];

  for (const order of ORDERS) {
    it(`${order.name}：结果等于排序后取落在范围内的那些`, () => {
      const tree = new BPlusTree();
      for (const key of order.keys) tree.insert(key);
      const sorted = [...order.keys].sort((a, b) => a - b);

      for (const [lo, hi] of ranges) {
        const expected = sorted.filter((k) => k >= lo && k <= hi);
        expect(tree.rangeScan(lo, hi).keys, `范围 [${lo}, ${hi}]`).toEqual(expected);
      }
    });
  }

  it("下界大于上界时返回空", () => {
    const tree = new BPlusTree();
    for (const key of ASC) tree.insert(key);
    expect(tree.rangeScan(20, 10).keys).toEqual([]);
  });
});

describe("轨迹（每一步都要记下来）", () => {
  it("空树插入只记一步", () => {
    const tree = new BPlusTree();
    const trace = tree.insert(7);
    expect(trace).toEqual([{ kind: "insert", nodeId: "n1", key: 7, index: 0 }]);
  });

  it("查找会记下经过的每个节点和每次比较", () => {
    const tree = new BPlusTree();
    for (const key of ASC) tree.insert(key);

    const { trace } = tree.search(33);
    expect(trace.filter((e) => e.kind === "compare").length).toBeGreaterThan(0);
    expect(trace.filter((e) => e.kind === "visit").length).toBeGreaterThan(0);
    expect(trace[trace.length - 1]).toMatchObject({ kind: "probeLeaf", hit: true });
  });

  it("分裂会记下溢出与分成两半，叶子分裂还会记下键上升", () => {
    const tree = new BPlusTree();
    for (const key of [1, 2, 3]) tree.insert(key);
    const trace = tree.insert(4);

    expect(trace.some((e) => e.kind === "overflow")).toBe(true);
    expect(trace.some((e) => e.kind === "split" && e.nodeKind === "leaf")).toBe(true);
    expect(trace.some((e) => e.kind === "pushUp" || e.kind === "newRoot")).toBe(true);
  });
});

describe("检查器本身有效（故意破坏结构，必须被发现）", () => {
  function buildTree(): BPlusTree {
    const tree = new BPlusTree();
    for (const key of ASC.slice(0, 20)) tree.insert(key);
    return tree;
  }

  function rulesOf(tree: BPlusTree): number[] {
    return checkInvariants(tree).map((v) => v.rule);
  }

  it("叶子里的键顺序被打乱，第 1 条报错", () => {
    const tree = buildTree();
    const leaf = tree.leavesInOrder()[0];
    [leaf.keys[0], leaf.keys[1]] = [leaf.keys[1], leaf.keys[0]];
    expect(rulesOf(tree)).toContain(1);
  });

  it("节点里塞进第 4 个键，第 2 条报错", () => {
    const tree = buildTree();
    const leaf = tree.leavesInOrder()[0];
    leaf.keys.push(998, 999);
    expect(leaf.keys.length).toBeGreaterThan(3);
    expect(rulesOf(tree)).toContain(2);
  });

  it("内部节点少一个孩子，第 3 条报错", () => {
    const tree = buildTree();
    const internal = tree.allNodes().find((n) => !n.leaf && n.id !== tree.root);
    if (internal === undefined) throw new Error("没有内部节点可用");
    internal.children.pop();
    expect(rulesOf(tree)).toContain(3);
  });

  it("把一个叶子从链上摘掉，第 6 条报错", () => {
    const tree = buildTree();
    const leaves = tree.leavesInOrder();
    const first = leaves[0];
    const second = leaves[1];
    first.next = second.next;
    expect(rulesOf(tree)).toContain(6);
  });

  it("分隔键偏小，第 5 条报错", () => {
    const tree = buildTree();
    const internal = tree.allNodes().find((n) => !n.leaf);
    if (internal === undefined) throw new Error("没有内部节点可用");
    internal.keys[0] = -5;
    expect(rulesOf(tree)).toContain(5);
  });
});

describe("重复键", () => {
  it("插入同一个键会报错，而不是悄悄忽略", () => {
    const tree = new BPlusTree();
    tree.insert(5);
    expect(() => tree.insert(5)).toThrow(/键重复/);
  });
});

describe("同样输入同样输出", () => {
  it("两棵树按同样顺序插入，结构完全一致", () => {
    const a = new BPlusTree();
    const b = new BPlusTree();
    for (const key of SHUFFLE) {
      a.insert(key);
      b.insert(key);
    }
    expect(a.allNodes()).toEqual(b.allNodes());
  });
});