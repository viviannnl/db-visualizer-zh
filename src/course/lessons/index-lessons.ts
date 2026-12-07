/**
 * 模块一：索引（3 课）
 *
 * 课是写死的脚本，调引擎、录帧。同一课不管生成多少次，帧都完全一样。
 */

import { BPlusTree } from "../../engine/btree/btree.js";
import type { SearchStep, SearchableTree, TraceEvent, TreeView } from "../../engine/btree/btree.js";
import { makeCourse, type Recorder } from "../build.js";
import type { Course, State } from "../frame.js";
import { btreeScreen } from "../views.js";

type SplitEvent = Extract<TraceEvent, { kind: "split" }>;

function isSplit(event: TraceEvent): event is SplitEvent {
  return event.kind === "split";
}

function parentOf(tree: TreeView, id: string): string | null {
  for (const node of tree.allNodes()) {
    if (!node.leaf && node.children.includes(id)) return node.id;
  }
  return null;
}

/** 从根到某个叶子的节点序列 */
function pathTo(tree: TreeView, leafId: string): string[] {
  const path: string[] = [];
  const walk = (id: string): boolean => {
    path.push(id);
    const node = tree.node(id);
    if (node.leaf) return node.id === leafId;
    for (const child of node.children) {
      if (walk(child)) return true;
    }
    path.pop();
    return false;
  };
  if (tree.root !== null) walk(tree.root);
  return path;
}

/** 每个节点在第几层，根是 0 */
function depthMap(tree: TreeView): Map<string, number> {
  const depth = new Map<string, number>();
  if (tree.root === null) return depth;
  const queue: Array<[string, number]> = [[tree.root, 0]];
  while (queue.length > 0) {
    const [id, d] = queue.shift() as [string, number];
    depth.set(id, d);
    for (const child of tree.node(id).children) queue.push([child, d + 1]);
  }
  return depth;
}

/** 一帧一步地演一次查找 */
function recordSearch(rec: Recorder, tree: SearchableTree, key: number): void {
  const steps: SearchStep[] = tree.searchPlan(key);
  const depth = depthMap(tree);
  let current: string | null = null;

  for (const step of steps) {
    const node = tree.node(step.nodeId);
    const index = step.kind === "compare" ? node.keys.indexOf(step.against) : -1;

    if (step.nodeId !== current) {
      current = step.nodeId;
      const level = depth.get(step.nodeId) ?? 0;
      const where =
        level === 0
          ? `从根开始：它有 ${node.keys.length} 个键，从左往右比。`
          : node.leaf
            ? `到了叶子，里面有 ${node.keys.length} 个键，从第一个开始比。`
            : `再往下走一层，这个节点有 ${node.keys.length} 个键。`;
      rec.add(btreeScreen(tree, { cursor: step.nodeId }), where, node.leaf ? 3 : 0);
    }

    if (step.kind === "compare") {
      const compare = {
        nodeId: step.nodeId,
        probe: key,
        against: step.against,
        result: step.result,
      };
      const text = node.leaf
        ? step.result === "lt"
          ? `${key} 比 ${step.against} 小：叶子已经排好序，不用再往后看。`
          : step.result === "eq"
            ? `${key} 和 ${step.against} 相等。`
            : `${key} 比 ${step.against} 大，看下一个键。`
        : `${key} 和 ${step.against} 比：${step.result === "lt" ? "小，走左边" : "不小于，走右边"}。`;
      rec.add(
        btreeScreen(tree, {
          cursor: step.nodeId,
          compare,
          keyStates: [{ nodeId: step.nodeId, index, state: "reading" }],
        }),
        text,
        node.leaf ? 3 : 1,
      );
      continue;
    }

    if (step.hit) {
      rec.add(
        btreeScreen(tree, { cursor: step.nodeId, picked: [key] }),
        `${key} 就在这一格，找到了。`,
        4,
      );
    } else {
      rec.add(
        btreeScreen(tree, { cursor: step.nodeId, missAt: step.nodeId }),
        `这一格是空的或者不是 ${key}，树里没有这个键。`,
        4,
      );
    }

  }
}

