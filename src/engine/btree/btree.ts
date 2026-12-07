/**
 * B+ 树引擎（阶段 A，模块 1）
 *
 * 规格（来自阶段 A 逻辑说明）：
 * - 键不重复；每节点最多 3 个键，插入第 4 个时分裂。
 * - 叶子分裂：左 2 右 2，右半边第一个键复制到父节点，叶子里保留。
 * - 内部节点分裂：左留 2，第 3 个键移到父节点（原节点不再保留），右边留 1。
 * - 相邻叶子从左指向右；不实现删除。
 * - 每个操作记录经过的每一步，供课程层录成帧。
 *
 * 本文件只依赖自身，不读当前时间、不用随机数，同样输入必得同样输出。
 */

export type NodeId = string;

export interface BPlusNode {
  readonly id: NodeId;
  readonly leaf: boolean;
  keys: number[];
  /** 仅内部节点：孩子，长度恒等于 keys.length + 1 */
  children: NodeId[];
  /** 仅叶子节点：右兄弟 */
  next: NodeId | null;
}

/** 叶子上出现 eq（相等），内部节点上只关心往左还是往右，相等也算往右（gte）。 */
export type CompareResult = "lt" | "eq" | "gt" | "gte";

export type TraceEvent =
  | { kind: "visit"; nodeId: NodeId; leaf: boolean }
  | { kind: "compare"; nodeId: NodeId; probe: number; against: number; result: CompareResult }
  | { kind: "descend"; from: NodeId; to: NodeId; childIndex: number }
  | { kind: "insert"; nodeId: NodeId; key: number; index: number }
  | { kind: "overflow"; nodeId: NodeId; keyCount: number }
  | {
      kind: "split";
      nodeId: NodeId;
      rightId: NodeId;
      upKey: number;
      nodeKind: "leaf" | "internal";
    }
  | { kind: "pushUp"; from: NodeId; to: NodeId; key: number }
  | { kind: "newRoot"; nodeId: NodeId; leftId: NodeId; rightId: NodeId; key: number }
  | { kind: "probeLeaf"; nodeId: NodeId; key: number; index: number; hit: boolean }
  | { kind: "rangeWalk"; from: NodeId; to: NodeId }
  | { kind: "rangeStop"; nodeId: NodeId; key: number };

export const MAX_KEYS = 3;

export interface SearchOutcome {
  found: boolean;
  leafId: NodeId | null;
  index: number;
  trace: TraceEvent[];
}

/** 查找过程中一步一步的动作，课程层一帧一步 */
export type SearchStep =
  | { nodeId: NodeId; kind: "compare"; against: number; result: CompareResult }
  | { nodeId: NodeId; kind: "probe"; index: number; hit: boolean };

/** 只读视图：真树和快照都能满足，画面层用这个画 */
export interface TreeView {
  readonly root: NodeId | null;
  node(id: NodeId): BPlusNode;
  allNodes(): BPlusNode[];
}

/** 能做只读查找的视图（真树有，快照不需要） */
export interface SearchableTree extends TreeView {
  searchPlan(key: number): SearchStep[];
}

export class BPlusTree implements SearchableTree {
  private readonly store = new Map<NodeId, BPlusNode>();
  private snapshots: TreeView[] = [];
  private seq = 0;
  private rootId: NodeId | null = null;
  private log: TraceEvent[] = [];

  get root(): NodeId | null {
    return this.rootId;
  }

  /** 最近一次操作的轨迹。课程层拿它录帧。 */
  get trace(): readonly TraceEvent[] {
    return this.log;
  }

  get nodeCount(): number {
    return this.store.size;
  }

  node(id: NodeId): BPlusNode {
    const node = this.store.get(id);
    if (node === undefined) throw new Error(`节点不存在: ${id}`);
    return node;
  }

  allNodes(): BPlusNode[] {
    return [...this.store.values()];
  }

  /** 深拷贝一份当前结构，之后原树怎么变它都不变 */
  snapshot(): TreeView {
    const copy = new Map<NodeId, BPlusNode>();
    for (const [id, node] of this.store) {
      copy.set(id, { ...node, keys: [...node.keys], children: [...node.children], next: node.next });
    }
    const root = this.rootId;
    return {
      root,
      node: (id: NodeId): BPlusNode => {
        const found = copy.get(id);
        if (found === undefined) throw new Error(`快照里没有节点: ${id}`);
        return found;
      },
      allNodes: (): BPlusNode[] => [...copy.values()],
    };
  }

