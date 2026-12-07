import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

import { buildModules } from "@/src/course/registry";
import type { ScreenData } from "@/src/course/frame";
import { buildNav, FIRST_LESSON_ID, locateLesson } from "@/lib/lessons";

/**
 * 界面只做两件事：把课放到网址上，把每种画面画出来。
 * 这两件事都有结构可查，就在这里查，免得改课时漏掉一半。
 */
const root = path.resolve(__dirname, "..");
const modules = buildModules();
const all = modules.flatMap((m) => m.lessons);

describe("网址与课程一一对应", () => {
  it("一共 18 课，5 个模块", () => {
    expect(modules).toHaveLength(5);
    expect(all).toHaveLength(18);
  });

  it("每课的 id 都能被页面找到，并且落在正确的模块与序号上", () => {
    modules.forEach((m, mi) => {
      m.lessons.forEach((lesson, li) => {
        const place = locateLesson(lesson.id);
        expect(place).not.toBeNull();
        expect(place!.course.id).toBe(lesson.id);
        expect(place!.moduleNo).toBe(mi + 1);
        expect(place!.lessonNo).toBe(li + 1);
      });
    });
  });

  it("id 里没有会让网址难看的字符", () => {
    for (const lesson of all) expect(lesson.id).toMatch(/^[a-z][a-z0-9.-]*$/);
  });

  it("首页落在第一课", () => {
    expect(locateLesson(FIRST_LESSON_ID)).not.toBeNull();
    expect(all[0].id).toBe(FIRST_LESSON_ID);
  });

  it("导航和课程表一样长，标题取自课本身", () => {
    const nav = buildNav();
    expect(nav.map((m) => m.lessons.map((l) => l.id))).toEqual(modules.map((m) => m.lessons.map((l) => l.id)));
    expect(nav[0].lessons[0].title).toBe(all[0].title);
  });

  it("不存在的 id 找不到", () => {
    expect(locateLesson("index.nope")).toBeNull();
    expect(locateLesson("")).toBeNull();
  });
});

describe("六种画面都有各自的渲染分支", () => {
  const stage = fs.readFileSync(path.join(root, "components/Stage.tsx"), "utf8");
  const kinds = ["btree", "join", "index", "txn", "wal", "cluster"] as const;

  it.each(kinds)("%s 在 Stage 里有 case 和对应的组件", (kind) => {
    expect(stage).toContain(`case "${kind}"`);
    const comp = stage.match(new RegExp(`case "${kind}":[\\s\\S]{0,200}?<([A-Z]\\w+)Screen`));
    expect(comp).not.toBeNull();
    const file = path.join(root, `components/screens/${comp![1]}Screen.tsx`);
    expect(fs.existsSync(file)).toBe(true);
  });

  it("18 课用到的画面都在上面这六个里面，且每课只用一种", () => {
    for (const lesson of all) {
      const used = new Set<ScreenData["kind"]>();
      for (const frame of lesson.frames) used.add(frame.data.kind);
      expect(used.size).toBe(1);
      expect(kinds).toContain([...used][0]);
    }
  });

  it("六种画面在课程里都真的出现过", () => {
    const used = new Set(all.map((l) => l.frames[0].data.kind));
    for (const kind of kinds) expect(used.has(kind)).toBe(true);
  });
});

describe("画面不重算数据库，也不读时间", () => {
  const uiFiles = [
    ...fs.readdirSync(path.join(root, "components/screens")).map((f) => `components/screens/${f}`),
    "components/Stage.tsx",
  ];

  it.each(uiFiles)("%s 不引用引擎", (file) => {
    const src = fs.readFileSync(path.join(root, file), "utf8");
    expect(src).not.toMatch(/from "@\/src\/engine/);
  });

  it.each(uiFiles)("%s 不读当前时间、不用随机数", (file) => {
    const src = fs.readFileSync(path.join(root, file), "utf8");
    expect(src).not.toMatch(/Date\.now|new Date\(|Math\.random/);
  });
});