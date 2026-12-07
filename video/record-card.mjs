// Records Vivian's card moment on its own: she slides down the A–Z scrubber to O, opens the Oilskin Coat and adds it to her hand.
// The room (GM + Vivian seated) is set up off camera. Writes public/hero-card.mp4, src/marks-card.json, src/taps-hero-card.json.
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { BASE, steps } from './flow.mjs';
const W = 390, H = 844;
rmSync('rec/frames/card', { recursive: true, force: true }); mkdirSync('rec/frames/card', { recursive: true });
const b = await chromium.launch({ args: ['--enable-gpu-rasterization', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'] });
const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2 });
// every press and, while pressed, every move: the cut draws the finger
await ctx.addInitScript(() => { window.__taps = []; window.__drag = [];
  addEventListener('pointerdown', e => window.__taps.push([Date.now(), e.clientX, e.clientY]), true);
  addEventListener('pointermove', e => { if (e.buttons) window.__drag.push([Date.now(), e.clientX, e.clientY]); }, true); });
const gm = await ctx.newPage(), hero = await ctx.newPage();
await gm.goto(BASE + '?as=gm'); await gm.evaluate(() => localStorage.clear());
await gm.goto(BASE + '?as=gm'); await hero.goto(BASE + '?as=hero');
await steps.seatGm({ gm }); await steps.seatPlayer(hero, 'vivian_lopez', 3);
await hero.waitForTimeout(1500); await hero.bringToFront();

const frames = [];
const cdp = await ctx.newCDPSession(hero);
cdp.on('Page.screencastFrame', async f => {
  const file = `rec/frames/card/${String(frames.length).padStart(5, '0')}.jpg`;
  writeFileSync(file, Buffer.from(f.data, 'base64')); frames.push({ file, ts: f.metadata.timestamp });
  cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
});
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 90, maxWidth: W * 2, maxHeight: H * 2, everyNthFrame: 1 });
const T = ms => new Promise(r => setTimeout(r, ms));
await T(800);
const t0 = Date.now(); const marks = {};
const mark = k => { marks[k] = (Date.now() - t0) / 1000; console.log(k, marks[k]); };

await T(600); mark('start');
await hero.click('#bCards'); await T(900); mark('cards');
// press the top of the scrubber and slide down to O, slowly enough to watch the letters pass
const spans = hero.locator('#cardAZcol span');
const boxes = await spans.evaluateAll(els => els.map(e => { const r = e.getBoundingClientRect(); return [e.dataset.l, r.x + r.width / 2, r.y + r.height / 2]; }));
const first = boxes[0], o = boxes.find(x => x[0] === 'O') || boxes[Math.floor(boxes.length * 0.6)];
await hero.mouse.move(first[1], first[2]); await hero.mouse.down(); mark('scrub');
const N = 45;
for (let i = 1; i <= N; i++) { const p = i / N, e = p * p * (3 - 2 * p); await hero.mouse.move(first[1], first[2] + (o[2] - first[2]) * e); await T(36); }
await T(500); await hero.mouse.up(); mark('scrub_end');
await T(900);
const d = await steps.openCard(hero, 'Oilskin Coat'); mark('open');
await T(1400);
await d.locator('[data-cact=add]').click(); mark('add');
await T(500); const y = hero.locator('.modal .yes'); if (await y.count()) { await y.last().click(); mark('confirm'); }
await T(2000); mark('end');

const taps = await hero.evaluate(() => window.__taps), drag = await hero.evaluate(() => window.__drag);
const rel = a => a.filter(([t]) => t >= t0).map(([t, x, y]) => [+((t - t0) / 1000).toFixed(3), Math.round(x), Math.round(y)]);
writeFileSync('src/taps-hero-card.json', JSON.stringify(rel(taps)));
writeFileSync('src/drag-hero-card.json', JSON.stringify(rel(drag)));
writeFileSync('src/marks-card.json', JSON.stringify(marks, null, 1));
await cdp.send('Page.stopScreencast'); await ctx.close(); await b.close();
// frames -> constant 30 fps H.264 on the t0 clock
const start = t0 / 1000, end = start + marks.end + 0.5;
let list = '';
for (let i = 0; i < frames.length; i++) {
  const a = Math.max(frames[i].ts, start), z = i + 1 < frames.length ? frames[i + 1].ts : end;
  if (i === 0 && frames[i].ts > start) list += `file '${frames[i].file.replace('rec/', '')}'\nduration ${(frames[i].ts - start).toFixed(4)}\n`;
  if (z <= start) continue;
  list += `file '${frames[i].file.replace('rec/', '')}'\nduration ${(z - a).toFixed(4)}\n`;
}
list += `file '${frames[frames.length - 1].file.replace('rec/', '')}'\n`;
writeFileSync('rec/card.txt', list);
execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', 'rec/card.txt', '-vf', 'fps=30,format=yuv420p', '-c:v', 'libx264', '-crf', '14', '-preset', 'slow', 'public/hero-card.mp4']);
console.log('card', frames.length, 'frames');