  /** 从最左叶子开始沿 next 指针走一遍 */
  leavesInOrder(): BPlusNode[] {
    const leaves: BPlusNode[] = [];
    let current = this.leftmostLeaf();
    while (current !== null) {
      leaves.push(current);
      current = current.next === null ? null : this.node(current.next);
    }
    return leaves;
  }

  leftmostLeaf(): BPlusNode | null {
    if (this.rootId === null) return null;
    let node = this.node(this.rootId);
    while (!node.leaf) {
      node = this.node(node.children[0]);
    }
    return node;
  }

  // ---------------------------------------------------------------- 插入

  /** 本次插入过程中、每次分裂发生前的一瞬，按发生顺序 */
  get lastCaptures(): readonly TreeView[] {
    return this.snapshots;
  }

  insert(key: number): TraceEvent[] {
    this.log = [];
    this.snapshots = [];

    if (this.rootId === null) {
      const root = this.create(true);
      root.keys.push(key);
      this.rootId = root.id;
      this.push({ kind: "insert", nodeId: root.id, key, index: 0 });
      return this.log;
    }

    const split = this.insertBelow(this.rootId, key);
    if (split !== null) {
      const oldRootId = this.rootId;
      const root = this.create(false);
      root.keys.push(split.upKey);
      root.children.push(oldRootId, split.rightId);
      this.rootId = root.id;
      this.push({
        kind: "newRoot",
        nodeId: root.id,
        leftId: oldRootId,
        rightId: split.rightId,
        key: split.upKey,
      });
    }
    return this.log;
  }

  private insertBelow(nodeId: NodeId, key: number): SplitResult | null {
    const node = this.node(nodeId);
    this.push({ kind: "visit", nodeId, leaf: node.leaf });

    if (node.leaf) {
      let index = 0;
      while (index < node.keys.length) {
        const against = node.keys[index];
        const result: CompareResult = key < against ? "lt" : key === against ? "eq" : "gt";
        this.push({ kind: "compare", nodeId, probe: key, against, result });
        if (result !== "gt") break;
        index += 1;
      }
      if (key === node.keys[index]) throw new Error(`键重复: ${key}`);
      node.keys.splice(index, 0, key);
      this.push({ kind: "insert", nodeId, key, index });
      return this.splitLeafIfNeeded(node);
    }

    // 内部节点：找到 key 该去的孩子（key < 分隔键 就去左边）
    let childIndex = 0;
    while (childIndex < node.keys.length) {
      const against = node.keys[childIndex];
      const result: CompareResult = key < against ? "lt" : "gte";
      this.push({ kind: "compare", nodeId, probe: key, against, result });
      if (result === "lt") break;
      childIndex += 1;
    }

    const childId = node.children[childIndex];
    this.push({ kind: "descend", from: nodeId, to: childId, childIndex });

    const split = this.insertBelow(childId, key);
    if (split === null) return null;

    node.keys.splice(childIndex, 0, split.upKey);
    node.children.splice(childIndex + 1, 0, split.rightId);
    this.push({ kind: "pushUp", from: split.rightId, to: nodeId, key: split.upKey });
    return this.splitInternalIfNeeded(node);
  }

  private splitLeafIfNeeded(node: BPlusNode): SplitResult | null {
    if (node.keys.length <= MAX_KEYS) return null;
    this.snapshots.push(this.snapshot());
    this.push({ kind: "overflow", nodeId: node.id, keyCount: node.keys.length });

    const right = this.create(true);
    right.keys = node.keys.slice(2);
    right.next = node.next;
    const upKey = right.keys[0];
    node.keys = node.keys.slice(0, 2);
    node.next = right.id;

    this.push({ kind: "split", nodeId: node.id, rightId: right.id, upKey, nodeKind: "leaf" });
    return { upKey, rightId: right.id };
  }

  private splitInternalIfNeeded(node: BPlusNode): SplitResult | null {
    if (node.keys.length <= MAX_KEYS) return null;
    this.snapshots.push(this.snapshot());
    this.push({ kind: "overflow", nodeId: node.id, keyCount: node.keys.length });

    const right = this.create(false);
    const upKey = node.keys[2];
    right.keys = node.keys.slice(3);
    right.children = node.children.slice(3);
    node.keys = node.keys.slice(0, 2);
    node.children = node.children.slice(0, 3);

    this.push({ kind: "split", nodeId: node.id, rightId: right.id, upKey, nodeKind: "internal" });
    return { upKey, rightId: right.id };
  }

