/**
 * 帧与课的数据模型 —— 阶段 A 与阶段 B 之间唯一的契约。
 *
 * 原则：
 * - 帧里的数据必须是纯数据：只有文字、数字、列表和它们的组合，JSON 往返不变。
 * - 每个需要上色的东西都带 state，四种取值见 State。
 * - 画面只负责摆放和上色，所有判断在课程层做完。
 */

/** 静止 / 正在看 / 正在改（或出问题、在等待）/ 完成 */
export type State = "idle" | "reading" | "writing" | "done";

export type Cell = string | number;

export interface Frame {
  /** 这一刻要画的全部数据 */
  data: ScreenData;
  /** 一到两句中文，说清刚才发生了什么、为什么。不超过 80 字 */
  narration: string;
  /** 伪代码里该高亮的那一行，从 0 开始 */
  highlight: number;
}

export interface CourseMeta {
  id: string;
  /** 模块名，如 "索引" */
  module: string;
  /** 课名 */
  title: string;
  /** 这一课要回答的一个问题 */
  question: string;
  /** 伪代码，每行不超过 34 个字符 */
  pseudocode: string[];
}

export interface Course extends CourseMeta {
  frames: Frame[];
}

// ---------------------------------------------------------------- 画面一：B+ 树

export interface BTreeKeyView {
  value: number;
  state: State;
}

export interface BTreeNodeView {
  id: string;
  leaf: boolean;
  keys: BTreeKeyView[];
  children: string[];
  /** 叶子指向右兄弟；内部节点为 null */
  next: string | null;
  state: State;
}

export interface BTreeScreen {
  kind: "btree";
  root: string | null;
  /** 按层序排好（根在第 0 层，同一层从左到右），画面照这个顺序摆 */
  nodes: BTreeNodeView[];
  /** 当前正在比较的那一次，null 表示没在比较 */
  compare: { nodeId: string; probe: number; against: number; result: "lt" | "eq" | "gt" | "gte" } | null;
  /** 已经取出的键（查找找到的、范围扫描收进结果的） */
  picked: number[];
  /** 叶子上额外画一根“这里没有”的标记 */
  missAt: string | null;
}

// ---------------------------------------------------------------- 画面二：两张表

export interface RowView {
  id: string;
  cells: Cell[];
  state: State;
}

export interface TableView {
  title: string;
  columns: string[];
  rows: RowView[];
}

export interface Counter {
  label: string;
  value: number;
}

export interface HashBucketView {
  key: Cell;
  rowIds: string[];
  state: State;
}

export interface JoinScreen {
  kind: "join";
  left: TableView;
  right: TableView;
  counters: Counter[];
  /** 哈希连接时才有，按桶展示 */
  buckets: HashBucketView[] | null;
  resultColumns: string[];
  result: Cell[][];
  /** 当前游标停在哪一行 */
  cursor: { left: string | null; right: string | null };
}

// ---------------------------------------------------------------- 画面三：索引与查询

export interface IndexEntryView {
  key: Cell[];
  rowId: string;
  state: State;
}

export interface QueryStats {
  text: string;
  usedIndex: boolean;
  /** 一共读了多少行（索引项和表行都算行） */
  rowsExamined: number;
  /** 其中回表读了多少行 */
  tableFetches: number;
  matched: number;
}

export interface IndexScreen {
  kind: "index";
  table: TableView;
  index: { columns: string[]; entries: IndexEntryView[] } | null;
  query: QueryStats;
  resultColumns: string[];
  result: Cell[][];
}

// ---------------------------------------------------------------- 画面四：事务

export interface VersionView {
  value: number;
  writer: string;
  committed: boolean;
  state: State;
}

export interface ItemView {
  name: string;
  value: number;
  state: State;
  /** 多版本画面才有 */
  versions: VersionView[] | null;
}

export interface TxnView {
  name: string;
  status: "active" | "waiting" | "committed" | "rolledback";
  state: State;
  holds: Array<{ item: string; mode: "S" | "X" }>;
  waitsFor: string | null;
}

export interface TxnScreen {
  kind: "txn";
  items: ItemView[];
  txns: TxnView[];
  /** 隔离级别名，没有就在画面上不显示 */
  isolation: string | null;
  /** 各个事务读到的值，按发生顺序 */
  reads: Array<{ txn: string; value: number }>;
  /** 谁在等谁，画成箭头 */
  waitGraph: Array<{ from: string; to: string }>;
}

// ---------------------------------------------------------------- 画面五：日志与磁盘

export interface LogView {
  lsn: number;
  txn: string;
  kind: "begin" | "update" | "commit" | "abort";
  item: string | null;
  oldValue: number | null;
  newValue: number | null;
  state: State;
}

export interface PageView {
  item: string;
  value: number;
  state: State;
}

export interface WalScreen {
  kind: "wal";
  memory: { alive: boolean; pages: PageView[]; logBuffer: LogView[] };
  disk: { pages: PageView[]; log: LogView[] };
  txns: Array<{ name: string; status: "active" | "committed" | "aborted"; state: State }>;
  /** 正常 / 崩溃 / 分析 / 重做 / 撤销 / 结束 */
  phase: "normal" | "crash" | "analyze" | "redo" | "undo" | "done";
}

// ---------------------------------------------------------------- 画面六：复制

export interface ClusterNodeView {
  id: string;
  role: "master" | "replica";
  alive: boolean;
  entries: number[];
  /** 主节点日志条数减自己日志条数，主节点为 0 */
  lag: number;
  state: State;
}

export interface ClusterScreen {
  kind: "cluster";
  nodes: ClusterNodeView[];
  mode: "async" | "sync";
  client: { waiting: boolean; acks: number; lastValue: number | null };
  /** 故障切换后丢了几条，没切换为 null */
  lost: number | null;
}

export type ScreenData = BTreeScreen | JoinScreen | IndexScreen | TxnScreen | WalScreen | ClusterScreen;