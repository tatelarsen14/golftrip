import fs from 'fs';
import { createRequire } from 'module';
const require = createRequire('/opt/node22/lib/node_modules/');
const { chromium } = require('playwright');
const S = process.argv[2], F = process.argv[3];
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
fs.writeFileSync(`${S}/stinger.html`, `<html><head><style>
@font-face { font-family: Oswald; font-weight: 700; src: url(file://${F}/fontsource-oswald/files/oswald-latin-700-normal.woff2); }
@font-face { font-family: Inter; font-weight: 800; src: url(file://${F}/fontsource-inter/files/inter-latin-800-normal.woff2); }
html,body{margin:0;background:transparent}
.bug{position:absolute;right:40px;top:34px;font:800 15px/1 Inter;letter-spacing:.18em;color:#f7f4ea;background:rgba(22,64,43,.88);padding:9px 14px;border-radius:4px;border-bottom:3px solid #c9a646}
.panel{position:absolute;left:0;top:0;width:2600px;height:720px;clip-path:polygon(300px 0,2600px 0,2300px 720px,0 720px);background:linear-gradient(100deg,#0b2416,#16402b 50%,#0b2416)}
.edge{position:absolute;top:0;width:2640px;height:720px}
.e1{clip-path:polygon(270px 0,300px 0,0 720px,-30px 720px);background:#c9a646}
.e2{clip-path:polygon(2600px 0,2630px 0,2330px 720px,2300px 720px);background:#c9a646}
.t{position:absolute;left:0;width:2600px;top:300px;text-align:center;font:700 110px/1 Oswald;color:#f7f4ea;letter-spacing:.04em}
.t span{color:#c9a646}
</style></head><body><div id="r"></div></body></html>`);
await p.goto(`file://${S}/stinger.html`);
await p.evaluate(() => document.fonts.ready);
await p.evaluate(() => { document.getElementById('r').innerHTML = '<div class="bug">BUCKLE UP CUP</div>'; });
await p.waitForTimeout(200); await p.screenshot({ path: `${S}/bug.png`, omitBackground: true });
await p.setViewportSize({ width: 2660, height: 720 });
await p.evaluate(() => { document.getElementById('r').innerHTML = '<div class="panel"></div><div class="edge e1"></div><div class="edge e2"></div><div class="t">BUCKLE UP <span>CUP</span></div>'; });
await p.waitForTimeout(200); await p.screenshot({ path: `${S}/stinger.png`, omitBackground: true, clip: { x: 0, y: 0, width: 2660, height: 720 } });
await b.close(); console.log('ok');
