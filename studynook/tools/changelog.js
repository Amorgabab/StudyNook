/* StudyNook · tools/changelog.js — reads and edits CHANGELOG.md for releases (pure, no I/O).
   Used by tools/release.js (npm run release) and tools/release-notes.js (the Release workflow). */
'use strict';

const VERSION_RE = /^\d+\.\d+\.\d+$/;

// "## 1.7.0", "## 1.7.0 (Tasks update)" and "## 1.5.18 (released as 1.6)" all name 1.7.0 / 1.5.18.
function headingVersion(line) {
  const m = /^##\s+(\S+)/.exec(line);
  return m ? m[1] : null;
}

// Body of the section for `name` ("Unreleased" or "1.7.1"), without its heading, trimmed.
// Returns null when the section does not exist.
function section(text, name) {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((l) => headingVersion(l) === name);
  if (start < 0) return null;
  let end = lines.findIndex((l, i) => i > start && /^##\s/.test(l));
  if (end < 0) end = lines.length;
  return lines.slice(start + 1, end).join('\n').trim();
}

// Turns "## Unreleased" into "## <version>" and puts a fresh, empty "## Unreleased" above it.
function cut(text, version, label) {
  if (!VERSION_RE.test(version)) throw new Error(`Not a version: ${version}`);
  if (section(text, version) != null) throw new Error(`CHANGELOG.md already has a ${version} section`);
  const body = section(text, 'Unreleased');
  if (body == null) throw new Error('CHANGELOG.md has no "## Unreleased" section');
  if (!body) throw new Error('The "## Unreleased" section is empty: add what changed first');
  const heading = `## ${version}` + (label ? ` (${label})` : '');
  return text.replace(/^##\s+Unreleased[^\r\n]*/m, `## Unreleased\n\n${heading}`);
}

module.exports = { VERSION_RE, section, cut };
