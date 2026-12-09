# Releasing StudyNook

Versions go up by one patch number per release (1.6.1 → 1.6.2; a bigger update gets a new minor number, like 1.7.0; 1.5.18 was published as 1.6). The installer is built on GitHub
Actions, so no Windows PC is needed.

1. **Bump the version** in `studynook/package.json` and `studynook/package-lock.json` (lines 3 and 9).
2. **Changelog.** Rename `## Unreleased` at the top of `CHANGELOG.md` to `## X.Y.Z` and drop any line
   a later change made untrue.
3. **Extension.** If anything in `studynook/extension/` changed since the last release, bump
   `extension/manifest.json` and `extension/version.json` together (most PRs already do).
4. **Check:** from `studynook/`, `npm ci --ignore-scripts`, `npm run lint`, `npm test`.
5. **Merge** the release PR into `main` (CI must be green).
6. **Build the installer:** GitHub → Actions → *Build installer* → *Run workflow* on `main`
   (or push a tag `vX.Y.Z`). When it finishes, download the `StudyNook-Setup-X.Y.Z` artifact
   (a zip holding the `.exe` and its `.sha256`).
7. **Publish:** GitHub → Releases → *Draft a new release*. Tag `vX.Y.Z` on `main`, title
   `StudyNook X.Y.Z`, notes = the changelog section plus the install note below, attach
   `StudyNook-Setup-X.Y.Z.exe` and `StudyNook-Setup-X.Y.Z.exe.sha256`, then *Publish release*.

Install note for the release text:

> **Install:** download `StudyNook-Setup-X.Y.Z.exe` below and run it. Close StudyNook first. Windows may
> show an "unknown publisher" warning because the installer isn't signed yet: click "More info" →
> "Run anyway". If the extension version changed, reload it once from `chrome://extensions`.

The same steps from a terminal with the GitHub CLI:

```sh
gh workflow run build-installer.yml --ref main
gh run watch                                   # wait for it
gh run download --name StudyNook-Setup-X.Y.Z   # .exe + .sha256
gh release create vX.Y.Z --target main --title "StudyNook X.Y.Z" --notes-file notes.md \
  StudyNook-Setup-X.Y.Z.exe StudyNook-Setup-X.Y.Z.exe.sha256
```
