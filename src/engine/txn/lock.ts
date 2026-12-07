/**
 * 锁管理器。
 *
 * 规格：读用共享锁，写用排他锁；锁只在事务提交或回滚时一次全部释放；
 * 拿不到锁就排队，先来先得；等待关系绕成一圈就是死锁，回滚圈里最晚开始的那个。
 *
 * 这个模型只服务「加锁」「死锁」两课。多版本那两课读不加锁，见 mvcc.ts。
 */

export type LockMode = "shared" | "exclusive";

interface Held {
  mode: LockMode;
  owners: string[];
}

export interface LockSnapshot {
  held: Array<{ item: string; mode: LockMode; owners: string[] }>;
  queues: Array<{ item: string; waiters: string[] }>;
  waitGraph: Array<{ from: string; to: string }>;
}

export class LockManager {
  private readonly held = new Map<string, Held>();
  private readonly queues = new Map<string, Array<{ txn: string; mode: LockMode }>>();
  private readonly startOrder = new Map<string, number>();
  private counter = 0;

  register(txn: string): void {
    if (!this.startOrder.has(txn)) {
      this.counter += 1;
      this.startOrder.set(txn, this.counter);
    }
  }

  startedAt(txn: string): number {
    return this.startOrder.get(txn) ?? Number.MAX_SAFE_INTEGER;
  }

  /** 拿到返回 granted，拿不到返回 blocked 并进入队列 */
  acquire(txn: string, item: string, mode: LockMode): "granted" | "blocked" {
    this.register(txn);

    const current = this.held.get(item);
    const queue = this.queues.get(item) ?? [];
    const atHead = queue.length === 0 || queue[0].txn === txn;

    if (current === undefined && queue.length === 0) {
      this.held.set(item, { mode, owners: [txn] });
      return "granted";
    }

    if (current !== undefined && mode === "shared" && current.mode === "shared" && atHead) {
      current.owners.push(txn);
      return "granted";
    }

    if (current !== undefined && mode === "exclusive" && current.owners.length === 1 && current.owners[0] === txn) {
      current.mode = "exclusive";
      return "granted";
    }

    const waitQueue = this.queues.get(item) ?? [];
    if (!waitQueue.some((w) => w.txn === txn)) waitQueue.push({ txn, mode });
    this.queues.set(item, waitQueue);
    return "blocked";
  }

  /** 提交或回滚时调用：一次放掉这个事务的全部锁，并把队列往前推 */
  releaseAll(txn: string): string[] {
    for (const [item, queue] of this.queues) {
      const left = queue.filter((w) => w.txn !== txn);
      if (left.length === 0) this.queues.delete(item);
      else this.queues.set(item, left);
    }

    const touched: string[] = [];
    for (const [item, current] of this.held) {
      if (current.mode === "exclusive") {
        if (current.owners[0] === txn) {
          this.held.delete(item);
          touched.push(item);
        }
      } else {
        const before = current.owners.length;
        current.owners = current.owners.filter((o) => o !== txn);
        if (current.owners.length !== before) {
          if (current.owners.length === 0) this.held.delete(item);
          touched.push(item);
        }
      }
    }

    const granted: string[] = [];
    for (const item of touched) granted.push(...this.drain(item));
    return granted;
  }

  /** txn 现在被谁挡着 */
  blockingOf(txn: string): string[] {
    const blockers = new Set<string>();
    for (const [item, queue] of this.queues) {
      const position = queue.findIndex((w) => w.txn === txn);
      if (position < 0) continue;
      const current = this.held.get(item);
      if (current !== undefined) {
        for (const owner of current.owners) if (owner !== txn) blockers.add(owner);
      }
      if (position > 0) blockers.add(queue[position - 1].txn);
    }
    return [...blockers].sort();
  }

  /** 等待关系里有圈就返回圈和牺牲者（圈里最晚开始的） */
  detectDeadlock(): { cycle: string[]; victim: string } | null {
    const state = new Map<string, 0 | 1 | 2>();
    const stack: string[] = [];
    let found: string[] | null = null;

    const walk = (node: string): boolean => {
      state.set(node, 1);
      stack.push(node);
      for (const next of this.blockingOf(node)) {
        if (state.get(next) === 1) {
          found = stack.slice(stack.indexOf(next));
          return true;
        }
        if (state.get(next) !== 2 && walk(next)) return true;
      }
      stack.pop();
      state.set(node, 2);
      return false;
    };

    for (const txn of this.startOrder.keys()) {
      if (state.get(txn) === undefined && walk(txn)) break;
    }
    if (found === null) return null;

    const cycle: string[] = found;
    let victim = cycle[0];
    for (const txn of cycle) {
      if (this.startedAt(txn) > this.startedAt(victim)) victim = txn;
    }
    return { cycle, victim };
  }

  snapshot(): LockSnapshot {
    const held = [...this.held.entries()].map(([item, h]) => ({
      item,
      mode: h.mode,
      owners: [...h.owners],
    }));
    const queues = [...this.queues.entries()]
      .filter(([, q]) => q.length > 0)
      .map(([item, q]) => ({ item, waiters: q.map((w) => w.txn) }));

    const waitGraph: Array<{ from: string; to: string }> = [];
    for (const txn of this.startOrder.keys()) {
      for (const to of this.blockingOf(txn)) waitGraph.push({ from: txn, to });
    }
    return { held, queues, waitGraph };
  }

  /** 事务当前持有的锁 */
  holds(txn: string): Array<{ item: string; mode: LockMode }> {
    const out: Array<{ item: string; mode: LockMode }> = [];
    for (const [item, h] of this.held) {
      if (h.owners.includes(txn)) out.push({ item, mode: h.mode });
    }
    return out;
  }

  isWaiting(txn: string): boolean {
    for (const queue of this.queues.values()) {
      if (queue.some((w) => w.txn === txn)) return true;
    }
    return false;
  }

  /** 结构不变量：一项上要么没锁、要么若干共享锁、要么恰好一个排他锁 */
  violations(): string[] {
    const out: string[] = [];
    for (const [item, h] of this.held) {
      if (h.owners.length === 0) out.push(`${item} 上有锁但没有持有者`);
      if (h.mode === "exclusive" && h.owners.length !== 1) {
        out.push(`${item} 上的排他锁有 ${h.owners.length} 个持有者`);
      }
      if (new Set(h.owners).size !== h.owners.length) out.push(`${item} 上同一个事务拿了两次锁`);
      if (h.mode === "shared" && h.owners.length === 0) out.push(`${item} 上的共享锁没有持有者`);
    }
    for (const [, queue] of this.queues) {
      const seen = new Set<string>();
      for (const w of queue) {
        if (seen.has(w.txn)) out.push(`${queue[0].txn} 所在队列里同一个事务排了两次`);
        seen.add(w.txn);
      }
    }
    return out;
  }

  private drain(item: string): string[] {
    const granted: string[] = [];
    const queue = this.queues.get(item);
    if (queue === undefined) return granted;

    while (queue.length > 0) {
      const head = queue[0];
      const current = this.held.get(item);
      const compatible =
        current === undefined || (current.mode === "shared" && head.mode === "shared");

      if (!compatible) break;

      queue.shift();
      if (current === undefined) this.held.set(item, { mode: head.mode, owners: [head.txn] });
      else current.owners.push(head.txn);
      granted.push(head.txn);
    }

    if (queue.length === 0) this.queues.delete(item);
    return granted;
  }
}