"use client";

import type { CSSProperties } from "react";
import { at, T } from "./Chrome";

const SPEEDS = [
  { ms: 1400, label: "0.5×" },
  { ms: 800, label: "1×" },
  { ms: 420, label: "2×" },
  { ms: 220, label: "4×" },
];

interface Props {
  index: number;
  total: number;
  playing: boolean;
  speed: number;
  intro: boolean;
  onPrev: () => void;
  onNext: () => void;
  onPlay: () => void;
  onPause: () => void;
  onReset: () => void;
  onScrub: (i: number) => void;
  onSpeed: (ms: number) => void;
}

const Icon = {
  back: (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="key-icon">
      <path d="M4 3v10M13 3.5 6.5 8 13 12.5z" fill="currentColor" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
    </svg>
  ),
  fwd: (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="key-icon">
      <path d="M12 3v10M3 3.5 9.5 8 3 12.5z" fill="currentColor" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
    </svg>
  ),
  play: (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="key-icon">
      <path d="M4.5 2.8v10.4L13 8z" fill="currentColor" />
    </svg>
  ),
  pause: (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="key-icon">
      <path d="M4 3h3v10H4zM9 3h3v10H9z" fill="currentColor" />
    </svg>
  ),
  replay: (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="key-icon">
      <path d="M3 8a5 5 0 1 0 1.6-3.7M3 2.5v3h3" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
};

export function Transport({ index, total, playing, speed, intro, onPrev, onNext, onPlay, onPause, onReset, onScrub, onSpeed }: Props) {
  const last = total - 1;
  const atStart = index === 0;
  const atEnd = index >= last;
  const pct = last > 0 ? (index / last) * 100 : 0;
  const pad = String(total).length;

  return (
    <section className={`transport ${intro ? "enter" : ""}`} style={(intro ? at(T.transport) : undefined) as CSSProperties} aria-label="播放控制">
      <div className="scrubrow">
        <span className="label scrub-end">01</span>
        <div className="scrubber">
          <input
            type="range"
            min={0}
            max={last}
            value={index}
            onChange={(e) => onScrub(Number(e.target.value))}
            className="scrubber-input"
            aria-label={`进度：第 ${index + 1} 帧，共 ${total} 帧`}
          />
          <div className="scrubber-groove" aria-hidden="true" />
          <div className="scrubber-fill" style={{ width: `${pct}%` }} aria-hidden="true" />
          <div className="scrubber-ticks" aria-hidden="true">
            {Array.from({ length: total }).map((_, i) => (
              <span key={i} data-past={i <= index ? "true" : "false"} />
            ))}
          </div>
          <div className="scrubber-thumb" style={{ left: `calc(${pct}% - 9px)` }} aria-hidden="true">
            <span className="grip" />
          </div>
        </div>
        <div className="frame-window glass glass-sm" aria-live="off">
          <span className="frame-now">{String(index + 1).padStart(pad, "0")}</span>
          <span className="frame-total">/{total}</span>
        </div>
      </div>

      <div className="keyrow">
        <div className="tray keytray">
          <button type="button" className="key" onClick={onPrev} disabled={atStart} aria-label="上一步（左方向键）">
            {Icon.back}
            <span>上一步</span>
          </button>
          {playing ? (
            <button type="button" className="key key-signal play-key" onClick={onPause} aria-label="暂停（空格）">
              {Icon.pause}
              <span>暂停</span>
            </button>
          ) : (
            <button type="button" className={`key play-key ${atEnd ? "" : "key-signal"}`} onClick={onPlay} aria-label={atEnd ? "重播（空格）" : "播放（空格）"}>
              {atEnd ? Icon.replay : Icon.play}
              <span>{atEnd ? "重播" : "播放"}</span>
            </button>
          )}
          <button type="button" className="key" onClick={onNext} disabled={atEnd} aria-label="下一步（右方向键）">
            <span>下一步</span>
            {Icon.fwd}
          </button>
          <button type="button" className="key" onClick={onReset} disabled={atStart && !playing} aria-label="重置到第一帧">
            <span>重置</span>
          </button>
        </div>

        <label className="speed">
          <span className="label">速度</span>
          <span className="select-wrap">
            <select className="key key-sm speed-select" value={speed} onChange={(e) => onSpeed(Number(e.target.value))} aria-label="播放速度">
              {SPEEDS.map((s) => (
                <option key={s.ms} value={s.ms}>
                  {s.label}
                </option>
              ))}
            </select>
            <span className="select-caret" aria-hidden="true">
              ▾
            </span>
          </span>
        </label>
      </div>
    </section>
  );
}