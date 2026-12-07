/**
 * 预写日志。
 *
 * 模型：内存里有数据和还没写盘的日志；磁盘上有数据和日志文件。
 * 规则：
 * - 改数据之前先记日志；
 * - 数据写盘之前，它对应的日志必须已经写盘；
 * - 提交的意思是「提交记录已经写到磁盘」；
 * - 崩溃的意思是内存全部丢失，磁盘保留。
 *
 * 恢复：分析（谁提交了）→ 重做（按日志顺序把修改再做一遍）→ 撤销（没提交的按反序改回去）。
 * 重做和撤销都是「把值设成某个数」，所以做两遍和做一遍一样，做到一半再崩也不会错。
 */

export type LogKind = "begin" | "update" | "commit" | "abort";

export interface LogRecord {
  lsn: number;
  txn: string;
  kind: LogKind;
  item: string | null;
  oldValue: number | null;
  newValue: number | null;
}

export interface RecoveryAction {
  kind: "redo" | "undo";
  lsn: number;
  item: string;
  value: number;
}

export interface RecoveryResult {
  committed: string[];
  losers: string[];
  actions: RecoveryAction[];
}

interface MemPage {
  value: number;
  lsn: number;
}

export class WalStore {
  private readonly memPages = new Map<string, MemPage>();
  private readonly diskPages = new Map<string, MemPage>();
  private logBuffer: LogRecord[] = [];
  private diskLog: LogRecord[] = [];
  private nextLsn = 1;

  /** 建库：磁盘和内存都放好初始页，这一步不写日志 */
  init(values: Record<string, number>): void {
    for (const [item, value] of Object.entries(values)) {
      this.memPages.set(item, { value, lsn: 0 });
      this.diskPages.set(item, { value, lsn: 0 });
    }
  }

  begin(txn: string): LogRecord {
    return this.append({ txn, kind: "begin", item: null, oldValue: null, newValue: null });
  }

  /** 先记日志，再改内存里的页 */
  write(txn: string, item: string, newValue: number): LogRecord {
    const page = this.memPages.get(item);
    if (page === undefined) throw new Error(`内存里没有这一页: ${item}`);
    const record = this.append({
      txn,
      kind: "update",
      item,
      oldValue: page.value,
      newValue,
    });
    this.memPages.set(item, { value: newValue, lsn: record.lsn });
    return record;
  }

  commit(txn: string): LogRecord {
    return this.append({ txn, kind: "commit", item: null, oldValue: null, newValue: null });
  }

  abort(txn: string): LogRecord {
    return this.append({ txn, kind: "abort", item: null, oldValue: null, newValue: null });
  }

  /** 把内存里的日志刷到磁盘，返回刷了几条 */
  flushLog(): number {
    const count = this.logBuffer.length;
    this.diskLog.push(...this.logBuffer);
    this.logBuffer = [];
    return count;
  }

  /** 写数据页；写之前先把这条修改的日志刷到磁盘（预写规则） */
  flushPage(item: string): void {
    const page = this.memPages.get(item);
    if (page === undefined) throw new Error(`内存里没有这一页: ${item}`);

    const needed = this.diskLog.length === 0 ? 0 : this.diskLog[this.diskLog.length - 1].lsn;
    if (page.lsn > needed) this.flushLog();

    this.diskPages.set(item, { value: page.value, lsn: page.lsn });
  }

  /** 断电：内存全丢，磁盘保留 */
  crash(): void {
    this.memPages.clear();
    this.logBuffer = [];
  }

  recover(limit?: number): RecoveryResult {
    const committed: string[] = [];
    const seen = new Set<string>();
    const losers: string[] = [];

    for (const record of this.diskLog) {
      if (record.kind === "commit") {
        committed.push(record.txn);
        seen.add(record.txn);
      }
    }
    for (const record of this.diskLog) {
      if (record.kind === "begin" && !seen.has(record.txn) && !losers.includes(record.txn)) {
        losers.push(record.txn);
      }
    }

    const actions: RecoveryAction[] = [];
    for (const record of this.diskLog) {
      if (record.kind === "update" && record.item !== null && record.newValue !== null) {
        actions.push({ kind: "redo", lsn: record.lsn, item: record.item, value: record.newValue });
      }
    }
    for (let i = this.diskLog.length - 1; i >= 0; i -= 1) {
      const record = this.diskLog[i];
      if (
        record.kind === "update" &&
        record.item !== null &&
        record.oldValue !== null &&
        losers.includes(record.txn)
      ) {
        actions.push({ kind: "undo", lsn: record.lsn, item: record.item, value: record.oldValue });
      }
    }

    const applied = limit === undefined ? actions : actions.slice(0, limit);
    for (const action of applied) {
      this.diskPages.set(action.item, { value: action.value, lsn: action.lsn });
    }

    return { committed, losers, actions };
  }

  /** 恢复完把磁盘读回内存，模拟重新开机 */
  reopen(): void {
    for (const [item, page] of this.diskPages) {
      this.memPages.set(item, { ...page });
    }
  }

  diskValue(item: string): number {
    const page = this.diskPages.get(item);
    if (page === undefined) throw new Error(`磁盘上没有这一页: ${item}`);
    return page.value;
  }

  memValue(item: string): number | null {
    return this.memPages.get(item)?.value ?? null;
  }

  /** 内存和磁盘各自的样子，按名字排序，保证确定性 */
  memPagesView(): Array<{ item: string; value: number; lsn: number }> {
    return [...this.memPages.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([item, p]) => ({ item, value: p.value, lsn: p.lsn }));
  }

  diskPagesView(): Array<{ item: string; value: number; lsn: number }> {
    return [...this.diskPages.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([item, p]) => ({ item, value: p.value, lsn: p.lsn }));
  }

  bufferView(): LogRecord[] {
    return this.logBuffer.map((r) => ({ ...r }));
  }

  diskLogView(): LogRecord[] {
    return this.diskLog.map((r) => ({ ...r }));
  }

  /** 不变量：磁盘上任何一处修改，它的日志都比它更早写盘 */
  violations(): string[] {
    const out: string[] = [];
    const lastDiskLsn = this.diskLog.length === 0 ? 0 : this.diskLog[this.diskLog.length - 1].lsn;
    for (const [item, page] of this.diskPages) {
      if (page.lsn === 0) continue;
      if (page.lsn > lastDiskLsn) {
        out.push(`${item} 写盘的值来自 lsn ${page.lsn}，但这条日志还没写盘`);
      }
      if (!this.diskLog.some((r) => r.lsn === page.lsn && r.kind === "update")) {
        out.push(`${item} 写盘的值找不到对应的日志记录`);
      }
    }
    return out;
  }

  totalOnDisk(items: string[]): number {
    return items.reduce((sum, item) => sum + this.diskValue(item), 0);
  }

  private append(record: Omit<LogRecord, "lsn">): LogRecord {
    const full: LogRecord = { lsn: this.nextLsn, ...record };
    this.nextLsn += 1;
    this.logBuffer.push(full);
    return full;
  }
}