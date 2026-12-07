import { chromium } from 'playwright';
const ids = ['index.search','index.insert','index.range','query.nested-loop','query.hash-join','query.composite-index','query.covering-index','txn.lost-update','txn.locking','txn.deadlock','txn.mvcc','txn.isolation','recovery.wal','recovery.crash','recovery.redo-undo','replication.master-replica','replication.lag','replication.failover'];
const b = await chromium.launch();
const W = Number(process.argv[2] || 1024), H = Number(process.argv[3] || 700);
const p = await (await b.newContext({ viewport: { width: W, height: H } })).newPage();
for (const id of ids) {
  await p.goto(`http://localhost:4173/lesson/${id}/`, { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(1700);
  const total = await p.evaluate(() => Number(/(\d+)/.exec(document.querySelector('.frame-total')?.textContent||'0')?.[1]||0));
  const bad = [];
  for (let i = 1; i < total; i++) {
    await p.keyboard.press('ArrowRight');
    await p.waitForTimeout(25);
    const r = await p.evaluate(() => {
      const out = [];
      const g = document.querySelector('.stage-glass');
      const gr = g.getBoundingClientRect();
      for (const el of g.querySelectorAll('*')) {
        const b = el.getBoundingClientRect();
        if (b.width === 0 || b.height === 0) continue;
        if (b.bottom > gr.bottom + 1 || b.right > gr.right + 1) out.push(el.className);
      }
      return out.slice(0, 3);
    });
    if (r.length) bad.push([i, r]);
  }
  const page = await p.evaluate(() => [document.documentElement.scrollHeight, document.documentElement.scrollWidth]);
  console.log(id, 'over', JSON.stringify(bad.slice(0,2)), 'page', page);
}
await b.close();
