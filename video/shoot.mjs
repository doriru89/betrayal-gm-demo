import { chromium } from 'playwright';
const b = await chromium.launch();
for (const [name, vp, url] of [['desktop', { width: 1440, height: 900 }, '/'], ['mobile', { width: 390, height: 844 }, '/'], ['play-desktop', { width: 1440, height: 900 }, '/play.html']]) {
  const c = await b.newContext({ viewport: vp, deviceScaleFactor: 1 });
  const p = await c.newPage(); await p.goto('http://localhost:8790' + url); await p.waitForTimeout(2500);
  await p.screenshot({ path: `shots/review/${name}-fold.png` });
  await p.screenshot({ path: `shots/review/${name}-full.png`, fullPage: true });
  await c.close();
}
await b.close();
