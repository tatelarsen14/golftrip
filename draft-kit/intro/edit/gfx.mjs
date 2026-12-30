import { createRequire } from 'module';
const require = createRequire('/opt/node22/lib/node_modules/');
const { chromium } = require('playwright');
const S = process.argv[2];
const L = new URL('logo-1024.png', import.meta.url).pathname; // the Buckle Up logo
const items = {
  brody: ['Brody', 'Buckle Up CEO'],
  garrett: ['Garrett', 'Pebble Beach · Torrey Pines'],
  mike: ['Mike', '1.2 handicap · lowest in the field'],
  dm: ['DM', 'Hole-in-one · Bountiful Ridge #5'],
  jonah: ['Jonah', '92 rounds last year'],
  josh: ['Josh', 'Buckle Up Cup 2027'],
  tate: ['Tate', 'Buckle Up Cup debut'],
  jppearce: ['JP Pearce', '6 birdies · Buckle Up record'],
  'c-sand-hollow': ['Sand Hollow', 'Friday · Jan 15'],
  'c-dixie-red-hills': ['Dixie Red Hills', 'Saturday · Jan 16'],
  'c-sky-mountain': ['Sky Mountain', 'Sunday · Jan 17'],
  'c-copper-rock': ['Copper Rock', 'Monday · Jan 18'],
};
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
await p.goto(`file://${S}/gfx.html`); await p.evaluate(() => document.fonts.ready);
for (const [k, [n, s]] of Object.entries(items)) {
  await p.evaluate(([n, s, L]) => { document.getElementById('root').innerHTML = `<div class="lt"><div class="acc"></div><div class="box"><div class="n">${n}</div><div class="s">${s}</div></div></div><img class="bug" src="file://${L}">`; }, [n, s, L]);
  await p.waitForTimeout(150); await p.screenshot({ path: `${S}/lt-${k}.png`, omitBackground: true });
}
await p.evaluate((L) => { document.getElementById('root').innerHTML = `<div class="title"><img class="logo" src="file://${L}"><div class="k">BUCKLE UP CUP 2027</div><div class="t">THE BUCKLE UP DRAFT</div><div class="rule"></div><div class="d">ST. GEORGE, UTAH · JANUARY 15–18</div></div>`; }, L);
await p.waitForTimeout(200); await p.screenshot({ path: `${S}/title.png` });
await b.close(); console.log('ok');
