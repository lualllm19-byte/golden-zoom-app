'use strict';
// Optional dev tool: regenerates optimised images from site/src-images (needs `npm i -D sharp`). Outputs are committed, so builds do not need it.
const path = require('node:path');
const sharp = require('sharp');
const src = (f) => path.join(__dirname, '..', 'site', 'src-images', f);
const out = (f) => path.join(__dirname, '..', 'site', 'assets', 'img', f);
(async () => {
  for (const w of [480, 720]) {
    const base = sharp(src('office.jpg')).resize({ width: w });
    await base.clone().avif({ quality: 45, effort: 6 }).toFile(out(`office-${w}.avif`));
    await base.clone().webp({ quality: 72, effort: 6 }).toFile(out(`office-${w}.webp`));
    await base.clone().jpeg({ quality: 70, mozjpeg: true }).toFile(out(`office-${w}.jpg`));
  }
  await sharp(src('mark.png')).resize({ height: 96 }).webp({ quality: 85 }).toFile(out('mark.webp'));
  await sharp(src('mark.png')).resize({ height: 96 }).png({ compressionLevel: 9, palette: true }).toFile(out('mark.png'));
  const bg = { create: { width: 180, height: 180, channels: 4, background: '#0A1220' } };
  const m = await sharp(src('mark.png')).resize({ height: 130 }).toBuffer();
  await sharp(bg).composite([{ input: m, gravity: 'center' }]).png({ compressionLevel: 9 }).toFile(out('icon-180.png'));
  await sharp(bg).resize(32).composite([]).png().toFile(out('favicon-32.png'));
  await sharp(src('logo-full.jpg')).resize({ width: 456 }).webp({ quality: 85 }).toFile(out('logo-full.webp'));
  await sharp(src('avatar.jpg')).resize(96, 96).webp({ quality: 80 }).toFile(out('avatar.webp'));
  const logo = await sharp(src('logo-full.jpg')).resize({ width: 900 }).toBuffer();
  await sharp({ create: { width: 1200, height: 630, channels: 3, background: '#0A0A0A' } }).composite([{ input: logo, gravity: 'center' }]).jpeg({ quality: 82, mozjpeg: true }).toFile(out('og.jpg'));
})().catch((e) => { console.error(e); process.exit(1); });
