# Releasing StudyNook

Small fixes collect on `main` and ship together. Releasing is one command; GitHub Actions builds
the installer and publishes the release, so no Windows PC is needed.

## While working (every PR)

Add a line for each user-visible change under `## Unreleased` at the top of `CHANGELOG.md`. That
section becomes the release notes, so write it for users. If anything in `studynook/extension/`
changed, bump `extension/manifest.json` and `extension/version.json` together in the same PR.

## Shipping a release

When `main` holds enough fixes (and CI is green), from `studynook/` on an up-to-date `main`:

```sh
npm run release -- patch                    # 1.7.0 → 1.7.1 (small fixes)
npm run release -- minor "Notes update"     # 1.7.1 → 1.8.0, with a label in the changelog heading
npm run release -- 1.8.2                    # an exact version
npm run release -- patch --no-push          # commit and tag only; push later with: git push origin main vX.Y.Z
```

`tools/release.js` refuses to run unless you are on `main`, the tree is clean, `main` equals
`origin/main`, `## Unreleased` has text, the version is newer and its tag is free, and (since the last
tag) the extension did not change without a version bump. Then it:

1. turns `## Unreleased` into `## X.Y.Z` and opens a new empty `## Unreleased` above it,
2. bumps `studynook/package.json` and `package-lock.json` (`npm version --no-git-tag-version`),
3. commits `Release X.Y.Z`, tags `vX.Y.Z` and pushes `main` and the tag.

The tag starts **Build installer** (`.github/workflows/build-installer.yml`). It checks that the tag
matches `package.json`, runs lint and tests, builds `StudyNook-Setup-X.Y.Z.exe`, checks the exe's
product name and version, and publishes the GitHub release:

- **Name:** `StudyNook vX.Y.Z`, on tag `vX.Y.Z`.
- **Notes:** the `## X.Y.Z` section of `CHANGELOG.md` plus the install note
  (`tools/release-notes.js`). If the changelog has no text for that version, GitHub's notes generated
  from the commits since the previous tag are used instead.
- **Files:** `StudyNook-Setup-X.Y.Z.exe` and `StudyNook-Setup-X.Y.Z.exe.sha256`.

Watch it under GitHub → Actions → *Build installer* (or `gh run watch`). It takes about 10 minutes.
If it fails before publishing, fix the problem on `main`, then move the tag and push it again:
`git tag -f -a vX.Y.Z -m "StudyNook vX.Y.Z" && git push -f origin vX.Y.Z`. Re-running the workflow on a
tag whose release already exists only replaces the installer files.

To check a build without releasing, run *Build installer* by hand (*Run workflow* on any branch): it
uploads the installer as a workflow artifact and publishes nothing.

## Versions

One patch number per release of fixes (1.7.0 → 1.7.1); a bigger update gets a new minor number
(1.7.0). 1.5.18 was published as 1.6. The app and the extension have separate version numbers.
The installer is unsigned, so Windows shows an "unknown publisher" warning; the install note in
every release explains it.
