'use strict';
/* tools/changelog.js, tools/release-notes.js and tools/release.js: the release automation. */
const fs = require('fs');
const path = require('path');
const { section, cut } = require('../tools/changelog');
const { notes } = require('../tools/release-notes');
const { nextVersion, newer } = require('../tools/release');

const LOG = '# Changelog\n\nIntro.\n\n## Unreleased\n\n- Fix A.\n- Fix B.\n\n## 1.7.0 (Tasks update)\n\n- Tasks.\n\n## 1.6.2\n\n- Old.\n';

suite('release · changelog', () => {
  test('reads a section by version, ignoring the heading label', () => {
    expect(section(LOG, '1.7.0')).toBe('- Tasks.');
    expect(section(LOG, '1.6.2')).toBe('- Old.');
    expect(section(LOG, 'Unreleased')).toBe('- Fix A.\n- Fix B.');
    expect(section(LOG, '1.7')).toBe(null);
  });
  test('cut turns Unreleased into the version and opens a new empty Unreleased', () => {
    const out = cut(LOG, '1.7.1');
    expect(section(out, '1.7.1')).toBe('- Fix A.\n- Fix B.');
    expect(section(out, 'Unreleased')).toBe('');
    expect(out.indexOf('## Unreleased') < out.indexOf('## 1.7.1')).toBe(true);
    expect(section(cut(LOG, '1.8.0', 'Notes update'), '1.8.0')).toBe('- Fix A.\n- Fix B.');
    expect(cut(LOG, '1.8.0', 'Notes update')).toContain('## 1.8.0 (Notes update)');
  });
  test('cut refuses an empty Unreleased, a repeated version or a bad version', () => {
    const threw = (fn) => { try { fn(); return false; } catch { return true; } };
    expect(threw(() => cut(cut(LOG, '1.7.1'), '1.7.2'))).toBe(true);
    expect(threw(() => cut(LOG, '1.7.0'))).toBe(true);
    expect(threw(() => cut(LOG, 'v1.7.1'))).toBe(true);
  });
  test('release notes are the section plus the install note, or null', () => {
    const n = notes(LOG, '1.7.0');
    expect(n.startsWith('- Tasks.')).toBe(true);
    expect(n).toContain('StudyNook-Setup-1.7.0.exe');
    expect(notes(LOG, '9.9.9')).toBe(null);
  });
  test('the real CHANGELOG has an Unreleased section and a section for the current version', () => {
    const real = fs.readFileSync(path.join(__dirname, '..', '..', 'CHANGELOG.md'), 'utf8');
    const version = require('../package.json').version;
    expect(section(real, 'Unreleased') != null).toBe(true);
    expect(!!section(real, version)).toBe(true);
  });
});

suite('release · versions', () => {
  test('patch, minor, major and explicit versions', () => {
    expect(nextVersion('1.7.0', 'patch')).toBe('1.7.1');
    expect(nextVersion('1.7.3', 'minor')).toBe('1.8.0');
    expect(nextVersion('1.7.3', 'major')).toBe('2.0.0');
    expect(nextVersion('1.7.0', 'v1.7.5')).toBe('1.7.5');
    expect(newer('1.10.0', '1.9.9')).toBe(true);
    expect(newer('1.7.0', '1.7.0')).toBe(false);
  });
});

suite('release · workflow', () => {
  const wf = fs.readFileSync(path.join(__dirname, '..', '..', '.github', 'workflows', 'build-installer.yml'), 'utf8');
  test('a version tag publishes a named release with notes and the installer', () => {
    expect(wf).toContain("tags: ['v*']");
    expect(wf).toContain('contents: write');
    expect(wf).toContain('--title "StudyNook ${TAG}"');
    expect(wf).toContain('tools/release-notes.js');
    expect(wf).toContain('--generate-notes');
  });
});
