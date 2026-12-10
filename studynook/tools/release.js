/* StudyNook · tools/release.js — the one-command release. From studynook/:
     npm run release -- 1.7.1                  (or: patch | minor | major)
     npm run release -- 1.8.0 "Notes update"   (optional label for the changelog heading)
     npm run release -- patch --no-push        (commit and tag only; push yourself later)
   It checks you are on an up-to-date, clean main with something under "## Unreleased",
   turns that section into "## X.Y.Z", bumps package.json + package-lock.json, commits
   "Release X.Y.Z", tags vX.Y.Z and pushes main and the tag. The tag starts the Build installer
   workflow, which builds the installer and publishes the GitHub release. */
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { VERSION_RE, cut } = require('./changelog');

const APP = path.join(__dirname, '..');
const ROOT = path.join(APP, '..');
const CHANGELOG = path.join(ROOT, 'CHANGELOG.md');

const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim();
const fail = (msg) => { console.error('release: ' + msg); process.exit(1); };

function nextVersion(current, how) {
  const [maj, min, pat] = current.split('.').map(Number);
  if (how === 'patch') return `${maj}.${min}.${pat + 1}`;
  if (how === 'minor') return `${maj}.${min + 1}.0`;
  if (how === 'major') return `${maj + 1}.0.0`;
  return String(how || '').replace(/^v/, '');
}

function newer(a, b) {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

function main(argv) {
  const push = !argv.includes('--no-push');
  const [how, label] = argv.filter((a) => !a.startsWith('--'));
  if (!how) fail('usage: npm run release -- <X.Y.Z | patch | minor | major> ["label"] [--no-push]');

  const pkgFile = path.join(APP, 'package.json');
  const current = JSON.parse(fs.readFileSync(pkgFile, 'utf8')).version;
  const version = nextVersion(current, how);
  if (!VERSION_RE.test(version)) fail(`not a version: ${how}`);
  if (!newer(version, current)) fail(`${version} is not newer than the current ${current}`);

  if (git('rev-parse', '--abbrev-ref', 'HEAD') !== 'main') fail('switch to main first');
  if (git('status', '--porcelain')) fail('commit or stash your changes first');
  git('fetch', '--quiet', 'origin', 'main', '--tags');
  if (git('rev-parse', 'HEAD') !== git('rev-parse', 'origin/main')) fail('main is not the same as origin/main: pull (or push) first');
  if (git('tag', '--list', `v${version}`)) fail(`tag v${version} already exists`);

  // Warn when the extension changed since the last release but its version did not.
  const lastTag = (() => { try { return git('describe', '--tags', '--abbrev=0', '--match', 'v*'); } catch { return ''; } })();
  if (lastTag) {
    const extChanged = git('diff', '--name-only', lastTag, 'HEAD', '--', 'studynook/extension');
    const manifestChanged = git('diff', '--name-only', lastTag, 'HEAD', '--', 'studynook/extension/manifest.json');
    if (extChanged && !manifestChanged) fail(`studynook/extension changed since ${lastTag} but its version did not: bump extension/manifest.json and extension/version.json first`);
  }

  let text;
  try { text = cut(fs.readFileSync(CHANGELOG, 'utf8'), version, label); } catch (e) { fail(e.message); }
  fs.writeFileSync(CHANGELOG, text);
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  execFileSync(npm, ['version', version, '--no-git-tag-version', '--ignore-scripts'], { cwd: APP, stdio: 'ignore', shell: process.platform === 'win32' });

  git('add', 'CHANGELOG.md', 'studynook/package.json', 'studynook/package-lock.json');
  git('commit', '--quiet', '-m', `Release ${version}`);
  git('tag', '-a', `v${version}`, '-m', `StudyNook v${version}`);
  console.log(`Committed "Release ${version}" and tagged v${version}.`);

  if (!push) {
    console.log(`Not pushed. When ready: git push origin main v${version}`);
    return;
  }
  execFileSync('git', ['push', 'origin', 'main', `v${version}`], { cwd: ROOT, stdio: 'inherit' });
  console.log(`Pushed. GitHub Actions now builds the installer and publishes "StudyNook v${version}":`);
  console.log('  https://github.com/Amorgabab/StudyNook/actions/workflows/build-installer.yml');
}

if (require.main === module) main(process.argv.slice(2));
module.exports = { nextVersion, newer };
