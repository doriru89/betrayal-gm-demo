// The demo flow, step by step, on three phones that share one room (one browser context = shared localStorage).
// Used by probe runs (screenshots) and by record.mjs (video).
export const BASE = process.env.BASE || 'http://localhost:8790/app/';
export async function openPhones(ctx) {
  const ph = {};
  for (const k of ['gm', 'hero', 'traitor']) { ph[k] = await ctx.newPage(); }
  await ph.gm.goto(BASE + '?as=gm'); await ph.gm.evaluate(() => localStorage.clear());
  for (const k of ['gm', 'hero', 'traitor']) await ph[k].goto(BASE + '?as=' + k);
  return ph;
}
const clickText = (p, sel, text) => p.locator(sel, { hasText: text }).first().click();
export const steps = {
  async seatGm({ gm }) { await gm.click('[data-role=gm]'); await gm.waitForTimeout(500); await clickText(gm, '.modal button', 'Be GM'); },
  async seatPlayer(p, char, seat) {
    await p.click('[data-role=player]'); await p.waitForTimeout(500);
    await p.click(`[data-c=${char}]`); await p.waitForTimeout(500);
    await p.click(`.spot[data-s="${seat}"]`); await p.waitForTimeout(400);
    await p.click('#jSit'); await p.waitForTimeout(400); await p.locator('.modal .yes').last().click();
  },
};
Object.assign(steps, {
  async openBook(p, side, setNumber) {
    await p.click('#bBooks'); await p.waitForTimeout(600);
    if (setNumber) { await p.click('#inc'); await p.waitForTimeout(500); }
    const yes = async () => { const m = p.locator('.modal.tconfirm .yes'); if (await m.count()) { await p.waitForTimeout(500); await m.last().click(); await p.waitForTimeout(400); } };
    await p.click(`#sideSeg [data-side=${side}]`); await p.waitForTimeout(400); await yes();
    await p.click('#open'); await p.waitForTimeout(500); await yes();
  },
});
Object.assign(steps, {
  async toTable(p) { await p.locator('#back:visible, #cardsBack:visible').first().click(); await p.waitForTimeout(600); },
  async roll(p, n) { await p.click('#bDice'); await p.waitForTimeout(700); await p.click(`[data-n="${n}"]`); },
  async searchCard(p, q, delay = 160) {
    await p.click('#bCards'); await p.waitForTimeout(600);
    await p.locator('#cardQ').pressSequentially(q, { delay });
    await p.waitForTimeout(500);
  },
  async openCard(p, name) { const d = p.locator('details', { has: p.locator('summary b', { hasText: name }) }).first(); if (!(await d.evaluate(e => e.open))) await d.locator('summary').click(); await p.waitForTimeout(500); return d; },
  async ask(p, mode, q) {
    await p.click(p.url().includes('#/table') ? '#bAsk' : '#fab'); await p.waitForTimeout(700);
    if (mode === 'table') { await p.click('#modeSeg [data-mode=table]'); await p.waitForTimeout(500); }
    await p.locator('#demoSug button', { hasText: q }).first().click();
  },
});
Object.assign(steps, {
  async closeVerdict(p) { const b = p.locator('#verdict button.ok:visible, #verdict .close:visible'); if (await b.count()) await b.first().click({ timeout: 3000 }).catch(() => {}); await p.waitForTimeout(300); },
  async closeSheet(p) { const b = p.locator('#close:visible, [data-x]:visible'); if (await b.count()) await b.first().click({ timeout: 1500 }).catch(() => {}); await p.waitForTimeout(400); },
  async take(p, name) { const d = await steps.openCard(p, name); await d.locator('[data-cact=add]').click(); await p.waitForTimeout(400); const y = p.locator('.modal .yes'); if (await y.count()) await y.last().click(); },
  async openSeat(p, n) { await p.click(`.seatb[data-seat="${n}"]`); await p.waitForTimeout(600); },
});