export function searchLesson(): Course {
  return makeCourse(
    {
      id: "index.search",
      module: "索引",
      title: "B+ 树查找",
      question: "怎样不看每一行就找到一行？",
      pseudocode: [
        "从根节点开始",
        "在当前节点里比较键",
        "比它小就走左边，否则往右",
        "到叶子就逐个比较",
        "相等就是找到",
      ],
    },
    (rec) => {
      const tree = new BPlusTree();
      for (let key = 1; key <= 12; key += 1) tree.insert(key);

      rec.add(
        btreeScreen(tree),
        "12 个键按顺序摆好：根把键分成几段，每段挂在下面的节点上。",
        0,
      );

      recordSearch(rec, tree, 8);
      recordSearch(rec, tree, 13);

      rec.add(
        btreeScreen(tree),
        "两次查找都只走了三四个节点，没有一行一行地看全部 12 个键。",
        4,
      );
    },
  );
}

export function insertLesson(): Course {
  return makeCourse(
    {
      id: "index.insert",
      module: "索引",
      title: "插入与分裂",
      question: "节点放满了怎么办？",
      pseudocode: [
        "从根节点往下找位置",
        "把键放进叶子",
        "叶子放满 4 个键",
        "分成左 2 右 2",
        "右边第一个键抄给父节点",
        "父节点也满了就往上分",
        "根也满了就长出新一层",
      ],
    },
    (rec) => {
      const tree = new BPlusTree();
      const tally = { leaf: 0, internal: 0 };
      for (let key = 1; key <= 10; key += 1) {
        insertOne(rec, tree, key, tally);
      }
      const total = tally.leaf + tally.internal;
      rec.add(
        btreeScreen(tree),
        `现在树有三层：根、中间一层、叶子。10 次插入一共分裂了 ${total} 次：${tally.leaf} 次在叶子，${tally.internal} 次在内部节点。`,
        6,
      );
    },
  );
}

function insertOne(
  rec: Recorder,
  tree: BPlusTree,
  key: number,
  tally: { leaf: number; internal: number },
): void {
  if (tree.root === null) {
    tree.insert(key);
    rec.add(btreeScreen(tree), `树是空的，${key} 直接当根，也是叶子。`, 1);
    return;
  }

  const before = tree.snapshot();
  const steps = tree.searchPlan(key);
  const leafId = steps[steps.length - 1].nodeId;
  const path = pathTo(before, leafId);
  const nodeStates: Record<string, State> = {};
  for (const id of path) nodeStates[id] = "reading";

  rec.add(
    btreeScreen(before, { cursor: leafId, nodeStates }),
    `放 ${key}：从根比下来，落到这个叶子。`,
    0,
  );

  const leaf = before.node(leafId);
  if (leaf.keys.length < 3) {
    tree.insert(key);
    const index = tree.node(leafId).keys.indexOf(key);
    rec.add(
      btreeScreen(tree, {
        cursor: leafId,
        keyStates: [{ nodeId: leafId, index, state: "writing" }],
      }),
      `叶子里还有位置，${key} 按顺序插进去。`,
      1,
    );
    return;
  }

  const trace = tree.insert(key);
  const captures = tree.lastCaptures;
  const splits = trace.filter(isSplit);
  let captureIndex = 0;

  for (const split of splits) {
    if (split.nodeKind === "leaf") tally.leaf += 1;
    else tally.internal += 1;

    const overflow = captures[captureIndex] ?? tree.snapshot();
    captureIndex += 1;

    rec.add(
      btreeScreen(overflow, { cursor: split.nodeId, nodeStates: { [split.nodeId]: "writing" } }),
      split.nodeKind === "leaf"
        ? `这个叶子里已经有 3 个键，${key} 进来就是第 4 个，放不下。`
        : "父节点也被撑到 4 个键，同样放不下。",
      split.nodeKind === "leaf" ? 2 : 5,
    );

    const after = captures[captureIndex] ?? tree.snapshot();
    rec.add(
      btreeScreen(after, {
        nodeStates: { [split.nodeId]: "writing", [split.rightId]: "writing" },
      }),
      split.nodeKind === "leaf"
        ? "4 个键分成左 2 右 2：两半都留在叶子上。"
        : "4 个键里中间那个要升上去：左边留 2 个，右边留 1 个。",
      split.nodeKind === "leaf" ? 3 : 5,
    );

    const parentId = parentOf(after, split.nodeId) ?? tree.root;
    const parent = parentId === null ? null : after.node(parentId);
    rec.add(
      btreeScreen(after, {
        nodeStates: parentId === null ? {} : { [parentId]: "writing" },
        keyStates:
          parent === null
            ? []
            : [{ nodeId: parent.id, index: parent.keys.indexOf(split.upKey), state: "writing" }],
      }),
      split.nodeKind === "leaf"
        ? `${split.upKey} 抄到父节点，叶子里仍然留着它。`
        : `${split.upKey} 移进新的根，原来的节点里不再有它。`,
      split.nodeKind === "leaf" ? 4 : 6,
    );
  }
}

