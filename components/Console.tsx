"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import type { Course, ScreenData } from "@/src/course/frame";
import { readCompleted, writeCompleted } from "@/lib/progress";
import { CourseRail, MobileRail, TopBar, at, T } from "./Chrome";
import { Pseudocode } from "./Pseudocode";
import { Stage } from "./Stage";
import { Transport } from "./Transport";

interface NavLesson {
  id: string;
  title: string;
}

interface Props {
  course: Course;
  modules: Array<{ name: string; lessons: NavLesson[] }>;
  lessonNo: number;
  moduleNo: number;
}

const ENTERED_KEY = "db18.entered.v1";

export function LessonConsole({ course, modules, lessonNo, moduleNo }: Props) {
  const frames = course.frames;
  const total = frames.length;

  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(800);
  const [mode, setMode] = useState<"intro" | "channel" | null>(null);
  const [ghost, setGhost] = useState<ScreenData | null>(null);
  const [completed, setCompleted] = useState<ReadonlySet<string>>(new Set());
  const [openModule, setOpenModule] = useState(moduleNo - 1);
  const [railOpen, setRailOpen] = useState(false);

  // 首次进入播开机；同一标签页里换课只换台
  useEffect(() => {
    let entered = false;
    try {
      entered = window.sessionStorage.getItem(ENTERED_KEY) === "1";
      window.sessionStorage.setItem(ENTERED_KEY, "1");
    } catch {
      entered = false;
    }
    setMode(entered ? "channel" : "intro");
  }, []);

  useEffect(() => {
    setCompleted(readCompleted());
  }, []);

  const complete = useCallback(
    (id: string) => {
      setCompleted((prev) => {
        if (prev.has(id)) return prev;
        const next = new Set(prev);
        next.add(id);
        writeCompleted(next);
        return next;
      });
    },
    [],
  );

  useEffect(() => {
    if (index === total - 1) complete(course.id);
  }, [index, total, course.id, complete]);

  const go = useCallback(
    (next: number) => {
      const clamped = Math.max(0, Math.min(total - 1, next));
      setIndex((cur) => {
        // 只有单步才留余辉；跳转与拖动不留
        setGhost(Math.abs(clamped - cur) === 1 ? frames[cur].data : null);
        return clamped;
      });
    },
    [frames, total],
  );

  const next = useCallback(() => go(index + 1), [go, index]);
  const prev = useCallback(() => go(index - 1), [go, index]);

  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      setIndex((cur) => {
        if (cur >= total - 1) {
          setPlaying(false);
          return cur;
        }
        setGhost(frames[cur].data);
        return cur + 1;
      });
    }, speed);
    return () => window.clearInterval(id);
  }, [playing, speed, frames, total]);

  // 余辉只活 720ms，过后把上一帧丢掉，下一次单步才有新的
  useEffect(() => {
    if (ghost === null) return;
    const id = window.setTimeout(() => setGhost(null), 760);
    return () => window.clearTimeout(id);
  }, [ghost, index]);

  const toggle = useCallback(() => {
    if (playing) {
      setPlaying(false);
      return;
    }
    if (index >= total - 1) {
      setGhost(null);
      setIndex(0);
    }
    setPlaying(true);
  }, [playing, index, total]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const tag = el?.tagName;
      if (tag === "TEXTAREA" || el?.isContentEditable) return;
      if (tag === "INPUT" && (el as HTMLInputElement).type !== "range") return;
      if (tag === "SELECT") return;

      if (e.key === " ") {
        e.preventDefault();
        toggle();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        setPlaying(false);
        next();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        setPlaying(false);
        prev();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle, next, prev]);

  const frame = frames[index];
  const allLessons = useMemo(() => modules.flatMap((m) => m.lessons), [modules]);
  const moduleLessons = modules[moduleNo - 1]?.lessons.length ?? 0;
  const intro = mode === "intro";
  const channel = mode === "channel";

  const railProps = {
    modules,
    currentId: course.id,
    intro,
    openModule,
    onOpenModule: setOpenModule,
    onNavigate: () => setRailOpen(false),
  };

  return (
    <div className="console" data-mode={mode ?? "plain"}>
      <TopBar completed={completed} total={allLessons.length} allLessons={allLessons} currentId={course.id} intro={intro} />

      <div className="desktop-rail">
        <CourseRail {...railProps} />
      </div>
      <MobileRail {...railProps} open={railOpen} toggle={() => setRailOpen((v) => !v)} current={`${moduleNo} · ${course.title}`} />

      <div className={`lesson-head ${intro ? "enter" : ""}`} style={intro ? at(T.head) : undefined}>
        <div className="lesson-crumb">
          <span className="label">
            {String(moduleNo).padStart(2, "0")} · {course.module}
          </span>
          <span className="crumb-sep" aria-hidden="true">
            /
          </span>
          <span className="label">
            第 {lessonNo} 课 · 共 {moduleLessons} 课
          </span>
        </div>
        <h1 className="lesson-title">{course.title}</h1>
        <p className="lesson-question">
          <span className="question-mark" aria-hidden="true">
            ?
          </span>
          {course.question}
        </p>
      </div>

      <main className="stage-row">
        <Stage
          course={course}
          frame={frame}
          prev={ghost}
          index={index}
          total={total}
          intro={intro}
          channel={channel}
          moduleNo={moduleNo}
          lessonNo={lessonNo}
        />
        <Pseudocode lines={course.pseudocode} highlight={frame.highlight} intro={intro} />
      </main>

      <div className={`narration ${intro ? "enter" : ""}`} style={intro ? at(T.narration) : undefined} aria-live="polite">
        <span className="label narration-label">旁白</span>
        <p className="narration-text">{frame.narration}</p>
      </div>

      <Transport
        index={index}
        total={total}
        playing={playing}
        speed={speed}
        intro={intro}
        onPrev={() => {
          setPlaying(false);
          prev();
        }}
        onNext={() => {
          setPlaying(false);
          next();
        }}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onReset={() => {
          setPlaying(false);
          go(0);
        }}
        onScrub={(i) => {
          setPlaying(false);
          go(i);
        }}
        onSpeed={setSpeed}
      />

      <footer className="deck-foot">
        <div className="legend" aria-label="状态图例">
          {[
            ["idle", "静止"],
            ["reading", "正在看"],
            ["writing", "正在改"],
            ["done", "完成"],
          ].map(([k, label]) => (
            <span key={k} className="legend-item" data-state={k}>
              <span className="legend-dot" />
              {label}
            </span>
          ))}
        </div>
        <div className="deck-hint">
          <kbd className="kbd">空格</kbd> 播放 / 暂停
          <span className="hint-sep" aria-hidden="true">
            ·
          </span>
          <kbd className="kbd">←</kbd>
          <kbd className="kbd">→</kbd> 单步
        </div>
        <div className="deck-grip" aria-hidden="true">
          <span />
        </div>
      </footer>
    </div>
  );
}