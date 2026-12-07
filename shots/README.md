# 截图索引

自查用的真实浏览器截图，全部由 Playwright 驱动本机 Chromium 拍下，没有合成图。

- `desktop-1440-first.png` — 1440×900 首次打开的整页（含开机层）
- `size-1920x1080.png` / `size-1440x900.png` / `size-1024x700.png` / `size-390x844.png` — 四种尺寸整页
- `screen-btree.png` `screen-join.png` `screen-index.png` `screen-txn.png` `screen-wal.png` `screen-cluster.png` — 六种画面各一张
- `lessons/<课程 id>.png` — 18 课各一张 1440×900 中段帧
- `lessons/1024-*.png` — 矮窗口下的三课
- `walk/<课程 id>-01.png` 与 `walk/<课程 id>-末帧.png` — 六种画面各一课的首帧与末帧（从第一帧按方向键走到最后一帧）
- `phone/` — 手机 390×844 下各课整页
- `boot-300.png` `boot-760.png` `boot-1400.png` — 开机动画三个时刻
- `motion-channel.png` — 换台层
- `motion-boot.png` — 开机完成后的样子
- `crop-*.png` — 局部放大（伪代码高亮、事务卡、计数器等）
- `tree-1920.png` `tree-1440.png` `tree-390.png` — B+ 树在不同尺寸下的键格排布