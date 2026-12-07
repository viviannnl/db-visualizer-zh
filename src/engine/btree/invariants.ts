/**
 * B+ 树结构不变量检查器。
 *
 * 对应「阶段 A 逻辑说明」第 1 节的 1–6 条（第 7、8 条是行为断言，在测试里直接验）。
 * 返回空数组表示全部成立；否则每条违规带规则编号，方便测试报错时定位。
 */

import { MAX_KEYS, type BPlusNode, type BPlusTree } from "./btree.js";

export interface Violation {
  rule: 1 | 2 | 3 | 4 | 5 | 6;
  detail: string;
}

export function checkInvariants(tree: BPlusTree): Violation[] {
  const violations: Violation[] = [];
  const root = tree.root;

  for (const node of tree.allNodes()) {
    checkSortedKeys(node, violations);
    checkKeyCount(node, node.id === root, violations);
    checkChildCount(node, violations);
    checkLeafPointers(node, violations);
  }

  if (root === null) return violations;

  const leafDepths = new Set<number>();
  collectLeafDepths(tree, root, 0, leafDepths, violations);

  const depths = new Set<number>();
  for (const d of leafDepths) depths.add(d);
  if (depths.size > 1) {
    violations.push({ rule: 4, detail: `叶子出现在不同层: ${[...depths].sort((a, b) => a - b).join(", ")}` });
  }

  checkSeparators(tree, root, violations);
  checkLeafChain(tree, violations);

  return violations;
}

function checkSortedKeys(node: BPlusNode, violations: Violation[]): void {
  for (let i = 1; i < node.keys.length; i += 1) {
    if (!(node.keys[i - 1] < node.keys[i])) {
      violations.push({
        rule: 1,
        detail: `节点 ${node.id} 的键未严格递增: [${node.keys.join(", ")}]`,
      });
      return;
    }
  }
}

function checkKeyCount(node: BPlusNode, isRoot: boolean, violations: Violation[]): void {
  if (node.keys.length > MAX_KEYS) {
    violations.push({ rule: 2, detail: `节点 ${node.id} 有 ${node.keys.length} 个键，超过 ${MAX_KEYS}` });
  }
  if (!isRoot && node.keys.length === 0) {
    violations.push({ rule: 2, detail: `非根节点 ${node.id} 是空节点` });
  }
}

function checkChildCount(node: BPlusNode, violations: Violation[]): void {
  if (node.leaf) {
    if (node.children.length !== 0) {
      violations.push({ rule: 3, detail: `叶子 ${node.id} 不应有孩子` });
    }
    return;
  }
  if (node.children.length !== node.keys.length + 1) {
    violations.push({
      rule: 3,
      detail: `内部节点 ${node.id} 有 ${node.keys.length} 个键却有 ${node.children.length} 个孩子`,
    });
  }
}

function checkLeafPointers(node: BPlusNode, violations: Violation[]): void {
  if (!node.leaf && node.next !== null) {
    violations.push({ rule: 6, detail: `内部节点 ${node.id} 带有 next 指针` });
  }
}

function collectLeafDepths(
  tree: BPlusTree,
  nodeId: string,
  depth: number,
  leafDepths: Set<number>,
  violations: Violation[],
): void {
  const node = tree.node(nodeId);
  if (node.leaf) {
    leafDepths.add(depth);
    return;
  }
  for (const childId of node.children) {
    collectLeafDepths(tree, childId, depth + 1, leafDepths, violations);
  }
}

function checkSeparators(tree: BPlusTree, nodeId: string, violations: Violation[]): void {
  const node = tree.node(nodeId);
  if (node.leaf) return;

  for (let i = 0; i < node.keys.length; i += 1) {
    const leftId = node.children[i];
    const rightId = node.children[i + 1];
    // 孩子数量不对时第 3 条已经报过，这里跳过，避免检查器自己崩掉
    if (leftId === undefined || rightId === undefined) continue;
    const left = subtreeBounds(tree, leftId);
    const right = subtreeBounds(tree, rightId);
    if (left.max !== null && !(left.max < node.keys[i])) {
      violations.push({
        rule: 5,
        detail: `节点 ${node.id} 的键 ${node.keys[i]} 左侧孩子里有 ${left.max}，不小于它`,
      });
    }
    if (right.min !== null && !(right.min >= node.keys[i])) {
      violations.push({
        rule: 5,
        detail: `节点 ${node.id} 的键 ${node.keys[i]} 右侧孩子里有 ${right.min}，小于它`,
      });
    }
  }

  for (const childId of node.children) {
    checkSeparators(tree, childId, violations);
  }
}

function subtreeBounds(tree: BPlusTree, nodeId: string): { min: number | null; max: number | null } {
  const node = tree.node(nodeId);
  if (node.leaf) {
    if (node.keys.length === 0) return { min: null, max: null };
    return { min: node.keys[0], max: node.keys[node.keys.length - 1] };
  }
  let min: number | null = null;
  let max: number | null = null;
  for (const childId of node.children) {
    const bounds = subtreeBounds(tree, childId);
    if (bounds.min !== null && (min === null || bounds.min < min)) min = bounds.min;
    if (bounds.max !== null && (max === null || bounds.max > max)) max = bounds.max;
  }
  return { min, max };
}

function checkLeafChain(tree: BPlusTree, violations: Violation[]): void {
  const walked: number[] = [];
  const seen = new Set<string>();
  let leaf = tree.leftmostLeaf();

  while (leaf !== null) {
    if (seen.has(leaf.id)) {
      violations.push({ rule: 6, detail: `叶子链出现环: ${leaf.id}` });
      return;
    }
    seen.add(leaf.id);
    walked.push(...leaf.keys);
    leaf = leaf.next === null ? null : tree.node(leaf.next);
  }

  for (let i = 1; i < walked.length; i += 1) {
    if (!(walked[i - 1] < walked[i])) {
      violations.push({ rule: 6, detail: `叶子链上的键未严格递增: 第 ${i} 个是 ${walked[i]}` });
      return;
    }
  }

  const leafCount = tree.allNodes().filter((n) => n.leaf).length;
  if (seen.size !== leafCount) {
    violations.push({ rule: 6, detail: `有 ${leafCount - seen.size} 个叶子不在链上` });
  }
}