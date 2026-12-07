import { describe, expect, it } from "vitest";

import { Cluster } from "../src/engine/replication/cluster.js";

describe("第 1 条：从节点的日志永远是主节点日志的开头一段", () => {
  it("写入、传播、追赶、切换，每一步之后都成立", () => {
    const cluster = new Cluster();

    for (const value of [1, 2, 3, 4, 5]) cluster.write(value, "async");
    expect(cluster.prefixViolations()).toEqual([]);

    cluster.propagate("从节点 1");
    expect(cluster.prefixViolations()).toEqual([]);

    cluster.propagate("从节点 2");
    cluster.propagate("从节点 2");
    expect(cluster.prefixViolations()).toEqual([]);

    cluster.write(6, "sync");
    expect(cluster.prefixViolations()).toEqual([]);

    cluster.catchUp("从节点 2");
    expect(cluster.prefixViolations()).toEqual([]);
  });
});

describe("第 2 条：延迟永远不小于 0", () => {
  it("等于主节点条数减从节点条数，且非负", () => {
    const cluster = new Cluster();
    for (const value of [10, 20, 30]) cluster.write(value, "async");

    const masterCount = cluster.view("主节点").entries.length;
    for (const id of ["从节点 1", "从节点 2"]) {
      const view = cluster.view(id);
      expect(view.lag).toBeGreaterThanOrEqual(0);
      expect(view.lag).toBe(masterCount - view.entries.length);
    }

    // 一次传播补一条，所以补三条要传三次
    for (let i = 0; i < 3; i += 1) cluster.propagate("从节点 1");
    expect(cluster.view("从节点 1").lag).toBe(0);
    expect(cluster.view("从节点 2").lag).toBe(3);
    expect(cluster.view("主节点").lag).toBe(0);
  });
});

describe("第 3 条：同步写，答复时至少一个从节点已有", () => {
  it("两个从节点里总有一个同步收到", () => {
    const cluster = new Cluster();
    for (const value of [1, 2, 3]) {
      cluster.write(value, "sync");
      const haveIt = cluster.replicas().filter((node) => cluster.read(node.id) === value);
      expect(haveIt.length).toBeGreaterThanOrEqual(1);
    }
  });
});

describe("第 4 条：异步写，答复时可以从节点一条都没有", () => {
  it("刚答复完那一刻，两个从节点都没有这条", () => {
    const cluster = new Cluster();
    cluster.write(99, "async");

    expect(cluster.read("主节点")).toBe(99);
    expect(cluster.read("从节点 1")).toBeNull();
    expect(cluster.read("从节点 2")).toBeNull();
  });
});

describe("第 5 条：从落后的从节点读到旧值，追上之后读到新值", () => {
  it("先读到 100，追平后读到 200", () => {
    const cluster = new Cluster();
    cluster.write(100, "async");
    cluster.propagate("从节点 2");
    cluster.write(200, "async");

    expect(cluster.read("从节点 2")).toBe(100);
    cluster.catchUp("从节点 2");
    expect(cluster.read("从节点 2")).toBe(200);
  });
});

describe("第 6 条：故障切换选出日志最长的从节点", () => {
  it("4 条和 3 条之间，选 4 条的", () => {
    const cluster = new Cluster();
    for (const value of [1, 2, 3, 4, 5]) cluster.write(value, "async");
    for (let i = 0; i < 4; i += 1) cluster.propagate("从节点 1");
    for (let i = 0; i < 3; i += 1) cluster.propagate("从节点 2");

    const result = cluster.failover();
    expect(result.newMaster).toBe("从节点 1");
    expect(cluster.view("从节点 1").role).toBe("master");

    const masters = cluster.nodeIds().filter((id) => cluster.view(id).role === "master");
    expect(masters).toEqual(["从节点 1"]);
  });
});

describe("第 7 条：异步切换会丢，同步切换不丢", () => {
  it("异步：丢 1 条，等于旧主 5 条减新主 4 条", () => {
    const cluster = new Cluster();
    for (const value of [1, 2, 3, 4, 5]) cluster.write(value, "async");
    for (let i = 0; i < 4; i += 1) cluster.propagate("从节点 1");
    for (let i = 0; i < 3; i += 1) cluster.propagate("从节点 2");

    const oldMasterCount = cluster.view("主节点").entries.length;
    const result = cluster.failover();
    expect(result.lost).toBe(1);
    expect(result.lost).toBe(oldMasterCount - 4);
    expect(cluster.read("从节点 1")).toBe(4);
  });

  it("同步：丢 0 条", () => {
    const cluster = new Cluster();
    for (const value of [1, 2, 3]) cluster.write(value, "sync");

    const result = cluster.failover();
    expect(result.lost).toBe(0);
    expect(cluster.read(result.newMaster)).toBe(3);
  });
});