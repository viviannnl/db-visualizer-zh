import type { State } from "@/src/course/frame";

/** 上一帧里哪些元素是亮着的（key → 状态），用来算余辉 */
export type LitMap = Map<string, State>;

/**
 * 一个元素在上一帧亮着、这一帧灭掉，就该在原处冷却一下。
 * 只对「单步」成立：跳帧时上层传 prev = null，什么都不留。
 */
export function coolingOf(prev: LitMap | null, key: string, now: State): State | null {
  if (prev === null) return null;
  const was = prev.get(key);
  if (was === undefined || was === "idle" || now !== "idle") return null;
  return was;
}