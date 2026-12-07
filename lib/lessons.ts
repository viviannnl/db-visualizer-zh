import type { Course } from "@/src/course/frame";
import { buildModules } from "@/src/course/registry";

export const FIRST_LESSON_ID = "index.search";

export interface NavModule {
  name: string;
  lessons: Array<{ id: string; title: string }>;
}

export interface LessonPlace {
  course: Course;
  nav: NavModule[];
  moduleNo: number;
  lessonNo: number;
}

/** 课程表按页面需要的样子收一遍：只有 id 和标题，够导航用 */
export function buildNav(): NavModule[] {
  return buildModules().map((m) => ({
    name: m.name,
    lessons: m.lessons.map((l) => ({ id: l.id, title: l.title })),
  }));
}

export function locateLesson(id: string): LessonPlace | null {
  const modules = buildModules();
  for (const [mi, m] of modules.entries()) {
    const li = m.lessons.findIndex((l) => l.id === id);
    if (li >= 0) {
      return { course: m.lessons[li], nav: buildNav(), moduleNo: mi + 1, lessonNo: li + 1 };
    }
  }
  return null;
}