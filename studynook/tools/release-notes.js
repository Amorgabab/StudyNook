/* StudyNook · tools/release-notes.js — prints the release text for one version:
   its CHANGELOG.md section plus the install note. Used by .github/workflows/build-installer.yml.
     node tools/release-notes.js 1.7.1 > notes.md
   Exits with code 3 (and prints nothing) when CHANGELOG.md has no text for that version,
   so the workflow can fall back to GitHub's notes generated from the commits. */
'use strict';
const fs = require('fs');
const path = require('path');
const { section } = require('./changelog');

const INSTALL_NOTE = (v) => [
  '---',
  '',
  `**Install:** download \`StudyNook-Setup-${v}.exe\` below and run it. Close StudyNook first. Windows may`,
  'show an "unknown publisher" warning because the installer isn\'t signed yet: click "More info" →',
  '"Run anyway". If the extension version changed, reload it once from `chrome://extensions`.'
].join('\n');

function notes(changelog, version) {
  const body = section(changelog, version);
  return body ? body + '\n\n' + INSTALL_NOTE(version) + '\n' : null;
}

if (require.main === module) {
  const version = String(process.argv[2] || '').replace(/^v/, '');
  const file = process.argv[3] || path.join(__dirname, '..', '..', 'CHANGELOG.md');
  const text = notes(fs.readFileSync(file, 'utf8'), version);
  if (!text) process.exit(3);
  process.stdout.write(text);
}

module.exports = { notes, INSTALL_NOTE };
