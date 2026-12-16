// SY-057: package.json, main.js and sw.js versions must agree, or the
// PWA cache name and the in-game version drift apart silently.
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const main = readFileSync(new URL('../main.js', import.meta.url), 'utf8');
const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');

const grab = (src, re, label) => {
  const m = src.match(re);
  if (!m) { console.error(`check-versions: no version found in ${label}`); process.exit(1); }
  return m[1];
};
const versions = {
  'package.json': pkg.version,
  'main.js': grab(main, /const APP_VERSION = '([^']+)'/, 'main.js'),
  'sw.js': grab(sw, /const APP_VERSION = '([^']+)'/, 'sw.js'),
};
const unique = new Set(Object.values(versions));
if (unique.size !== 1) {
  console.error('check-versions: MISMATCH', versions);
  process.exit(1);
}
console.log(`check-versions: all at ${pkg.version}`);