  // ---------------------------------------------------------------- 查找

  search(key: number): SearchOutcome {
    this.log = [];
    if (this.rootId === null) return { found: false, leafId: null, index: -1, trace: this.log };

    const leafId = this.descendToLeaf(key);
    const leaf = this.node(leafId);

    let index = 0;
    while (index < leaf.keys.length) {
      const against = leaf.keys[index];
      const result: CompareResult = key < against ? "lt" : key === against ? "eq" : "gt";
      this.push({ kind: "compare", nodeId: leaf.id, probe: key, against, result });
      if (result !== "gt") break;
      index += 1;
    }

    const hit = key === leaf.keys[index];
    this.push({ kind: "probeLeaf", nodeId: leaf.id, key, index, hit });
    return { found: hit, leafId, index: hit ? index : -1, trace: this.log };
  }

  /**
   * 只算不改：把一次查找拆成逐步动作，课程层拿它一帧一帧地演。
   * 每一步都带节点 id，方便画面把光标停到那个节点上。
   */
  searchPlan(key: number): SearchStep[] {
    const steps: SearchStep[] = [];
    if (this.rootId === null) return steps;

    let node = this.node(this.rootId);
    while (!node.leaf) {
      let childIndex = 0;
      while (childIndex < node.keys.length) {
        const against = node.keys[childIndex];
        const result: CompareResult = key < against ? "lt" : "gte";
        steps.push({ nodeId: node.id, kind: "compare", against, result });
        if (result === "lt") break;
        childIndex += 1;
      }
      node = this.node(node.children[childIndex]);
    }

    let index = 0;
    while (index < node.keys.length) {
      const against = node.keys[index];
      const result: CompareResult = key < against ? "lt" : key === against ? "eq" : "gt";
      steps.push({ nodeId: node.id, kind: "compare", against, result });
      if (result !== "gt") break;
      index += 1;
    }
    steps.push({ nodeId: node.id, kind: "probe", index, hit: key === node.keys[index] });
    return steps;
  }

  // ---------------------------------------------------------------- 范围

  /** 闭区间 [lo, hi]，沿叶子右指针走 */
  rangeScan(lo: number, hi: number): { keys: number[]; trace: TraceEvent[] } {
    this.log = [];
    const keys: number[] = [];
    if (this.rootId === null || lo > hi) return { keys, trace: this.log };

    let leaf = this.node(this.descendToLeaf(lo));

    while (true) {
      let index = 0;
      while (index < leaf.keys.length && leaf.keys[index] < lo) index += 1;

      for (; index < leaf.keys.length; index += 1) {
        const key = leaf.keys[index];
        if (key > hi) {
          this.push({ kind: "rangeStop", nodeId: leaf.id, key });
          return { keys, trace: this.log };
        }
        keys.push(key);
      }

      if (leaf.next === null) return { keys, trace: this.log };
      this.push({ kind: "rangeWalk", from: leaf.id, to: leaf.next });
      leaf = this.node(leaf.next);
    }
  }

  // ---------------------------------------------------------------- 内部

  private descendToLeaf(key: number): NodeId {
    let node = this.node(this.rootId as NodeId);
    while (!node.leaf) {
      this.push({ kind: "visit", nodeId: node.id, leaf: false });
      let childIndex = 0;
      while (childIndex < node.keys.length) {
        const against = node.keys[childIndex];
        const result: CompareResult = key < against ? "lt" : "gte";
        this.push({ kind: "compare", nodeId: node.id, probe: key, against, result });
        if (result === "lt") break;
        childIndex += 1;
      }
      const nextId = node.children[childIndex];
      this.push({ kind: "descend", from: node.id, to: nextId, childIndex });
      node = this.node(nextId);
    }
    this.push({ kind: "visit", nodeId: node.id, leaf: true });
    return node.id;
  }

  private create(leaf: boolean): BPlusNode {
    this.seq += 1;
    const node: BPlusNode = { id: `n${this.seq}`, leaf, keys: [], children: [], next: null };
    this.store.set(node.id, node);
    return node;
  }

  private push(event: TraceEvent): void {
    this.log.push(event);
  }
}

interface SplitResult {
  upKey: number;
  rightId: NodeId;
}