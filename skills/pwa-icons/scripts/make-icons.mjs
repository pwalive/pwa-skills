#!/usr/bin/env node
/*
 * Makes every icon a PWA needs from one logo, with the Chrome or Edge on this computer. No packages.
 *   node make-icons.mjs logo.svg --background "#1d4ed8" [--out public/icons] [--padding 10]
 * SVG gives the sharpest result. PNG, WebP and JPEG work too: 512 pixels or more.
 */
import { realpathSync, mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { launch } from './chrome.mjs';

const TYPES = { '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg' };
const HELP = `Give the file of a logo, such as logo.svg, and then:
  --background "#1d4ed8"   the color behind the maskable icons and the one for iPhone (default: white)
  --out public/icons       the folder for the files (default: icons)
  --padding 10             empty space around the transparent icons, in percent, from 0 to 40
Files with the same names in that folder are replaced.`;
const args = process.argv.slice(2);
const options = {};
let logo;
const stop = (text) => { console.error(text); process.exit(1); };
if (args.some((arg) => ['--help', '-h'].includes(arg))) { console.log(HELP); process.exit(0); }
for (let i = 0; i < args.length; i += 1) {
  if (!args[i].startsWith('--')) { if (logo !== undefined) stop(`Only one logo at a time, not also "${args[i]}". For the folder of the files write --out ${args[i]}.`); logo = args[i]; continue; }
  if (!['--background', '--out', '--padding'].includes(args[i])) stop(`I do not know "${args[i]}".\n\n${HELP}`);
  if (args[i + 1] === undefined || args[i + 1].startsWith('--')) stop(`${args[i]} needs a value.${args[i] === '--background' ? ' Write the color in quotation marks: "#1d4ed8". Without them a terminal reads # as a comment.' : ''}`);
  options[args[i].slice(2)] = args[i + 1]; i += 1;
}
if (!logo) stop(`Which logo?\n\n${HELP}`);
if (!existsSync(logo)) stop(`There is no file ${logo}.`);
const type = TYPES[extname(logo).toLowerCase()];
if (!type) stop('Use an SVG, PNG, WebP or JPEG file.');
const background = options.background || '#ffffff';
if (!/^#[0-9a-f]{6}$/i.test(background)) stop('Write the background as a six-digit color, such as "#1d4ed8".');
const padding = Number(options.padding ?? 10);
if (!(padding >= 0 && padding <= 40)) stop('--padding is a percentage from 0 to 40.');
const out = options.out || 'icons';
let picture;
try { picture = readFileSync(logo); } catch (error) { stop(`${logo} cannot be read (${error.code}).`); }
try { mkdirSync(out, { recursive: true }); } catch (error) { stop(`${out} cannot be used as a folder (${error.code}).`); }

// The maskable safe zone is a circle of 80% of the width. A square logo fits inside it at 56%.
const files = [
  { name: 'icon-192.png', size: 192, logo: 100 - 2 * padding, transparent: true },
  { name: 'icon-512.png', size: 512, logo: 100 - 2 * padding, transparent: true },
  { name: 'maskable-192.png', size: 192, logo: 56 },
  { name: 'maskable-512.png', size: 512, logo: 56 },
  { name: 'apple-touch-icon.png', size: 180, logo: 72 },
  { name: 'favicon-32.png', size: 32, logo: 100, transparent: true },
];
// The logo can have the name of an icon. Then the large picture would be lost.
const real = (path) => { try { return realpathSync.native(path); } catch { return null; } };
const same = real(logo) && files.find(({ name }) => real(join(out, name)) === real(logo));
if (same) stop(`${join(out, same.name)} would be replaced, and it is your logo. Choose another folder with --out.`);
const source = `data:${type};base64,${picture.toString('base64')}`;
/** Runs in the page: true when nearly everything that can be seen of the logo is white, on a transparent ground. */
function almostWhite() {
  const canvas = Object.assign(document.createElement('canvas'), { width: 128, height: 128 });
  const paper = canvas.getContext('2d');
  const picture = document.querySelector('img');
  const scale = 128 / Math.max(picture.naturalWidth, picture.naturalHeight);
  const [width, height] = [picture.naturalWidth * scale, picture.naturalHeight * scale];
  paper.drawImage(picture, 0, 0, width, height);
  const { data } = paper.getImageData(0, 0, Math.ceil(width), Math.ceil(height));
  let [seen, white] = [0, 0];
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 127) { seen += 1; if (Math.min(data[i], data[i + 1], data[i + 2]) > 230) white += 1; }
  return seen > 0 && seen < data.length / 4 * 0.98 && white / seen > 0.95;
}
let made = false; let problem, browser;
try {
  browser = await launch();
  const page = await browser.page({ width: 512, height: 512 });
  await page.run(`document.documentElement.innerHTML = '<head><style>*{margin:0}body{display:grid;place-items:center;overflow:hidden}img{object-fit:contain}</style></head><body><img></body>'`);
  const size = await page.run(`(async () => { const i = document.querySelector('img'); i.src = ${JSON.stringify(source)}; try { await i.decode(); } catch { return null; } return [i.naturalWidth, i.naturalHeight]; })()`);
  if (size) {
    if (type !== 'image/svg+xml' && Math.max(...size) < 512) console.warn(`The logo is only ${size.join(' x ')} pixels, so large icons will look soft.`);
    if (await page.run(`(${almostWhite})()`).catch(() => false)) console.warn(`The logo is almost white. ${files.filter(({ transparent }) => transparent).map(({ name }) => name).join(', ')} stay transparent, so nobody sees them on a white surface, and --background does not change them. Use a darker logo, or one with its own background.`);
    for (const file of files) {
      await page.run(`(() => { const s = ${file.size}, b = document.body.style, i = document.querySelector('img').style; b.width = b.height = s + 'px'; b.background = ${JSON.stringify(file.transparent ? 'transparent' : background)}; i.width = i.height = (s * ${file.logo} / 100) + 'px'; return new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok(1)))); })()`);
      const old = existsSync(join(out, file.name));
      writeFileSync(join(out, file.name), await page.picture({ transparent: Boolean(file.transparent), clip: { x: 0, y: 0, width: file.size, height: file.size, scale: 1 } }));
      console.log(`${join(out, file.name)}  ${file.size} x ${file.size}${old ? '  replaced' : ''}`);
    }
    made = true;
  }
} catch (error) {
  problem = browser ? `The icons are not complete: ${error.message}` : `The browser did not start: ${error.message}`;
} finally { await browser?.close(); }
if (made) console.log('Look at the pictures before you use them, above all the maskable ones.');
else {
  // Let the driver finish re-delivering an interrupt after its cleanup promise settles.
  process.exitCode = 1;
  console.error(problem || 'The browser cannot read this picture.');
}
