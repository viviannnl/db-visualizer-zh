import { chromium } from 'playwright';

const BASE = 'http://localhost:4173';
const EXPECT = {
  'index.search': 19, 'index.insert': 31, 'index.range': 13,
  'query.nested-loop': 26, 'query.hash-join': 12, 'query.composite-index': 8, 'query.covering-index': 7,
  'txn.lost-update': 7, 'txn.locking': 9, 'txn.deadlock': 10, 'txn.mvcc': 7, 'txn.isolation': 14,
  'recovery.wal': 8, 'recovery.crash': 8, 'recovery.redo-undo': 7,
  'replication.master-replica': 7, 'replication.lag': 6, 'replication.failover': 7,
};

const out = [];
const ok = (name, pass, extra = '') => out.push(`${pass ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`);

const browser = await chromium.launch();

// ---------- 1. 18 课逐帧走完，检查裁切与旁白 ----------
{
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('response', (r) => { if (r.status() === 404) errors.push('404 ' + r.url()); });

  for (const [id, total] of Object.entries(EXPECT)) {
    await page.goto(`${BASE}/lesson/${id}/`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.stage-picture');
    await page.waitForTimeout(900);
    await page.locator('body').click({ position: { x: 4, y: 4 } });

    let frames = 1;
    let clipped = 0;
    let emptyNarration = 0;
    let worst = 0;

    for (let guard = 0; guard < 60; guard++) {
      const state = await page.evaluate(() => {
        const glass = document.querySelector('.stage-glass').getBoundingClientRect();
        const pic = document.querySelector('.stage-picture');
        const inScroller = (el) => {
          for (let n = el.parentElement; n && n !== pic.parentElement; n = n.parentElement) {
            const o = getComputedStyle(n).overflowY;
            if (o === 'auto' || o === 'scroll' || o === 'hidden') return true;
          }
          return false;
        };
        let overflow = 0;
        for (const el of pic.querySelectorAll('*')) {
          const r = el.getBoundingClientRect();
          if (r.height === 0 || r.width === 0) continue;
          if (getComputedStyle(el).position === 'absolute') continue;
          if (inScroller(el)) continue;
          overflow = Math.max(overflow, Math.round(r.bottom - glass.bottom));
        }
        const now = document.querySelector('.frame-now')?.textContent ?? '0';
        const nar = document.querySelector('.narration-text')?.textContent ?? '';
        return { overflow, index: Number(now), nar: nar.trim() };
      });
      if (state.overflow > 1) { clipped++; worst = Math.max(worst, state.overflow); }
      if (state.nar.length === 0) emptyNarration++;

      if (state.index >= total) break;
      const before = state.index;
      await page.keyboard.press('ArrowRight');
      await page.waitForTimeout(45);
      const after = await page.evaluate(() => Number(document.querySelector('.frame-now')?.textContent ?? '0'));
      if (after === before) break;
      frames = after;
    }

    ok(`走完 ${id}`, frames === total && clipped === 0 && emptyNarration === 0,
      `帧 ${frames}/${total}${clipped ? ` 裁切 ${clipped} 帧(最差 ${worst}px)` : ''}${emptyNarration ? ` 空旁白 ${emptyNarration}` : ''}`);
  }

  ok('18 课没有脚本错误', errors.length === 0, errors.slice(0, 3).join(' | '));
  await page.close();
}

// ---------- 2. 开机、换台、余辉、减少动态效果 ----------
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/lesson/index.search/`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.crt-boot', { timeout: 3000 }).catch(() => {});
  const bootVisible = await page.evaluate(() => {
    const b = document.querySelector('.crt-boot');
    return !!b && getComputedStyle(b).display !== 'none' && getComputedStyle(b).opacity !== '0';
  });
  ok('首次进入播开机', bootVisible);
  await page.waitForTimeout(2600);
  const bootGone = await page.evaluate(() => {
    const b = document.querySelector('.crt-boot');
    return !b || getComputedStyle(b).display === 'none' || getComputedStyle(b).opacity === '0' || b.classList.contains('is-done');
  });
  ok('开机层会自己退场', bootGone);

  // 换课：点轨道上的另一课，应该出现换台层
  await page.locator('.lesson-key', { hasText: '插入与分裂' }).click();
  await page.waitForTimeout(160);
  const channelOn = await page.evaluate(() => {
    const c = document.querySelector('.crt-channel');
    return !!c && getComputedStyle(c).display !== 'none';
  });
  ok('换课时播换台', channelOn);
  await page.waitForTimeout(2200);

  // 余辉：单步时出现，播放/拖动不出现
  await page.locator('body').click({ position: { x: 4, y: 4 } });
  let veilSteps = 0;
  let veilMax = 0;
  let veilResidual = 0;
  for (let i = 0; i < 6; i += 1) {
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(120);
    const n = await page.locator('.cool-veil').count();
    if (n > 0) veilSteps += 1;
    veilMax = Math.max(veilMax, n);
    await page.waitForTimeout(1100);
    veilResidual = Math.max(veilResidual, await page.locator('.cool-veil').count());
  }
  ok(
    '单步留余辉并会退',
    veilSteps > 0 && veilResidual === 0,
    `6 步里 ${veilSteps} 步出现，最多 ${veilMax} 个，1.1s 后剩 ${veilResidual} 个`,
  );

  // 拖动：跳到很远的帧，不应出现余辉
  await page.evaluate(() => {
    const input = document.querySelector('.scrubber-input');
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(input, '20');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.waitForTimeout(120);
  const veilAfterScrub = await page.locator('.cool-veil').count();
  ok('拖动不留余辉', veilAfterScrub === 0, `拖动后 ${veilAfterScrub} 个`);

  // 空格播放
  const before = await page.evaluate(() => Number(document.querySelector('.frame-now').textContent));
  await page.keyboard.press('Space');
  await page.waitForTimeout(1900);
  const after = await page.evaluate(() => Number(document.querySelector('.frame-now').textContent));
  await page.keyboard.press('Space');
  ok('空格能播放', after > before, `${before} → ${after}`);
  await ctx.close();
}

// ---------- 3. 学完记住 ----------
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/lesson/query.covering-index/`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.stage-picture');
  await page.waitForTimeout(800);
  await page.locator('body').click({ position: { x: 4, y: 4 } });
  for (let i = 0; i < 10; i++) { await page.keyboard.press('ArrowRight'); await page.waitForTimeout(60); }
  const stored = await page.evaluate(() => window.localStorage.getItem('db18.progress.v1'));
  const shown = await page.evaluate(() => document.querySelector('.progress-count')?.textContent?.trim() ?? '');
  ok('学完写进 localStorage', (stored ?? '').includes('query.covering-index'), `键值 ${stored}`);
  ok('顶栏进度跟着变', shown.includes('1'), `显示 ${shown}`);

  await page.goto(`${BASE}/lesson/index.search/`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.progress-count');
  await page.waitForTimeout(600);
  const after = await page.evaluate(() => document.querySelector('.progress-count')?.textContent?.trim() ?? '');
  ok('重新打开还记得', after.includes('1'), `显示 ${after}`);
  await ctx.close();
}

// ---------- 4. 减少动态效果 ----------
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/lesson/index.search/`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(400);
  const state = await page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    return {
      boot: q('.crt-boot') ? getComputedStyle(q('.crt-boot')).display : 'none',
      channel: q('.crt-channel') ? getComputedStyle(q('.crt-channel')).display : 'none',
      frameVisible: !!q('.stage-picture') && getComputedStyle(q('.stage-picture')).opacity !== '0',
    };
  });
  ok('减少动态效果：开机层不显示', state.boot === 'none', `display=${state.boot}`);
  ok('减少动态效果：内容直接可见', state.frameVisible);
  await ctx.close();
}

// ---------- 5. 手机宽度：不横向滚动、玻璃随内容 ----------
{
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  for (const id of ['index.search', 'txn.isolation', 'recovery.crash', 'replication.failover', 'query.hash-join', 'query.composite-index']) {
    await page.goto(`${BASE}/lesson/${id}/`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.stage-glass');
    await page.waitForTimeout(700);
    const m = await page.evaluate(() => {
      const glass = document.querySelector('.stage-glass').getBoundingClientRect();
      const pic = document.querySelector('.stage-picture');
      const inScroller = (el) => {
        for (let n = el.parentElement; n && n !== pic.parentElement; n = n.parentElement) {
          const o = getComputedStyle(n).overflowY;
          if (o === 'auto' || o === 'scroll' || o === 'hidden') return true;
        }
        return false;
      };
      let overflow = 0;
      for (const el of pic.querySelectorAll('*')) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || getComputedStyle(el).position === 'absolute') continue;
        if (inScroller(el)) continue;
        overflow = Math.max(overflow, Math.round(r.bottom - glass.bottom));
      }
      return {
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
        overflow,
      };
    });
    ok(`手机 ${id}`, m.scrollW <= m.innerW && m.overflow <= 1, `横向 ${m.scrollW}/${m.innerW} 玻璃溢出 ${m.overflow}px`);
  }
  await page.close();
}

await browser.close();
console.log(out.join('\n'));
const fails = out.filter((l) => l.startsWith('FAIL')).length;
console.log(`\n${out.length - fails}/${out.length} 通过`);