"use client";

import Link from "next/link";
import type { CSSProperties } from "react";

interface LessonRef {
  id: string;
  title: string;
}

interface Props {
  completed: ReadonlySet<string>;
  total: number;
  allLessons: ReadonlyArray<LessonRef>;
  currentId: string;
  intro: boolean;
}

/** 首屏各块出现的时刻（ms）。刻意重叠，读起来是一次落位，不是排队进场。 */
export const T = {
  topbar: 0,
  rail: 70,
  head: 130,
  stage: 200,
  boot: 300,
  transport: 420,
  narration: 300,
} as const;

export const at = (ms: number): CSSProperties => ({ ["--d" as string]: `${Math.round(ms)}ms` }) as CSSProperties;

export function TopBar({ completed, total, allLessons, currentId, intro }: Props) {
  const done = allLessons.filter((l) => completed.has(l.id)).length;
  const lamps = allLessons;
  const here = lamps.findIndex((l) => l.id === currentId);

  return (
    <header className={`topbar ${intro ? "enter" : ""}`} style={intro ? at(T.topbar) : undefined}>
      <div className="plate-name">
        <span className="mark" aria-hidden="true">
          <span />
        </span>
        <span className="product-name">数据库演示台</span>
        <span className="model-plate" aria-label="型号 DB-18">
          DB-18
        </span>
      </div>

      <div className="topbar-mid" aria-hidden="true">
        <span className="led led-on" />
        <span className="label">live trace</span>
      </div>

      <div className="progress-block">
        <div className="progress-head">
          <span className="label">学习进度</span>
          <span className="progress-count">
            <span className="counter-num">{done}</span>
            <span className="progress-total">/{total}</span>
          </span>
        </div>
        <div className="meter" role="img" aria-label={`已学 ${done} / ${total} 课`}>
          {lamps.map((l, i) => (
            <span key={l.id} data-on={completed.has(l.id) ? "true" : "false"} data-here={i === here ? "true" : "false"} />
          ))}
        </div>
      </div>

      <div className="vents" aria-hidden="true">
        {Array.from({ length: 7 }).map((_, i) => (
          <span key={i} />
        ))}
      </div>
    </header>
  );
}

interface RailProps {
  modules: ReadonlyArray<{ name: string; lessons: LessonRef[] }>;
  currentId: string;
  intro: boolean;
  openModule: number;
  onOpenModule: (i: number) => void;
  onNavigate?: () => void;
}

export function CourseRail({ modules, currentId, intro, openModule, onOpenModule, onNavigate }: RailProps) {
  const lessons = modules[openModule]?.lessons ?? [];

  return (
    <nav className={`rail bay ${intro ? "enter" : ""}`} style={intro ? at(T.rail) : undefined} aria-label="课程选择">
      <div className="rail-row" role="tablist" aria-label="模块">
        {modules.map((m, i) => {
          const hasCurrent = m.lessons.some((l) => l.id === currentId);
          return (
            <button
              key={m.name}
              type="button"
              role="tab"
              aria-selected={i === openModule}
              aria-pressed={i === openModule}
              className={`key key-sm module-key ${hasCurrent ? "has-here" : ""}`}
              onClick={() => onOpenModule(i)}
            >
              <span className="module-no">{String(i + 1).padStart(2, "0")}</span>
              {m.name}
            </button>
          );
        })}
      </div>

      <div className="rail-row lesson-row" role="tablist" aria-label={`${modules[openModule]?.name ?? ""}的课程`}>
        {lessons.map((l) => {
          const here = l.id === currentId;
          return (
            <Link
              key={l.id}
              href={`/lesson/${l.id}`}
              // 纯静态导出没有 RSC 预取文件，预取只会拿到 404
              prefetch={false}
              role="tab"
              aria-selected={here}
              aria-current={here ? "page" : undefined}
              className={`key key-sm lesson-key ${here ? "is-here" : ""}`}
              onClick={onNavigate}
            >
              {l.title}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

/** 手机上的课程抽屉：一行「课程」，点开是模块与课。 */
export function MobileRail(props: RailProps & { open: boolean; toggle: () => void; current: string }) {
  return (
    <div className={`mobile-rail ${props.intro ? "enter" : ""}`} style={props.intro ? at(T.rail) : undefined}>
      <button type="button" className="key mobile-rail-toggle" aria-expanded={props.open} onClick={props.toggle}>
        <span className="label">课程</span>
        <span className="mobile-rail-current">{props.current}</span>
        <span className="mobile-rail-caret" aria-hidden="true">
          {props.open ? "▾" : "▸"}
        </span>
      </button>
      {props.open ? (
        <div className="mobile-rail-body">
          <CourseRail {...props} />
        </div>
      ) : null}
    </div>
  );
}