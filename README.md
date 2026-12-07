# 数据库演示台（Database Visualizer 中文版）

一步一步看数据库是怎么工作的。18 节给学生的短课，每一课都是一段模拟出来的机制，
可以播放、暂停、单步、拖动，屏幕下面有一句话说明刚才发生了什么、为什么。

![插入与分裂](shots/lessons/index.insert.png)

| 模块 | 课 |
|---|---|
| 01 索引 | B+ 树查找 · 插入与分裂 · 范围扫描 |
| 02 查询 | 嵌套循环连接 · 哈希连接 · 复合索引 · 覆盖索引 |
| 03 事务 | 丢失更新 · 加锁 · 死锁 · 多版本快照（MVCC） · 隔离级别 |
| 04 恢复 | 预写日志 · 崩溃 · 重做与撤销 |
| 05 复制 | 主节点与从节点 · 复制延迟 · 故障切换 |

所有机制都在浏览器里模拟，不连接真实数据库，没有后端。

## 怎么做出来的

分两段做：先只写逻辑和测试，再用 [creamy-crt](https://github.com/viviannnl/creamy-crt)
的外观把每一帧画出来。

- `src/engine/`：B+ 树、连接与索引扫描、锁与多版本、预写日志与恢复、主从复制。
- `src/course/`：18 课，每课调用引擎，录成一串帧（数据、旁白、高亮的伪代码行）。
- `components/`、`app/`、`styles/`：网页。画面只由当前这一帧决定，不重算逻辑。
- `tests/`：验收条件，例如「在脚本任何一步崩溃再恢复，结果都等于只执行已提交的事务」。
- `docs/`：交接文档、设计说明、交付说明。`shots/` 是自查用的浏览器截图。

## 运行

```bash
npm install
npm run dev          # 打开 http://localhost:3000
npm test             # 全部测试
npm run lesson       # 在终端里列出课程
npm run lesson -- txn.isolation   # 在终端里逐帧读一课
```

Next.js 15、TypeScript、普通 CSS。英文版：<https://github.com/viviannnl/db-visualizer>。
