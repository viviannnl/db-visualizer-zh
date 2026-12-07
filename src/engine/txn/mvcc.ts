/**
 * 多版本存储。
 *
 * 每次写都产生一个新版本，记下是谁写的、有没有提交、提交的先后。
 * 读不加锁，也就从来不用等写——这是「多版本快照」和「隔离级别」两课的地基。
 *
 * 三个级别的读法：
 * - 读未提交 ru：读最新的版本，哪怕它还没提交；
 * - 读已提交 rc：读此刻已经提交的最新版本；
 * - 可重复读 rr：只在事务开始时的那个快照里找已提交的版本。
 */

export type Isolation = "ru" | "rc" | "rr";

export interface Version {
  value: number;
  writer: string;
  /** 提交时的序号；null 表示还没提交 */
  commitSeq: number | null;
  /** 产生顺序，用来确定“最新” */
  ordinal: number;
}

export class MvccStore {
  private readonly versions = new Map<string, Version[]>();
  private clock = 0;
  private ordinal = 0;

  /** 建库：给每项一个初始版本，写得像已经提交过 */
  init(item: string, value: number): void {
    this.versions.set(item, [{ value, writer: "初始", commitSeq: 0, ordinal: this.nextOrdinal() }]);
  }

  /** 事务开始，记下此刻的快照序号 */
  begin(): number {
    return this.clock;
  }

  write(txn: string, item: string, value: number): Version {
    const chain = this.chain(item);
    const version: Version = { value, writer: txn, commitSeq: null, ordinal: this.nextOrdinal() };
    chain.push(version);
    return version;
  }

  commit(txn: string): void {
    this.clock += 1;
    for (const chain of this.versions.values()) {
      for (const version of chain) {
        if (version.writer === txn && version.commitSeq === null) version.commitSeq = this.clock;
      }
    }
  }

  rollback(txn: string): void {
    for (const [item, chain] of this.versions) {
      this.versions.set(
        item,
        chain.filter((v) => !(v.writer === txn && v.commitSeq === null)),
      );
    }
  }

  read(item: string, txn: string, isolation: Isolation, snapshotSeq: number): number {
    const chain = this.chain(item);

    const own = [...chain].reverse().find((v) => v.writer === txn && v.commitSeq === null);
    if (own !== undefined) return own.value;

    if (isolation === "ru") return chain[chain.length - 1].value;

    if (isolation === "rc") {
      const committed = [...chain].reverse().find((v) => v.commitSeq !== null);
      if (committed === undefined) throw new Error(`${item} 还没有已提交的版本`);
      return committed.value;
    }

    const visible = [...chain]
      .reverse()
      .find((v) => v.commitSeq !== null && v.commitSeq <= snapshotSeq);
    if (visible === undefined) throw new Error(`${item} 在快照里没有可见版本`);
    return visible.value;
  }

  chain(item: string): Version[] {
    const chain = this.versions.get(item);
    if (chain === undefined) throw new Error(`没有这一项: ${item}`);
    return chain;
  }

  items(): string[] {
    return [...this.versions.keys()];
  }

  /** 每一项当前的值（取链尾） */
  currentValue(item: string): number {
    const chain = this.chain(item);
    return chain[chain.length - 1].value;
  }

  private nextOrdinal(): number {
    this.ordinal += 1;
    return this.ordinal;
  }
}