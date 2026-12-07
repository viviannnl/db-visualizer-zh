import type { CSSProperties } from "react";
import type { TableView } from "@/src/course/frame";
import { coolingOf, type LitMap } from "@/lib/cooling";
import { toneVars } from "@/lib/tone";

interface Props {
  table: TableView;
  /** 游标停在这一行（行 id） */
  cursor?: string | null;
  /** 结果表：只画格子，不加标题栏 */
  bare?: boolean;
  /** 上一帧亮着的行，用来留余辉 */
  lit?: LitMap | null;
  /** 余辉的键前缀（同一屏里有两张表时要分开） */
  prefix?: string;
}

/**
 * 玻璃上的一张表：行与行之间只用一条发丝线分开，当前行亮一个底，
 * 行状态决定这一行在发光还是在等。
 */
export function LedgerTable({ table, cursor = null, bare = false, lit = null, prefix = "t" }: Props) {
  // 第一列通常是 id 或订单号，宽窄由它真实的最长内容决定；其余列平分剩下的宽度
  // 中文比数字宽，按字宽累计，别让「订单号」这种表头被截成「订单…」
  const widthOf = (s: string) => [...s].reduce((n, ch) => n + (ch.charCodeAt(0) > 0x2e80 ? 12 : 7.5), 0);
  const firstW0 = Math.max(
    widthOf(String(table.columns[0] ?? "")),
    ...table.rows.map((r) => widthOf(String(r.cells[0] ?? ""))),
  );
  const firstW = Math.min(78, Math.max(30, Math.round(firstW0 + 14)));
  const cols = `--cols`;
  const track = table.columns.length > 1 ? `${firstW}px repeat(${table.columns.length - 1}, minmax(0, 1fr))` : `${firstW}px`;
  return (
    <div className={`ledger ${bare ? "is-bare" : ""}`} style={{ [cols]: track } as CSSProperties}>
      {bare ? null : (
        <div className="ledger-head">
          <span className="label glass-label">{table.title}</span>
          <span className="ledger-count">{table.rows.length} 行</span>
        </div>
      )}
      <div className="ledger-row ledger-headrow">
        {table.columns.map((c, i) => (
          <span key={`${c}-${i}`} className="ledger-col">
            {c}
          </span>
        ))}
      </div>
      <div className="ledger-body">
        {table.rows.map((row) => {
          const cool = coolingOf(lit, `${prefix}:${row.id}`, row.state);
          return (
            <div key={row.id} className={`ledger-row ${cursor === row.id ? "is-cursor" : ""}`} style={toneVars(row.state)} data-state={row.state}>
              {row.cells.map((cell, i) => (
                <span key={`${row.id}-${i}`} className="ledger-cell">
                  {String(cell)}
                </span>
              ))}
              {cursor === row.id ? <span className="ledger-cursor" aria-hidden="true" /> : null}
              {cool !== null ? (
                <span
                  className="cool-veil"
                  style={{ ["--cool" as string]: `var(--${cool === "reading" ? "compare" : cool === "writing" ? "swap" : "sorted"})` } as CSSProperties}
                />
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}