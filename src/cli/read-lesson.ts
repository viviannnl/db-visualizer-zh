/**
 * 在终端里读一课：
 *   npm run lesson                 列出全部课程
 *   npm run lesson -- index.search 打印这一课
 *   npm run lesson -- index.search --json  打出这一课的完整数据
 */

import { buildModules, findLesson } from "../course/registry.js";
import { renderLesson, renderLessonList } from "../course/render.js";

const args = process.argv.slice(2);
const asJson = args.includes("--json");
const id = args.find((a) => !a.startsWith("--"));

if (id === undefined) {
  console.log(renderLessonList(buildModules()));
} else {
  const course = findLesson(id);
  if (course === undefined) {
    console.error(`没有这一课：${id}`);
    console.error("用 npm run lesson 看全部课程。");
    process.exit(1);
  }
  if (asJson) {
    console.log(JSON.stringify(course, null, 2));
  } else {
    console.log(renderLesson(course));
  }
}