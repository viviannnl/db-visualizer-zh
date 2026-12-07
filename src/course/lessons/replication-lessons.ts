/**
 * 模块五：复制（3 课）
 */

import { Cluster } from "../../engine/replication/cluster.js";
import { makeCourse } from "../build.js";
import type { Course } from "../frame.js";
import { clusterScreen } from "../views.js";

export function masterReplicaLesson(): Course {
  return makeCourse(
    {
      id: "replication.master-replica",
      module: "复制",
      title: "主节点与从节点",
      question: "一份数据怎么变成三份？",
      pseudocode: [
        "客户端写主节点",
        "主节点记进自己的日志",
        "异步：先答复客户端",
        "再慢慢发给从节点",
        "同步：等一个从节点确认",
        "确认后才答复客户端",
      ],
    },
    (rec) => {
      const cluster = new Cluster();

      rec.add(
        clusterScreen({ cluster, mode: "async", client: { waiting: false, lastValue: null } }),
        "一个主节点、两个从节点，每条写入按顺序记进各自的日志。先演异步。",
        0,
      );

      cluster.write(10, "async");
      rec.add(
        clusterScreen({ cluster, mode: "async", client: { waiting: false, lastValue: 10 }, states: { "主节点": "done" } }),
        "客户端写 10，主节点记进日志，就立刻答复了客户端。这时两个从节点还是空的。",
        2,
      );

      cluster.propagate("从节点 1");
      rec.add(
        clusterScreen({ cluster, mode: "async", client: { waiting: false, lastValue: 10 }, states: { "从节点 1": "reading" } }),
        "主节点把这条发给从节点 1。它的日志现在是主节点日志的开头一段，延迟 0。",
        3,
      );

      cluster.propagate("从节点 2");
      rec.add(
        clusterScreen({ cluster, mode: "async", client: { waiting: false, lastValue: 10 }, states: { "从节点 2": "reading" } }),
        "再发给从节点 2。三份数据这才齐了。",
        3,
      );

      cluster.write(20, "sync");
      rec.add(
        clusterScreen({ cluster, mode: "sync", client: { waiting: true, lastValue: 20 }, states: { "主节点": "writing" } }),
        "这次改成同步：主节点记下 20，但先不答复，等从节点确认。",
        4,
      );

      rec.add(
        clusterScreen({ cluster, mode: "sync", client: { waiting: true, lastValue: 20 }, states: { "从节点 1": "done" } }),
        "从节点 1 收到了这条。至少有一个从节点确认，主节点才答复客户端。",
        5,
      );

      rec.add(
        clusterScreen({ cluster, mode: "sync", client: { waiting: false, lastValue: 20 } }),
        "答复发出。异步先答复后复制，同步先复制后答复，差别就在这里。",
        5,
      );
    },
  );
}

export function replicationLagLesson(): Course {
  return makeCourse(
    {
      id: "replication.lag",
      module: "复制",
      title: "复制延迟",
      question: "为什么我刚写的数据读不到？",
      pseudocode: [
        "主节点写入新值",
        "客户端立刻去从节点读",
        "从节点还没收到这条",
        "读到的是旧值",
        "等日志追上来",
        "再读就是新值",
      ],
    },
    (rec) => {
      const cluster = new Cluster();
      for (const value of [100, 150, 200]) cluster.write(value, "async");
      cluster.catchUp("从节点 1");
      cluster.catchUp("从节点 2");

      rec.add(
        clusterScreen({ cluster, mode: "async", client: { waiting: false, lastValue: 200 } }),
        "三个节点都有 3 条日志，完全一致，这时候随便从哪个节点读都是 200。",
        0,
      );

      cluster.write(250, "async");
      cluster.propagate("从节点 1");
      rec.add(
        clusterScreen({ cluster, mode: "async", client: { waiting: false, lastValue: 250 } }),
        "主节点写入 250，立刻答复了客户端。从节点 1 跟上了，从节点 2 还停在 200，落后 1 条。",
        0,
      );

      rec.add(
        clusterScreen({
          cluster,
          mode: "async",
          client: { waiting: false, lastValue: 250 },
          states: { "从节点 2": "reading" },
        }),
        "客户端一收到答复就去从节点 2 读，读到 200——它要的 250 还没到这儿。",
        3,
      );

      rec.add(
        clusterScreen({
          cluster,
          mode: "async",
          client: { waiting: false, lastValue: 250 },
          states: { "从节点 2": "writing" },
        }),
        "这不是数据错了，是从节点 2 的日志本来就只有 3 条，第 4 条还在路上。",
        2,
      );

      cluster.propagate("从节点 2");
      rec.add(
        clusterScreen({
          cluster,
          mode: "async",
          client: { waiting: false, lastValue: 250 },
          states: { "从节点 2": "done" },
        }),
        "主节点把 250 补发过去，从节点 2 的日志追平了，延迟变成 0。",
        4,
      );

      rec.add(
        clusterScreen({
          cluster,
          mode: "async",
          client: { waiting: false, lastValue: 250 },
          states: { "从节点 2": "reading" },
        }),
        "现在再读，读到 250 了。要读刚写完的数据，得去主节点读，或者等从节点追上。",
        5,
      );
    },
  );
}

