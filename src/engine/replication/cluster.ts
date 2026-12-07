/**
 * 复制群集：1 个主节点，2 个从节点，每个节点一份按顺序记录写入的日志。
 *
 * 异步：主节点自己记下就答复客户端，之后再发给从节点。
 * 同步：主节点等至少一个从节点确认后才答复客户端。
 * 故障切换：主节点挂掉后，日志最长的从节点成为新的主节点。
 */

export type RepMode = "async" | "sync";

export interface Entry {
  seq: number;
  value: number;
}

interface Node {
  id: string;
  role: "master" | "replica";
  alive: boolean;
  log: Entry[];
}

export class Cluster {
  private nodes: Node[] = [
    { id: "主节点", role: "master", alive: true, log: [] },
    { id: "从节点 1", role: "replica", alive: true, log: [] },
    { id: "从节点 2", role: "replica", alive: true, log: [] },
  ];
  private nextSeq = 1;
  private ackedCount = 0;

  get master(): Node {
    const master = this.nodes.find((n) => n.role === "master" && n.alive);
    if (master === undefined) throw new Error("没有活的主节点");
    return master;
  }

  /** 挂掉的主节点也算主节点，用来算延迟和画图 */
  private masterNode(): Node {
    const master = this.nodes.find((n) => n.role === "master");
    if (master === undefined) throw new Error("没有主节点");
    return master;
  }

  replicas(): Node[] {
    return this.nodes.filter((n) => n.role === "replica" && n.alive);
  }

  /** 返回答复时有多少个从节点已经有这条写入 */
  write(value: number, mode: RepMode): { replicasWithEntry: number } {
    const master = this.master;
    const entry: Entry = { seq: this.nextSeq, value };
    this.nextSeq += 1;
    master.log.push(entry);

    if (mode === "sync") {
      // 同步要等从节点确认。确认的前提是它把这些写入都收齐了，
      // 所以这里把落后的部分一并补齐，否则会在从节点日志里留下空档。
      const target = this.replicas()[0];
      if (target !== undefined) {
        while (target.log.length < master.log.length) {
          target.log.push({ ...master.log[target.log.length] });
        }
      }
    }

    this.ackedCount += 1;
    return { replicasWithEntry: this.nodes.filter((n) => n.log.some((e) => e.seq === entry.seq)).length };
  }

  /** 异步传播：把主节点日志里从节点缺的部分补上，一次补一条 */
  propagate(nodeId?: string): void {
    const master = this.master;
    for (const node of this.replicas()) {
      if (nodeId !== undefined && node.id !== nodeId) continue;
      const have = node.log.length;
      if (have < master.log.length) node.log.push({ ...master.log[have] });
    }
  }

  /** 让某个从节点追平 */
  catchUp(nodeId: string): void {
    const master = this.master;
    const node = this.nodes.find((n) => n.id === nodeId);
    if (node === undefined) throw new Error(`没有这个节点: ${nodeId}`);
    node.log = master.log.map((e) => ({ ...e }));
  }

  read(nodeId: string): number | null {
    const node = this.nodes.find((n) => n.id === nodeId);
    if (node === undefined) throw new Error(`没有这个节点: ${nodeId}`);
    return node.log.length === 0 ? null : node.log[node.log.length - 1].value;
  }

  lag(nodeId: string): number {
    const node = this.nodes.find((n) => n.id === nodeId);
    if (node === undefined) throw new Error(`没有这个节点: ${nodeId}`);
    if (node.role === "master") return 0;
    // 切换后，退位的老主节点可能比新主节点还长——那几条就是丢失的写入。
    // 延迟只表示「落后多少」，不表示「多出多少」，所以不会小于 0。
    return Math.max(0, this.masterNode().log.length - node.log.length);
  }

  /** 主节点挂掉，日志最长的从节点当选；返回丢了几条 */
  failover(): { newMaster: string; lost: number } {
    const old = this.masterNode();
    const candidates = this.replicas();
    let winner = candidates[0];
    for (const node of candidates) {
      if (node.log.length > winner.log.length) winner = node;
    }

    old.alive = false;
    old.role = "replica";
    winner.role = "master";

    const lost = old.log.length - winner.log.length;
    this.nextSeq = (winner.log[winner.log.length - 1]?.seq ?? 0) + 1;
    return { newMaster: winner.id, lost };
  }

  killMaster(): void {
    this.master.alive = false;
  }

  nodeIds(): string[] {
    return this.nodes.map((n) => n.id);
  }

  view(nodeId: string): { id: string; role: "master" | "replica"; alive: boolean; entries: number[]; lag: number } {
    const node = this.nodes.find((n) => n.id === nodeId);
    if (node === undefined) throw new Error(`没有这个节点: ${nodeId}`);
    return {
      id: node.id,
      role: node.role,
      alive: node.alive,
      entries: node.log.map((e) => e.value),
      lag: node.role === "master" ? 0 : Math.max(0, this.masterNode().log.length - node.log.length),
    };
  }

  acks(): number {
    return this.ackedCount;
  }

  /** 不变量：每个从节点的日志都是主节点日志的开头一段 */
  prefixViolations(): string[] {
    const out: string[] = [];
    const master = this.master;
    for (const node of this.replicas()) {
      for (let i = 0; i < node.log.length; i += 1) {
        const mine = node.log[i];
        const theirs = master.log[i];
        if (theirs === undefined || theirs.seq !== mine.seq) {
          out.push(`${node.id} 的第 ${i + 1} 条不是主节点日志的前缀`);
          break;
        }
      }
    }
    return out;
  }
}