// Makes the share card and every icon. See README.md in this folder.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const here = import.meta.dirname;
const root = path.join(here, '../..');
const url = process.argv[2] ?? 'http://localhost:3000/wassuh/';
const out = (file) => path.join(root, file);

const RED = '#d42035';
/** Seconds after the models load: dusk, both ornaments lit, Coit Tower's shell closed on its light. */
const DUSK = 26;

const inner = (file) => fs.readFileSync(path.join(here, file), 'utf8').replace(/<\/?svg[^>]*>/g, '').replace('fill="black"', 'fill="#fff"');

const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });

/** The live scene without its page furniture. */
async function photograph() {
  const page = await browser.newPage({ viewport: { width: 1600, height: 840 }, deviceScaleFactor: 1.5 });
  await page.goto(url);
  await page.waitForSelector('canvas');
  await page.waitForFunction(() => !document.body.innerText.includes('Loading experience'), null, { timeout: 90_000 });
  await page.addStyleTag({ content: 'body *{visibility:hidden!important} canvas{visibility:visible!important} nextjs-portal{display:none!important}' });
  await page.waitForTimeout(DUSK * 1000);
  const shot = await page.screenshot();
  await page.close();
  return shot;
}

async function card(scene) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await page.setContent(`<style>
    body { margin: 0; width: 1200px; height: 630px; position: relative; overflow: hidden; color: #fff; font-family: -apple-system, "Helvetica Neue", sans-serif; }
    .scene { position: absolute; width: 1240px; left: 0; top: -14px; }
    .shade { position: absolute; inset: 0; background: linear-gradient(90deg, rgba(12,8,30,.82) 0, rgba(12,8,30,.6) 32%, transparent 50%); }
    .text { position: absolute; left: 64px; top: 0; bottom: 0; width: 450px; display: flex; flex-direction: column; justify-content: center; }
    h1 { margin: 44px 0 0; font-size: 54px; line-height: 1.08; letter-spacing: -.02em; font-weight: 700; }
    p { margin: 20px 0 0; font-size: 27px; line-height: 1.35; color: #e6dcf7; }
    small { position: absolute; right: 16px; bottom: 12px; font-size: 13px; color: rgba(255,255,255,.65); }
  </style>
  <img class="scene" src="data:image/png;base64,${scene.toString('base64')}">
  <div class="shade"></div>
  <div class="text">
    <svg width="400" viewBox="0 0 758 162">${inner('wordmark.svg')}</svg>
    <h1>San Francisco,<br>lit from inside</h1>
    <p>Light-up Coit Tower and Transamerica Pyramid ornaments</p>
  </div>
  <small>Map © OpenStreetMap, DataSF, USGS</small>`);
  await page.waitForFunction(() => [...document.images].every((i) => i.complete));
  await page.screenshot({ path: out('src/app/opengraph-image.jpg'), type: 'jpeg', quality: 88 });
  await page.close();
}

/** The W on brand red. `width` is the glyph's share of the tile, `radius` the corner in 512ths. */
function icon({ width = 0.74, radius = 0 }) {
  const k = (512 * width) / 306; // the glyph's ink is 306 x 246, centred on (185, 137)
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="${radius}" fill="${RED}"/><g transform="translate(256 256) scale(${k.toFixed(4)}) translate(-185 -137)">${inner('glyph.svg').trim()}</g></svg>`;
}

async function png(svg, size) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`);
  const image = await page.screenshot({ omitBackground: true });
  await page.close();
  return image;
}

/** An .ico holding PNGs. */
function ico(images) {
  const head = Buffer.alloc(6 + 16 * images.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(images.length, 4);
  let offset = head.length;
  images.forEach(({ size, data }, i) => {
    const at = 6 + 16 * i;
    head.writeUInt8(size, at);
    head.writeUInt8(size, at + 1);
    head.writeUInt16LE(1, at + 4);
    head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(data.length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += data.length;
  });
  return Buffer.concat([head, ...images.map((i) => i.data)]);
}

const rounded = icon({ width: 0.78, radius: 96 });
fs.writeFileSync(out('src/app/icon.svg'), rounded);
fs.writeFileSync(out('src/app/favicon.ico'), ico(await Promise.all([16, 32, 48].map(async (size) => ({ size, data: await png(rounded, size) })))));
fs.writeFileSync(out('src/app/apple-icon.png'), await png(icon({}), 180));
fs.writeFileSync(out('public/icon-192.png'), await png(rounded, 192));
fs.writeFileSync(out('public/icon-512.png'), await png(rounded, 512));
fs.writeFileSync(out('public/icon-maskable-512.png'), await png(icon({ width: 0.58 }), 512));
await card(await photograph());
await browser.close();
