/**
 * 录课的小工具：课程层用它一帧一帧地往里塞。
 */

import type { Course, CourseMeta, Frame, ScreenData } from "./frame.js";

export class Recorder {
  readonly frames: Frame[] = [];

  add(data: ScreenData, narration: string, highlight: number): void {
    this.frames.push({ data, narration, highlight });
  }

  get count(): number {
    return this.frames.length;
  }
}

export function makeCourse(meta: CourseMeta, body: (rec: Recorder) => void): Course {
  const rec = new Recorder();
  body(rec);
  return { ...meta, frames: rec.frames };
}

/** 中文按字符数算长度（伪代码 34、旁白 80 都是数字符） */
export function charLength(text: string): number {
  return Array.from(text).length;
}

export function joinRows(rows: Array<Array<string | number>>): Array<Array<string | number>> {
  return rows.map((r) => [...r]);
}