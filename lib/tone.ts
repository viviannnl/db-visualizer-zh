import type { CSSProperties } from "react";
import type { State } from "@/src/course/frame";

/**
 * 四种状态对应 creamy-crt 的四个色位（resting / live / changing / done）。
 * 这里只做名字映射，颜色本身仍然只写在 styles/tokens.css 里。
 */
export const TONE: Record<State, "idle" | "compare" | "swap" | "sorted"> = {
  idle: "idle",
  reading: "compare",
  writing: "swap",
  done: "sorted",
};

/** 把一个状态变成三个 CSS 变量，组件里只用 var(--tone*) 上色 */
export function toneVars(state: State): CSSProperties {
  const tone = TONE[state];
  return {
    "--tone": `var(--${tone})`,
    "--tone-dim": `var(--${tone}-dim)`,
    "--tone-low": `var(--${tone}-low)`,
  } as CSSProperties;
}

export const STATE_NAME: Record<State, string> = {
  idle: "静止",
  reading: "正在看",
  writing: "正在改",
  done: "完成",
};

/** 亮着的状态才留余辉；idle 不留 */
export const isLit = (state: State): boolean => state !== "idle";