export function rangeLesson(): Course {
  return makeCourse(
    {
      id: "index.range",
      module: "索引",
      title: "范围扫描",
      question: "怎样取出一段范围？",
      pseudocode: [
        "先找到范围起点",
        "从根走到起点所在的叶子",
        "把这一段里的键收起来",
        "沿右指针去下一个叶子",
        "超过终点就停",
      ],
    },
    (rec) => {
      const tree = new BPlusTree();
      for (let key = 1; key <= 18; key += 1) tree.insert(key);
      const lo = 7;
      const hi = 14;
      const picked: number[] = [];

      rec.add(
        btreeScreen(tree),
        `18 个键排在叶子上，叶子之间用右指针串起来。现在要取 ${lo} 到 ${hi}。`,
        0,
      );

      const steps = tree.searchPlan(lo);
      let current: string | null = null;
      let arrival = 0;
      for (const step of steps) {
        if (step.kind !== "compare" || step.nodeId === current) continue;
        current = step.nodeId;
        const text =
          arrival === 0
            ? `先找起点 ${lo}：在根上判断它落在哪一段。`
            : tree.node(step.nodeId).leaf
              ? `到了叶子，${lo} 应该就在这一页里。`
              : "再往下一层，继续缩小范围。";
        rec.add(btreeScreen(tree, { cursor: step.nodeId }), text, 1);
        arrival += 1;
      }

      const leaves = tree.leavesInOrder();
      for (const leaf of leaves) {
        const relevant = leaf.keys.some((k) => k >= lo && k <= hi);
        if (!relevant) continue;

        const take = leaf.keys.filter((k) => k >= lo && k <= hi);
        picked.push(...take);
        rec.add(
          btreeScreen(tree, { cursor: leaf.id, picked: [...picked] }),
          `这一页里有 ${take.join("、")}，都在范围里，收进结果。`,
          2,
        );

        if (leaf.keys.some((k) => k > hi)) {
          rec.add(
            btreeScreen(tree, { cursor: leaf.id, picked: [...picked], missAt: leaf.id }),
            `再往后就是 ${hi} 之后的键了，超过终点，停。`,
            4,
          );
          break;
        }

        if (leaf.next !== null) {
          rec.add(
            btreeScreen(tree, { cursor: leaf.next, picked: [...picked] }),
            "这一页取完了，顺着右指针去下一片叶子。",
            3,
          );
        }
      }

      rec.add(
        btreeScreen(tree, { picked: [...picked] }),
        `结果就是 ${picked.join("、")}：只走过这几片叶子，没有碰前面的键。`,
        2,
      );
    },
  );
}