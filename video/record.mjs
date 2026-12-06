// Records the three phones (GM, hero, traitor) playing the demo flow, all in one browser context so they share
// the room. Writes rec/{gm,hero,traitor}.webm and rec/marks.json (seconds from the recording start per step).
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { BASE, steps } from './flow.mjs';
const W = 390, H = 844;
const ONLY = process.argv[2];   // capture just this phone (it is brought to the front); run once per phone
mkdirSync('rec', { recursive: true }); rmSync(`rec/frames/${process.argv[2]}`, { recursive: true, force: true });
const b = await chromium.launch({ args: ['--enable-gpu-rasterization', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows'] });
// clear the room first, outside the recording
{ const c = await b.newContext(); const p = await c.newPage(); await p.goto(BASE + '?as=gm'); await p.evaluate(() => { localStorage.clear(); localStorage.setItem('demo.dice', '2,1,2,0'); }); await c.storageState({ path: 'rec/empty.json' }); await c.close(); }
const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, storageState: 'rec/empty.json'});
// every tap, so the cut can draw a ring where the finger landed
await ctx.addInitScript(() => { window.__taps = []; addEventListener('pointerdown', e => window.__taps.push([Date.now(), e.clientX, e.clientY]), true); });
const ph = {};
const frames = { gm: [], hero: [], traitor: [] };
for (const k of ['gm', 'hero', 'traitor']) {
  ph[k] = await ctx.newPage();
  if (k !== ONLY) continue;
  mkdirSync(`rec/frames/${k}`, { recursive: true });
  const cdp = await ctx.newCDPSession(ph[k]);
  cdp.on('Page.screencastFrame', async f => {
    const n = frames[k].length, file = `rec/frames/${k}/${String(n).padStart(5, '0')}.jpg`;
    writeFileSync(file, Buffer.from(f.data, 'base64'));
    frames[k].push({ file, ts: f.metadata.timestamp });
    cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 90, maxWidth: W * 2, maxHeight: H * 2, everyNthFrame: 1 });
}
const t0 = Date.now(); const marks = {};
const mark = k => { marks[k] = (Date.now() - t0) / 1000; console.log(k, marks[k]); };
const T = ms => new Promise(r => setTimeout(r, ms));
const smooth = (p, y) => p.evaluate(y => window.scrollTo({ top: y, behavior: 'smooth' }), y);
await Promise.all(['gm', 'hero', 'traitor'].map(k => ph[k].goto(BASE + '?as=' + k)));
await ph[ONLY].bringToFront();
await T(2500);

mark('seat');
// the hero's pick is the slow part of the cut: the list glides past, then Vivian, then the seat
const heroSeat = async () => {
  const p = ph.hero;
  await T(500); await p.click('[data-role=player]'); await p.waitForTimeout(600);
  await p.evaluate(() => window.scrollTo({ top: 520, behavior: 'smooth' })); await T(1000);
  await p.locator('[data-c=vivian_lopez]').evaluate(e => e.scrollIntoView({ behavior: 'smooth', block: 'center' })); await T(700);
  await p.click('[data-c=vivian_lopez]'); await p.waitForTimeout(700);
  await p.click('.spot[data-s="3"]'); await p.waitForTimeout(500);
  await p.click('#jSit'); await p.waitForTimeout(500); await p.locator('.modal .yes').last().click();
  await T(900); mark('seated');
};
await Promise.all([ steps.seatGm(ph), heroSeat(),
  (async () => { await T(1100); await steps.seatPlayer(ph.traitor, 'professor_longfellow', 6); })() ]);
await T(1200);

mark('haunt');
await steps.openBook(ph.hero, 'hero', true);
await T(400);
await steps.openBook(ph.traitor, 'traitor', false);
await T(900);
mark('book_open');
await T(1300);
await Promise.all([smooth(ph.hero, 300), smooth(ph.traitor, 330)]);
await T(2200);
mark('book_end');
await Promise.all([steps.toTable(ph.hero), steps.toTable(ph.traitor)]);
await T(900);

mark('dice');
await steps.roll(ph.hero, 4);
mark('dice_thrown');
await ph.hero.waitForSelector('.dthrow.landed', { timeout: 9000 }).catch(() => {});
mark('dice_land');
await T(1900);
mark('dice_end');
for (const k in ph) await ph[k].mouse.click(W / 2, H * 0.6);   // "tap to close" the dice
await T(700);

mark('traitor_card');
await steps.searchCard(ph.traitor, 'wet');
await steps.openCard(ph.traitor, 'Wet Rope');
await T(1200);
mark('traitor_ask');
await steps.ask(ph.traitor, 'private', 'Wet Rope');
await T(7800);
mark('traitor_ask_end');
await steps.closeSheet(ph.traitor);
await steps.toTable(ph.traitor);
await T(600);

mark('search');
await steps.searchCard(ph.hero, 'oc', 450);
await T(700);
await steps.openCard(ph.hero, 'Oilskin Coat');
await T(900);
mark('take');
await steps.take(ph.hero, 'Oilskin Coat');
await T(2200);
mark('take_end');
await steps.toTable(ph.hero);
await T(600);

mark('peek');
await steps.openSeat(ph.traitor, 3);
await T(800);
await ph.traitor.evaluate(() => { const s = document.querySelector('#tSheet .sb, #tSheet'); if (s) s.scrollTo({ top: 400, behavior: 'smooth' }); });
await T(2600);
mark('peek_end');
await steps.closeSheet(ph.traitor);
await T(800);

mark('ruling');
await steps.ask(ph.hero, 'table', 'pulled me');
const stamp = txt => ph.gm.waitForFunction(t => { const v = document.querySelector('#verdict'); return v && !v.classList.contains('hidden') && v.querySelector('.stamp')?.textContent === t; }, txt, { timeout: 20000 }).catch(() => {});
await stamp('Silence!'); mark('silence');
await stamp('Ruling!'); mark('verdict');
await T(7000);
mark('end');

const taps = await ph[ONLY].evaluate(() => window.__taps);
writeFileSync(`rec/taps-${ONLY}.json`, JSON.stringify(taps.map(([t, x, y]) => [+((t - t0) / 1000).toFixed(3), Math.round(x), Math.round(y)])));
await ctx.close(); await b.close();
// frames -> constant 30 fps H.264, every phone on the same clock (t0)
const start = t0 / 1000, end = start + marks.end + 0.5;
for (const k of [ONLY]) {
  const fr = frames[k];
  let list = '';
  for (let i = 0; i < fr.length; i++) {
    const a = Math.max(fr[i].ts, start), z = i + 1 < fr.length ? fr[i + 1].ts : end;
    if (i === 0 && fr[i].ts > start) list += `file '${fr[i].file.replace('rec/', '')}'\nduration ${(fr[i].ts - start).toFixed(4)}\n`;
    if (z <= start) continue;
    list += `file '${fr[i].file.replace('rec/', '')}'\nduration ${(z - a).toFixed(4)}\n`;
  }
  list += `file '${fr[fr.length - 1].file.replace('rec/', '')}'\n`;
  writeFileSync(`rec/${k}.txt`, list);
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', `rec/${k}.txt`, '-vf', 'fps=30,format=yuv420p', '-c:v', 'libx264', '-crf', '14', '-preset', 'slow', `rec/${k}.mp4`]);
  console.log(k, fr.length, 'frames');
}
writeFileSync(`rec/marks-${ONLY}.json`, JSON.stringify(marks, null, 1));
