import { describe, expect, it } from "vitest";

import { buildAllLessons, buildModules, findLesson, lessonIds } from "../src/course/registry.js";
import { renderLesson, renderLessonList } from "../src/course/render.js";
import type { Course, ScreenData } from "../src/course/frame.js";

/** 课名按长短算字，和画面上的字数一致（不是 UTF-16 长度） */
function charCount(text: string): number {
  return Array.from(text).length;
}

/** 从帧数据里把所有 state 值取出来 */
function collectStates(data: unknown, out: string[] = []): string[] {
  if (Array.isArray(data)) {
    for (const item of data) collectStates(item, out);
  } else if (data !== null && typeof data === "object") {
    for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
      if (key === "state" && typeof value === "string") out.push(value);
      else collectStates(value, out);
    }
  }
  return out;
}

describe("第 1 条：一共 18 课，和课程表一一对应", () => {
  const expected: Array<{ module: string; titles: string[] }> = [
    { module: "索引", titles: ["B+ 树查找", "插入与分裂", "范围扫描"] },
    { module: "查询", titles: ["嵌套循环连接", "哈希连接", "复合索引", "覆盖索引"] },
    {
      module: "事务",
      titles: ["丢失更新", "加锁", "死锁", "多版本快照（MVCC）", "隔离级别"],
    },
    { module: "恢复", titles: ["预写日志", "崩溃", "重做与撤销"] },
    { module: "复制", titles: ["主节点与从节点", "复制延迟", "故障切换"] },
  ];

  it("模块顺序、课的顺序、课名都对得上", () => {
    const modules = buildModules();
    expect(modules.map((m) => m.name)).toEqual(expected.map((e) => e.module));
    expect(modules.map((m) => m.lessons.map((l) => l.title))).toEqual(expected.map((e) => e.titles));
    expect(buildAllLessons().length).toBe(18);
  });

  it("课 id 不重复", () => {
    const ids = lessonIds();
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("按 id 能查到课", () => {
    const course = findLesson("txn.deadlock");
    expect(course?.title).toBe("死锁");
    expect(course?.module).toBe("事务");
  });
});

describe("第 2 条：每课 6 到 60 帧", () => {
  for (const course of buildAllLessons()) {
    it(`${course.title}：${course.frames.length} 帧`, () => {
      expect(course.frames.length).toBeGreaterThanOrEqual(6);
      expect(course.frames.length).toBeLessThanOrEqual(60);
    });
  }
});

describe("第 3 条：每帧都有旁白，不超过 80 个字", () => {
  for (const course of buildAllLessons()) {
    it(`${course.title}`, () => {
      for (const [i, frame] of course.frames.entries()) {
        expect(frame.narration.trim().length, `第 ${i + 1} 帧没有旁白`).toBeGreaterThan(0);
        expect(charCount(frame.narration), `第 ${i + 1} 帧旁白超长：${frame.narration}`).toBeLessThanOrEqual(80);
      }
    });
  }
});

describe("第 4 条：高亮的行存在于伪代码里", () => {
  for (const course of buildAllLessons()) {
    it(`${course.title}`, () => {
      for (const [i, frame] of course.frames.entries()) {
        expect(Number.isInteger(frame.highlight), `第 ${i + 1} 帧高亮不是整数`).toBe(true);
        expect(frame.highlight, `第 ${i + 1} 帧高亮越界`).toBeGreaterThanOrEqual(0);
        expect(frame.highlight, `第 ${i + 1} 帧高亮越界`).toBeLessThan(course.pseudocode.length);
      }
    });
  }
});

describe("第 5 条：伪代码每行不超过 34 个字符", () => {
  for (const course of buildAllLessons()) {
    it(`${course.title}`, () => {
      expect(course.pseudocode.length).toBeGreaterThan(0);
      for (const line of course.pseudocode) {
        expect(charCount(line), `这一行太长：${line}`).toBeLessThanOrEqual(34);
      }
    });
  }
});

describe("第 6 条：每帧的数据是纯数据，文本往返不变", () => {
  for (const course of buildAllLessons()) {
    it(`${course.title}`, () => {
      for (const [i, frame] of course.frames.entries()) {
        const text = JSON.stringify(frame.data);
        const back = JSON.parse(text) as ScreenData;
        expect(back, `第 ${i + 1} 帧往返之后变了`).toEqual(frame.data);
      }
    });
  }

  it("帧数据里只有文字、数字、列表、对象、null、真假", () => {
    const allowed = new Set(["string", "number", "boolean", "object"]);
    const walk = (value: unknown, path: string): void => {
      expect(allowed.has(typeof value), `${path} 是 ${typeof value}`).toBe(true);
      expect(Number.isFinite(value as number) || typeof value !== "number", `${path} 不是有限的数`).toBe(true);
      if (Array.isArray(value)) value.forEach((v, i) => walk(v, `${path}[${i}]`));
      else if (value !== null && typeof value === "object") {
        for (const [k, v] of Object.entries(value as Record<string, unknown>)) walk(v, `${path}.${k}`);
      }
    };
    for (const course of buildAllLessons()) {
      for (const frame of course.frames) walk(frame.data, course.id);
    }
  });

  it("需要上色的东西都带四种状态之一", () => {
    const legal = new Set(["idle", "reading", "writing", "done"]);
    for (const course of buildAllLessons()) {
      for (const frame of course.frames) {
        for (const state of collectStates(frame.data)) {
          expect(legal.has(state), `${course.id} 出现了不认识的状态 ${state}`).toBe(true);
        }
      }
    }
  });
});

describe("第 7 条：同一课生成两次，结果完全相同", () => {
  for (const course of buildAllLessons()) {
    it(`${course.title}`, () => {
      const again = findLesson(course.id) as Course;
      expect(JSON.stringify(again)).toBe(JSON.stringify(course));
    });
  }

  it("整个课程表生成两次也一样", () => {
    expect(JSON.stringify(buildModules())).toBe(JSON.stringify(buildModules()));
  });
});

describe("第 8 条：相邻两帧不完全相同", () => {
  for (const course of buildAllLessons()) {
    it(`${course.title}`, () => {
      for (let i = 1; i < course.frames.length; i += 1) {
        const before = course.frames[i - 1];
        const now = course.frames[i];
        const same =
          JSON.stringify(before.data) === JSON.stringify(now.data) &&
          before.narration === now.narration &&
          before.highlight === now.highlight;
        expect(same, `第 ${i} 帧和第 ${i + 1} 帧一样`).toBe(false);
      }
    });
  }
});

describe("第 7 节：在终端里读一课", () => {
  it("打印课名、问题，然后每帧一行：帧号、高亮的那行、旁白", () => {
    const course = findLesson("index.search") as Course;
    const text = renderLesson(course);
    const lines = text.split("\n");

    expect(lines[0]).toContain("B+ 树查找");
    expect(lines[1]).toContain(course.question);

    const frameLines = lines.filter((line) => /^\s+\d+\s+\(\d+\)/.test(line));
    expect(frameLines.length).toBe(course.frames.length);

    course.frames.forEach((frame, i) => {
      const line = frameLines[i];
      expect(line).toContain(`(${frame.highlight + 1})`);
      expect(line).toContain(course.pseudocode[frame.highlight]);
      expect(line).toContain(frame.narration);
    });
  });

  it("课程表列出 18 课", () => {
    const text = renderLessonList(buildModules());
    expect(text).toContain("共 18 课");
    for (const course of buildAllLessons()) {
      expect(text).toContain(course.id);
      expect(text).toContain(course.title);
    }
  });
});