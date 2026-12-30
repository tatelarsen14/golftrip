import fs from 'fs';
import { createRequire } from 'module';
const require = createRequire('/opt/node22/lib/node_modules/');
const { chromium } = require('playwright');
const S = process.argv[2], F = process.argv[3];
const L = new URL('logo-1024.png', import.meta.url).pathname; // the Buckle Up logo
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
fs.writeFileSync(`${S}/stinger.html`, `<html><head><style>
@font-face { font-family: Oswald; font-weight: 700; src: url(file://${F}/fontsource-oswald/files/oswald-latin-700-normal.woff2); }
@font-face { font-family: Inter; font-weight: 800; src: url(file://${F}/fontsource-inter/files/inter-latin-800-normal.woff2); }
html,body{margin:0;background:transparent}
.bug{position:absolute;right:34px;top:26px;width:92px;height:92px;filter:drop-shadow(0 3px 10px rgba(0,0,0,.5))}
.panel{position:absolute;left:0;top:0;width:2600px;height:720px;clip-path:polygon(300px 0,2600px 0,2300px 720px,0 720px);background:linear-gradient(100deg,#0b2416,#16402b 50%,#0b2416)}
.edge{position:absolute;top:0;width:2640px;height:720px}
.e1{clip-path:polygon(270px 0,300px 0,0 720px,-30px 720px);background:#c9a646}
.e2{clip-path:polygon(2600px 0,2630px 0,2330px 720px,2300px 720px);background:#c9a646}
.logo{position:absolute;left:1150px;top:160px;width:400px;height:400px;filter:drop-shadow(0 10px 30px rgba(0,0,0,.6))}
</style></head><body><div id="r"></div></body></html>`);
await p.goto(`file://${S}/stinger.html`);
await p.evaluate(() => document.fonts.ready);
await p.evaluate((L) => { document.getElementById('r').innerHTML = `<img class="bug" src="file://${L}">`; }, L);
await p.waitForTimeout(200); await p.screenshot({ path: `${S}/bug.png`, omitBackground: true });
await p.setViewportSize({ width: 2660, height: 720 });
await p.evaluate((L) => { document.getElementById('r').innerHTML = `<div class="panel"></div><div class="edge e1"></div><div class="edge e2"></div><img class="logo" src="file://${L}">`; }, L);
await p.waitForTimeout(200); await p.screenshot({ path: `${S}/stinger.png`, omitBackground: true, clip: { x: 0, y: 0, width: 2660, height: 720 } });
await b.close(); console.log('ok');
