/**
 * 课程表：5 个模块，18 课，顺序和项目说明一一对应。
 *
 * 每次调用都重新生成一遍，帧是算出来的，不读文件、不读时间、不用随机数。
 */

import type { Course } from "./frame.js";
import { insertLesson, rangeLesson, searchLesson } from "./lessons/index-lessons.js";
import {
  compositeIndexLesson,
  coveringIndexLesson,
  hashJoinLesson,
  nestedLoopLesson,
} from "./lessons/query-lessons.js";
import {
  deadlockLesson,
  isolationLesson,
  lockingLesson,
  lostUpdateLesson,
  mvccLesson,
} from "./lessons/txn-lessons.js";
import { crashLesson, redoUndoLesson, walLesson } from "./lessons/recovery-lessons.js";
import { failoverLesson, masterReplicaLesson, replicationLagLesson } from "./lessons/replication-lessons.js";

export interface ModuleEntry {
  name: string;
  lessons: Course[];
}

export function buildModules(): ModuleEntry[] {
  return [
    { name: "索引", lessons: [searchLesson(), insertLesson(), rangeLesson()] },
    {
      name: "查询",
      lessons: [
        nestedLoopLesson(),
        hashJoinLesson(),
        compositeIndexLesson(),
        coveringIndexLesson(),
      ],
    },
    {
      name: "事务",
      lessons: [lostUpdateLesson(), lockingLesson(), deadlockLesson(), mvccLesson(), isolationLesson()],
    },
    { name: "恢复", lessons: [walLesson(), crashLesson(), redoUndoLesson()] },
    {
      name: "复制",
      lessons: [masterReplicaLesson(), replicationLagLesson(), failoverLesson()],
    },
  ];
}

export function buildAllLessons(): Course[] {
  return buildModules().flatMap((m) => m.lessons);
}

export function findLesson(id: string): Course | undefined {
  return buildAllLessons().find((course) => course.id === id);
}

export function lessonIds(): string[] {
  return buildAllLessons().map((course) => course.id);
}