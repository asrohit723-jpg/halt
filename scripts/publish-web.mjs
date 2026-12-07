// Publishes the website to GitHub Pages (https://asrohit723-jpg.github.io/halt/).
//   npm run web:publish -- "What changed"
// 1. `expo export --platform web` builds the site under the /halt path (HALT_WEB_BASE / EXPO_PUBLIC_WEB_BASE).
// 2. Copies index.html to 404.html, so links straight to a page (/halt/spot/…) open the app, and
//    adds .nojekyll so GitHub serves the _expo folder.
// 3. Force-pushes the build as the only commit of the `gh-pages` branch from a temporary folder (your
//    working tree and branches are never touched). GitHub Pages serves it about a minute later.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const message = (process.argv[2] ?? '').trim() || 'Update the website';
const OUT = 'dist-web';
const REMOTE = execFileSync('git', ['remote', 'get-url', 'origin'], { encoding: 'utf8' }).trim();
const SHA = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { stdio: 'inherit', ...opts });

console.log('› Building the website…');
rmSync(OUT, { recursive: true, force: true });
run('npx', ['expo', 'export', '--platform', 'web', '--output-dir', OUT], {
  env: { ...process.env, HALT_WEB_BASE: '/halt', EXPO_PUBLIC_WEB_BASE: '/halt' },
  stdio: ['ignore', 'ignore', 'inherit'],
});
cpSync(join(OUT, 'index.html'), join(OUT, '404.html'));
writeFileSync(join(OUT, '.nojekyll'), '');

console.log('› Pushing to GitHub Pages…');
const dir = mkdtempSync(join(tmpdir(), 'halt-pages-'));
try {
  cpSync(OUT, dir, { recursive: true });
  const git = (...args) => run('git', args, { cwd: dir, stdio: ['ignore', 'ignore', 'inherit'] });
  git('init', '-q', '-b', 'gh-pages');
  git('add', '-A');
  git('-c', 'user.name=Halt release', '-c', 'user.email=release@users.noreply.github.com', 'commit', '-q', '-m', `${message} (built from ${SHA})`);
  git('push', '-q', '-f', REMOTE, 'gh-pages');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(`✓ Website published from ${SHA}. GitHub Pages serves it in about a minute.`);
