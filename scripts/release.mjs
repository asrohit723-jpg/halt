// One command for every change: checks, then the iPhone and Android over-the-air updates and the website.
//   npm run release -- "What changed"
// Stops before publishing anything if the typecheck or tests fail, or if there are uncommitted changes
// (so what ships is exactly what's in git). Pass --allow-dirty to skip that last check.
// Native changes (new native packages, permissions, icons) still need a new app build: see docs/HANDOFF.md.
import { execFileSync } from 'node:child_process';

const args = process.argv.slice(2);
const allowDirty = args.includes('--allow-dirty');
const message = args.filter((a) => a !== '--allow-dirty').join(' ').trim();
if (!message) {
  console.error('Say what changed:  npm run release -- "Fix the pickup screen"');
  process.exit(1);
}
const run = (cmd, argv) => execFileSync(cmd, argv, { stdio: 'inherit', env: process.env });

const dirty = execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).trim();
if (dirty && !allowDirty) {
  console.error('Commit your changes first (or add --allow-dirty). Uncommitted files:\n' + dirty);
  process.exit(1);
}

console.log('› Checking: typecheck and tests…');
run('npx', ['tsc', '--noEmit']);
run('npx', ['vitest', 'run', '--reporter=dot']);

for (const platform of ['android', 'ios']) {
  console.log(`\n› ${platform}`);
  run('node', ['scripts/publish-update.mjs', platform, message]);
}
console.log('\n› web');
run('node', ['scripts/publish-web.mjs', message]);
console.log('\n✓ Released to iPhone, Android and the website.');