export function failoverLesson(): Course {
  return makeCourse(
    {
      id: "replication.failover",
      module: "复制",
      title: "故障切换",
      question: "主节点挂了会丢数据吗？",
      pseudocode: [
        "主节点有 5 条日志",
        "从节点分别是 4 条和 3 条",
        "主节点挂掉",
        "日志最长的从节点当选",
        "第 5 条没人有，丢了",
        "同步复制时不会丢",
      ],
    },
    (rec) => {
      const cluster = new Cluster();
      for (const value of [1, 2, 3, 4, 5]) cluster.write(value, "async");
      for (let i = 0; i < 4; i += 1) cluster.propagate("从节点 1");
      for (let i = 0; i < 3; i += 1) cluster.propagate("从节点 2");

      rec.add(
        clusterScreen({ cluster, mode: "async", client: { waiting: false, lastValue: 5 } }),
        "主节点有 5 条日志，从节点 1 有 4 条，从节点 2 有 3 条。",
        0,
      );

      rec.add(
        clusterScreen({ cluster, mode: "async", client: { waiting: false, lastValue: 5 }, states: { "主节点": "writing" } }),
        "第 5 条只有主节点自己有，而且它已经答复过客户端了。",
        1,
      );

      cluster.killMaster();
      rec.add(
        clusterScreen({ cluster, mode: "async", client: { waiting: false, lastValue: 5 }, states: { "主节点": "writing" } }),
        "主节点挂了。它自己的第 5 条发不出去了，两个从节点谁都没有这条。",
        2,
      );

      const result = cluster.failover();
      rec.add(
        clusterScreen({
          cluster,
          mode: "async",
          client: { waiting: false, lastValue: 5 },
          lost: result.lost,
          states: { "从节点 1": "done" },
        }),
        "从节点 1 日志最长，当选新的主节点。它只有 4 条。",
        3,
      );

      rec.add(
        clusterScreen({ cluster, mode: "async", client: { waiting: false, lastValue: 5 }, lost: result.lost }),
        "第 5 条没人有，就此丢失。客户端以为写成功了，实际上没了。",
        4,
      );

      rec.add(
        clusterScreen({ cluster, mode: "async", client: { waiting: false, lastValue: 5 }, lost: result.lost }),
        "丢几条可以算：旧主节点 5 条减新主节点 4 条，一条。",
        4,
      );

      const safe = new Cluster();
      safe.write(1, "sync");
      safe.write(2, "sync");
      safe.killMaster();
      const safeResult = safe.failover();
      rec.add(
        clusterScreen({ cluster: safe, mode: "sync", client: { waiting: false, lastValue: 2 }, lost: safeResult.lost }),
        "换成同步复制：每条都等从节点确认过才答复，主节点挂掉后一条也没丢。",
        5,
      );
    },
  );
}
