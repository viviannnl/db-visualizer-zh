"use client";

import type { CSSProperties } from "react";

import type { Course, Frame, ScreenData } from "@/src/course/frame";
import { BTreeScreen } from "./screens/BTreeScreen";
import { JoinScreen } from "./screens/JoinScreen";
import { IndexScreen } from "./screens/IndexScreen";
import { TxnScreen } from "./screens/TxnScreen";
import { WalScreen } from "./screens/WalScreen";
import { ClusterScreen } from "./screens/ClusterScreen";

const KIND_NAME: Record<ScreenData["kind"], string> = {
  btree: "B+ 树",
  join: "连接",
  index: "索引",
  txn: "事务",
  wal: "内存 / 磁盘",
  cluster: "复制",
};

/** 玻璃右上角那一行安静的事实：这一帧的规模 */
function fact(data: ScreenData): string {
  switch (data.kind) {
    case "btree": {
      const leaves = data.nodes.filter((n) => n.leaf).length;
      return `${data.nodes.length} 节点 · ${leaves} 叶`;
    }
    case "join": {
      const cmp = data.counters[0]?.value ?? 0;
      return `计数 ${cmp} · 结果 ${data.result.length} 行`;
    }
    case "index":
      return `检查 ${data.query.rowsExamined} · 回表 ${data.query.tableFetches}`;
    case "txn": {
      const locks = data.txns.reduce((n, t) => n + t.holds.length, 0);
      return `锁 ${locks} · 等待 ${data.waitGraph.length}`;
    }
    case "wal":
      return `日志 ${data.disk.log.length} 条 · 已提交 ${data.txns.filter((t) => t.status === "committed").length}`;
    case "cluster": {
      const master = data.nodes.find((n) => n.role === "master");
      return `主 ${master?.entries.length ?? 0} 条 · 落后 ${Math.max(0, ...data.nodes.map((n) => n.lag))}`;
    }
  }
}

interface Props {
  course: Course;
  frame: Frame;
  prev: ScreenData | null;
  index: number;
  total: number;
  intro: boolean;
  channel: boolean;
  moduleNo: number;
  lessonNo: number;
  onOverlayDone?: () => void;
}

function Picture({ data, prev }: { data: ScreenData; prev: ScreenData | null }) {
  switch (data.kind) {
    case "btree":
      return <BTreeScreen data={data} prev={prev?.kind === "btree" ? prev : null} />;
    case "join":
      return <JoinScreen data={data} prev={prev?.kind === "join" ? prev : null} />;
    case "index":
      return <IndexScreen data={data} prev={prev?.kind === "index" ? prev : null} />;
    case "txn":
      return <TxnScreen data={data} prev={prev?.kind === "txn" ? prev : null} />;
    case "wal":
      return <WalScreen data={data} prev={prev?.kind === "wal" ? prev : null} />;
    case "cluster":
      return <ClusterScreen data={data} prev={prev?.kind === "cluster" ? prev : null} />;
  }
}

export function Stage({ course, frame, prev, index, total, intro, channel, moduleNo, lessonNo }: Props) {
  const data = frame.data;
  const pad = String(total).length;

  return (
    <div className="stage-slot">
    <div className={`bezel stage ${intro ? "enter-module" : ""}`} style={(intro ? { ["--d" as string]: "200ms" } : undefined) as CSSProperties}>
      <div className={`glass glass-grid stage-glass ${intro ? "crt-on" : ""}`} style={intro ? ({ ["--d" as string]: "820ms" } as CSSProperties) : undefined}>
        <div className="stage-head">
          <span className="stage-kind">
            <span className={`stage-kind-led ${frame.data.kind}`} aria-hidden="true" />
            {KIND_NAME[data.kind]}
          </span>
          <span className="stage-frame">
            帧 {String(index + 1).padStart(pad, "0")}
            <span className="stage-frame-total">/{String(total).padStart(pad, "0")}</span>
          </span>
          <span className="stage-fact">{fact(data)}</span>
        </div>

        <div className="stage-picture">
          <Picture data={data} prev={prev} />
        </div>

        {channel ? (
          <div className="crt-channel" aria-hidden="true">
            <span className="channel-line">
              CH {String(moduleNo).padStart(2, "0")}.{String(lessonNo).padStart(2, "0")}
            </span>
            <span className="channel-name">{course.title}</span>
          </div>
        ) : null}

      </div>

    </div>

      {/* 预热读数不跟面板一起淡入：管子还没亮的时候，它自己先在奶油上亮着 */}
      {intro ? (
        <div className="crt-boot" aria-hidden="true">
          <span className="boot-line">DB-18 · 预热</span>
          <span className="crt-boot-bar">
            <span />
          </span>
        </div>
      ) : null}
    </div>
  );
}