// Cloudflare won't publish a file over 25 MiB, and one big file fails the
// whole deploy (the site silently stays on the old version).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, statSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const ignored = new Set(readFileSync(join(root, '.assetsignore'), 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#')));

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const rel = join(dir, name).slice(root.length);
    if (ignored.has(rel) || ignored.has(name)) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out); else out.push([rel, statSync(p).size]);
  }
  return out;
}

test('every published file is under the 25 MiB Cloudflare limit', () => {
  const big = walk(root).filter(([, size]) => size >= 25 * 1024 * 1024);
  assert.deepEqual(big.map(([f, s]) => `${f} (${(s / 1048576).toFixed(1)} MiB)`), []);
});
