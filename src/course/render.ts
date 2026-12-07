/**
 * 把一课渲染成终端里的文本：课名、问题、伪代码，然后每帧一行。
 * 这个函数只依赖课本身，不碰界面，测试可以直接调。
 */

import type { Course } from "./frame.js";
import type { ModuleEntry } from "./registry.js";

export function renderLessonList(modules: ModuleEntry[]): string {
  const lines: string[] = ["课程表", ""];
  for (const module of modules) {
    lines.push(`${module.name}（${module.lessons.length} 课）`);
    for (const lesson of module.lessons) {
      lines.push(`  ${lesson.id.padEnd(26)} ${lesson.title}`);
    }
    lines.push("");
  }
  lines.push(`共 ${modules.reduce((sum, m) => sum + m.lessons.length, 0)} 课`);
  return lines.join("\n");
}

export function renderLesson(course: Course): string {
  const lines: string[] = [];
  lines.push(`${course.module} · ${course.title}`);
  lines.push(`问题：${course.question}`);
  lines.push("");
  lines.push("伪代码");
  course.pseudocode.forEach((line, i) => {
    lines.push(`  ${String(i + 1).padStart(2)}. ${line}`);
  });
  lines.push("");
  lines.push(`帧（${course.frames.length}）`);

  course.frames.forEach((frame, i) => {
    const code = course.pseudocode[frame.highlight];
    lines.push(`  ${String(i + 1).padStart(3)}  (${frame.highlight + 1}) ${code}  ｜ ${frame.narration}`);
  });

  return lines.join("\n");
}