# Changelog

All notable changes to StudyNook. Versions follow the installer (`StudyNook-Setup-x.y.z.exe`)
published on the [Releases](https://github.com/Amorgabab/StudyNook/releases) page. The browser
extension has its own version number (see `studynook/extension/manifest.json`).

The commit history before 1.5.1 is rough (bulk uploads and auto-generated titles). This file is
the readable version of it.

## Unreleased

- **Livelier buttons and smoother changes.** Start and the other main buttons have a soft gradient, a light
  sweep and a small lift with a warm glow on hover, and squish when clicked; other buttons, chips and
  checkboxes respond on hover too. When a page opens its cards rise in one after another. Removing a
  subject, task or list item fades it out and closes the gap smoothly, new items fade in, moved ones slide
  into place, and dialogs fade out instead of vanishing. A small burst of sparkles marks a finished focus
  round and a checked-off task. Sidebar icons nudge on hover and the open page has an accent edge.
  Everything turns off with Windows' "Show animations" setting off.
- **Backups now include your notes' PDFs.** The daily backups, **Back up now** and **Export data** save one
  .zip file: your data as JSON plus every attached PDF, unchanged. **Import data** picks a file instead of
  asking you to paste text, and puts each PDF back on its note. Older .json backups and exports still import
  (their notes keep the PDFs already on that PC), and a damaged data file can still be recovered from either kind.
- **DevTools no longer open in the installed app.** Ctrl+Shift+I and F12 came from Electron's built-in
  menu and could be used to get around Iron. The installed app now has no such menu, opens every window
  with DevTools switched off, and refuses to start with a debugging switch (`--remote-debugging-port`,
  `--inspect`). Ctrl+R no longer reloads the window. Zoom (Ctrl + plus/minus/0) and copy/paste still work.
- **Changing Rounds keeps your tasks in step.** Settings → Focus timer → Rounds before a long break is
  the size of one Pomodoro everywhere. Changing it now resizes every open Pomodoro task: it keeps its
  number of Pomodoros, so 2 Pomodoros at 4 rounds (8 rounds) become 12 rounds at 6. Before, the task kept
  its old goal while the timer counted sets of the new size. Finished tasks keep the goal they were done
  with, and a session already running keeps its set until it ends.
- **Easier-to-read faint text.** Placeholders, hints and other grey "faint" text are darker in the light
  theme (and in the extension's dark theme), so they reach a 4.5:1 contrast on every background.
  The extension is now 1.4.7: reload it once from `chrome://extensions` after installing.
- **The daily goal bar has a name for screen readers.** It is read as "Daily goal, 40 min of 2 h"
  instead of a bare number of minutes.

- **Help and the welcome tour match 1.7.0.** The tour's Tasks step now points at the Tasks page, and Help says
  that Import and Reset wait while Iron holds your data, that only an Iron session is reopened by the helper,
  and that study sources can be files, folders and programs.

## 1.7.0 (Tasks update)

**No downgrade.** Data saved by 1.7.0 is not meant to be opened by 1.6.2 again: 1.6.2 drops app, file
and folder sources and reads a task's Pomodoros as single rounds. If you do go back and make tasks in
1.6.2, 1.7.0 recognises those tasks when you upgrade again and keeps their round goals.

- **A Tasks page.** Tasks are created in a dialog (name, subject, Free time or Pomodoro), shown as cards
  with a progress bar, and carry study sources: websites, files, folders and installed programs.
  Subjects get a colour. Programs come from a catalog of what is installed (Start menu, registry, Store
  apps), which the Apps page uses too, so a program can be blocked by its exact location.
- **Round dots under the countdown.** In Pomodoro the circle shows one dot per round of the set
  (Settings → Focus timer → Rounds before a long break, 4 by default): a finished round fills one, a
  short break keeps them, the long break shows the full set, and the next set starts empty. They come
  from the session itself, so a pause, a page switch or a restart shows the same dots. No dots in Free
  focus.
- **No more "25 minutes" under the timer.** The circle holds the countdown and, in Pomodoro, the dots.
  The task of a running session is named under the circle.
- **Focus rounds up to 9 h 59 min.** Free focus, a task's planned time, the round length and the
  session itself stop at 599 minutes (9:59:00). Saved values above that load as 599; a session that is
  already running keeps its length.
- **One Pomodoro on a task is one set of rounds.** A task planned for 2 Pomodoros is 8 focus rounds with
  the default setting. Tasks saved by 1.6.2 (where the number counted single rounds) are converted once,
  rounding up.
- **Use task time** starts only what is left: the rounds still to do, or the minutes still to study.
- **Ending a session no longer counts finished rounds twice.** Ending after one finished round and 10
  minutes of the next added both rounds again (minutes, XP, Mochi, the task). Only the open round
  counts now, and nothing when you end during a break. The same was true for a session that could not
  be resumed after a crash.
- **Moving the PC clock back no longer adds time to a round.**
- **A second Start cannot replace a running session** (a double click, or a stale window).
- **Blocked programs picked by location stay blocked** when they run as administrator (Windows hides
  their location) or update into a new version folder (Discord, Slack, Store apps), and an allowed
  program is not closed after it updates.
- **A damaged data.json no longer starts an empty app.** StudyNook loads the newest backup that still
  reads, and notes it in `lifecycle.log`. Saves are flushed to disk before they replace the file.
- **Local only.** StudyNook never connects to another computer by itself: its windows cancel every
  web request before it leaves the PC (logged as `network-blocked` in `lifecycle.log`), website sources
  show a globe instead of downloading the site's icon, and network-drive paths (`\\server\share`) are
  refused as sources and app rules, and dropped from imported data. The extension still talks to the
  app on 127.0.0.1, and a study link you click opens in your own browser. The installed-programs scan
  skips network paths too, and pages from a network share are not opened.
- **Iron's lock covers Import and Reset.** While the multi-day lock runs (or Iron guards your lists),
  Settings → Data → Import and Reset are unavailable, so they cannot clear the lock or empty the lists.
  During an Iron focus, switching the app guard to Allowlist no longer stops it closing blocked apps.
- **Importing your own export keeps the extension paired.** Exports never carry the pairing token, and
  importing one used to leave the extension unable to pair again. An import cannot set the token or open
  the bridge to web pages either, and web pages can no longer use up the pairing attempts.
- **Quit keeps a normal session.** Quit StudyNook in the tray menu (the ^ arrow on the taskbar) used to
  end a running normal session. It now saves it, and the next launch continues where you left off; the
  time StudyNook was closed does not count. Use End session when you are done. An Iron session still has
  to end before StudyNook can quit.
- **Start always starts.** Once a task's planned time is used up, Start begins a normal session for the
  task instead of doing nothing.
- **A round that ends at the moment the app is killed** is restored and counted once as a finished
  round, with its break, instead of being dropped as an unfinished one.
- **A locked data.json is left alone.** If another program holds the file at startup, StudyNook no
  longer replaces it with an older backup; when a backup really is loaded, the activity feed says which.
  Backups are now also made while StudyNook stays open for days, and a profile that only blocks websites
  is backed up too.
- **The Minecraft preset no longer closes every Java program** (BlueJ, school projects). Pick the
  game's install from the app picker to block the Java edition by its location.
- **Keyboard focus shows on steppers**, Help notes keep bold words in their sentence, and Settings →
  Focus timer allows the full 1–599 minutes.

## 1.6.2

- **Iron sessions come back after every Task Manager "End task".** After the watchdog relaunched
  StudyNook once, the new copy was the watchdog's own child, so Task Manager grouped them and the
  next End task closed both: nothing reopened. (Ending the task from the taskbar only closed the app,
  which is why that kept working.) The watchdog now relaunches through a short launcher, so the
  relaunched app stands alone like the first one, and every later End task is relaunched too.
- **Apps like ChatGPT are no longer called "runs as administrator".** Closing a program with many
  helper processes made Windows report a failure while it was still shutting down, so StudyNook
  showed the administrator card next to the "closed" notice. It now waits a moment, tries once more,
  and only reports a program that is really still running.
- **A notification when the timer pauses because you are away.** It says what the timer shows now:
  the away minutes are given back, so a round with 0:39 left after 2 away minutes shows 2:39 (that
  jump is intended, it just used to happen without a word).
- **Sleep is not given back twice.** When the PC slept during focus, the minutes it slept were
  already taken off the clock, but the away pause handed them back again (Windows counts sleep as
  time without input). Only awake away time is given back now.
- **Check extension tells the truth when the extension is connected.** It said "not installed" when
  the extension had been loaded from another folder (for example an older download). A connected
  extension now counts as installed, and the check says when it is loaded from another folder or is
  older than the copy that comes with StudyNook.
- **An outdated extension is flagged on the Websites page.** An older copy (such as one without
  study sources) is the usual reason a study source stays blocked. Study sources were checked with
  the real extension in all four setups (normal or Iron, blocklist or allowlist).
- Extension 1.4.6: it now tells the app its version on every sync. Remove the old copy at
  `chrome://extensions` and use Load unpacked with the folder shown on the Websites page.

## 1.6.1

- **A new, fluffier Mochi.** Every growth stage (egg, baby, kitten, study cat, scholar, legend) and
  every mood (idle, focus, break, celebrate, sad) is now painted art in the style of the app icon
  cat, instead of the old drawn shapes.
- **Mochi is sharp at every display scale.** The art is drawn pixel for pixel at 100%, 125%, 150%,
  175% and 200% Windows scaling, with no stretching or idle wobble that would blur it.
- **Mochi blinks, and spins once when a focus session finishes.**
- **Videos inside web pages play during focus.** Site blocking used to redirect embedded frames too,
  so a lecture page with a YouTube or Vimeo player (or any embed from another site, in allowlist
  mode) showed the nap page squeezed into the player's box instead of the video. Blocking now applies
  only to the page you open in a tab; embeds on a page you are allowed to visit stay playable.
- **Study sources work.** The Add source box on a task closed again on the next redraw, often
  before you could paste a link. It now stays open until you add the link, press Escape or click
  Add source again, and a link that is not a web address says so.
- **Study sources are never blocked.** Links attached to an open task stay open during focus, even
  when their site is on the blocklist (or missing from the allowlist). A YouTube link matches its
  video, whatever the start time or short link. During Iron, attaching a link to a blocked page asks
  for the same 60-second wait as allowing that site.
- **Typed text and picks are kept.** Text you typed but did not save (a new task, a source link, a
  note) and the picks on a page (timer mode, chosen task, tabs, searches) now come back after you
  switch pages or restart StudyNook, unless the saved data changed in the meantime.
- Extension 1.4.5: reload it once from `chrome://extensions` after updating.

## 1.5.18 (released as 1.6)

- **Foldable cards.** Ambience and Recent activity on the Focus page, and the Browser extension
  card on the Websites page once the extension is connected, fold away with the arrow at the end
  of their header (or a click on the title). A folded extension card shows a small Connected badge.
  The choice is remembered.
- **Copy the extension folder.** The Load unpacked step shows the extension folder on its own line
  with a Copy path button.
- **The app icon everywhere.** The taskbar, Start menu shortcut and notifications could show
  Electron's atom or Windows' blank file icon. The app now uses the installer's app id
  (`app.studynook.desktop`) so Windows matches it to its shortcut, the installer makes its own
  shortcuts (they carry that id), and `icon.ico` holds classic bitmap images at 16 to 64 px (plus
  256 px) instead of PNG-only images that some parts of Windows cannot read. The window and tray
  use the `.ico` so each spot gets a sharp size.
- **New app icon.** A new icon (a cat on an open book, on a dark rounded square) replaces the old one
  in the exe, installer, shortcuts, window, tray, notifications and the extension. The mark next to
  "StudyNook" in the title bar, the extension popup (extension 1.4.4), the first welcome tour card and
  the website show it instead of the book glyph.
- **Quieter app.** Button clicks, task pops, the session-start chime and the achievement /
  level-up / stage-up sounds are gone. The one sound left is a short notification when a focus round
  ends (your break starts) and when a break ends; Windows' own toast sound is muted for those two so
  it does not ring twice. Settings → Sound now has a single "Notification sound" switch. Ambience
  is unchanged.
- **Readable Apps Library.** App names in Apps → Library showed as one letter and "…" because the
  Block / Allow buttons took almost the whole tile. Tiles are wider now (two per row), names are shown in
  full and wrap if needed, and the buttons move under the name only in a very narrow window.
- **Tidier Progress summary.** The Level, Streak and Total focus cards are centred, with their
  big values (level title, streak, total) on one line. The Level card shows the level's title (Seedling, Sprout…)
  instead of "Level N" (the number stays in the title bar chip) and a shorter XP line
  (`116 / 400 XP · 1,466 XP total`). The best-streak line and the sessions / tasks / apps-closed
  counters are gone. A one-day streak reads "1 day" (proper plurals in all four languages), and
  every streak icon (title bar chip, Streak card, streak achievements, tour) is golden yellow.
- **This week's streak dots.** Under the streak, seven small dots (Monday to Sunday) fill in gold for
  streak days; missed and upcoming days stay grey. A full week puts a diamond pattern on Sunday's dot.
- **Normal and Iron time.** Total focus shows `Normal: 10h 3m · Iron: 1h 10m` underneath. Iron minutes
  are recorded per day (`daily[day].iron`) from this version on; older focus time counts as Normal.
- **Hide the notes list.** A panel icon at the top of the Notes list hides it so the note gets the
  whole width; a slim rail keeps the same icon (and New note) in the same spot to bring it back. The
  choice is remembered.
- **Matching sidebar corners.** The Notes list now has the same rounded top corner as the main
  sidebar instead of a square one.
- **Tasks: roomier add form.** The task name has its own row, the subject, task type and time sit on
  the row below, and Add task sits alone at the end of a third row.
- **No more empty Done tab.** Ticking a task removes it, so the Open/Done switch now appears only
  while older finished tasks are still in the list.
- **"Close now" tells the truth.** A program running as administrator (Bulk Crap Uninstaller, for
  example) cannot be closed by StudyNook, but the card used to vanish and a "Closed" toast appeared
  anyway, then the warning came back a minute later. Now the card says it could not close the program
  and asks you to close it yourself, and StudyNook stops retrying it every scan.
- **Closing is faster.** "Close now" hides the card at once and closes every process of the app
  together (it used to list all running programs twice per process, one after another), and a warned
  app is closed the moment the countdown reaches zero instead of at the next scan. An app you reopen
  after it was closed is warned about again right away.
- **VS Code can be blocked.** It was on the list of programs StudyNook never closes, so blocking it did
  nothing. It is an ordinary app now (allowlist starters still include it).

- **Killing StudyNook no longer changes the timer.** After a pause and resume, an "End task" in Task
  Manager could bring a round back with far more time than it had (4 minutes left came back as 21). The
  timer now comes back with exactly the time that was left.
- **The session is kept in three places.** Besides `session.json`, StudyNook keeps a protected, encrypted
  copy (`session.seal`) that cannot be read or edited, and the browser extension keeps one too. If
  `session.json` was edited, the protected copy wins; if it was deleted, the session still comes back,
  and an Iron session is still reopened after a kill. If both of StudyNook's copies are gone, the
  extension's copy restores it. Extension 1.4.3.
- **Away from the PC, the timer pauses instead of asking.** The "Are you still here?" card is gone. After
  the set minutes with no mouse or keyboard use during focus, the timer pauses by itself and those
  minutes do not count; it resumes as soon as you move the mouse or press a key. Blocking stays on.

- **Iron no longer locks your app and website lists; it asks you to wait instead.** During Iron,
  blocking more apps or sites and removing allowed ones stay instant. Removing or turning off a
  blocked app or site, or allowing a new one, now asks "Are you sure?" (with a "Don't ask again"
  box, like ticking a task) and then counts down 60 seconds, the same wait as ending an Iron session
  early. The question can be turned back on in Settings → Focus timer → "Ask before loosening Iron".
  The extension's popup still cannot loosen the lists during Iron, since it has no countdown.
- **Normal sessions are gentle again; the hard locks are Iron only.** During a normal session you can
  close StudyNook (it hides to the tray and keeps timing), quit from the tray (which ends the session),
  switch the app guard or website blocking off, and add, remove, turn off or allow apps and sites. The
  background helper that reopens a killed app now runs only for Iron sessions. The "remove only after
  a 2-hour session" rule from 1.5.17 now applies only while the Iron lock runs.
- **Blocklist or allowlist is your choice in every mode**, Iron included, for apps and websites.
- **Iron fixes:** the allowlist preview no longer pops up after switching back to blocklist, and the
  "When a blocked app opens" choice is shown locked to "Close immediately" while Iron is on, instead
  of moving and springing back. The app guard and website blocking switches are shown locked too.
  "End session" in the tray menu no longer skips the Iron gate; it opens the Focus page instead.

- **Touching Mochi sends up hearts** instead of playing a purr.

## 1.5.17

- **Removing a blocked app or website now has to be earned.** Adding is always allowed, but removing
  (or switching off) a blocked app or site only works for 30 minutes after you finish a focus session of
  2 hours or more. The session has to run to its end: ending early doesn't count. This applies in the
  app and from the extension popup. The allowed lists keep their old rules.
- **Completing a task rewards it once.** Ticking a task asks "Mark as done?" (with a "Don't ask
  again" option, which you can turn back on in Settings), gives +5 XP and removes the task. Un-ticking
  and re-ticking a task no longer earns XP again.
- **Simpler task time.** A task is either free time (minutes) or Pomodoros (a count), not both.
- **Ambience:** an on/off switch in the card's corner, and the volume slider only appears while a
  sound is playing (it is no longer in Settings).
- **Cleaner screens:** captions that added nothing (the companion's mood line, stage blurbs, "keep it
  going" on the streak) are gone. Site chips are evenly padded. The companion was redrawn. Pages and
  dialogs fade in smoothly (turned off when Windows asks for reduced motion).
- **No guard pause during Iron:** the "Pause 5 min" buttons are hidden while an Iron session or promise
  runs (they were already refused).
- **"Are you still here?"** If the PC has no mouse or keyboard input for 15 minutes during a running focus
  round, a small card asks. Any input closes it; with no answer within a minute the timer pauses, and
  blocking stays on. Change the delay or switch it off in Settings → Focus timer.
- **The ambience volume slider only changes the ambience**, not the chimes and clicks.

## 1.5.16

- **Fixed: a normal focus session could close your browser.** In 1.5.15, if the browser extension went
  quiet for 45 seconds during a normal (non-Iron) focus and Chrome or Edge had been open for 90
  seconds, StudyNook closed the browser. That rule is meant for Iron sessions only, and it is
  Iron-only again. The "extension went quiet" warning no longer says "Iron session: your browser will
  close" in a normal session either. If you installed 1.5.15, update to this version.
- **Lock notices no longer say "Iron" when Iron is off.** During a normal focus round the Apps and
  Websites pages now say "Locked during focus" instead of "Iron lock is active".

## 1.5.15

- **Pausing a normal focus no longer stops the blocking.** Pausing only stops the clock now, in every
  mode: the app guard and the browser extension keep blocking while a focus round is paused.
- **No break can be paused.** The rule that was Iron-only now covers normal sessions too (the Pause
  button is disabled during a break and the tray's Pause does nothing). Resuming is never refused.
- **You can't unblock things in the middle of a focus round.** While a focus round exists (running or
  paused), blocked sites and apps can be added but not removed or disabled, nothing can be added to an
  allowed list, and blocking cannot be switched off or flipped to the other list mode, from the app and
  from the extension popup. Between rounds (breaks, or no session) the lists are editable as before.
  The tray's "let me breathe" and "allow for 5 minutes" are unchanged.

## 1.5.14

- **An Iron break can no longer be paused.** Nothing is blocked during a break, so pausing one gave an
  endless, unblocked break while the Iron promise still looked like it was running. In an Iron
  session (or while the Iron lock is on) the Pause button is now disabled during a break, with a note
  explaining why, and the tray's Pause does nothing either. An Iron focus can still be paused, and
  breaks in normal sessions can still be paused and resumed.
- **Ending an Iron session from a break now needs the Iron gate.** Before, "End session" during a break
  asked only for a plain confirmation; now it needs the same cool-down and typed sentence as ending
  during a focus.

## 1.5.13

- **Iron now locks your blocked websites too.** The app lists were already locked during an Iron
  session, but you could still remove tiktok.com (or any site) from the blocked list, or add a site to
  the allowed list, from the Websites page or from the browser extension's popup. Now, while an Iron
  focus runs or the Iron lock is on, you can still add sites to the blocked list, but you cannot remove
  one or change the allowed list. The remove buttons are hidden and a notice explains why. Outside Iron
  nothing changes: you can still edit your lists freely.

## 1.5.12

- **Sleep no longer counts as focus time.** If the PC went to sleep (or hibernated) during a session,
  the timer used to carry on as if you were still studying: sleeping through a round ended it and
  credited the full minutes, XP and streak, and an Iron session could be ended that way without its
  wait and typed sentence. The timer now stops while the PC sleeps and carries on from the same
  place when it wakes. It is logged as `sleep-skipped` in `lifecycle.log`.

- **Real ambience sounds for everyone.** The rain, waves, fire and cafe ambience used to be real
  recordings only if you added the files yourself; everyone else heard a plain synthetic noise.
  The installer now includes the four recordings. Files you put in the sounds folder (Settings,
  Sound, Open sounds folder) still replace them.

## 1.5.11

- **Allowlist mode is much safer.** It used to close every running program that was not on your
  Allowed list except about 60 named Windows programs, including background helpers and tray apps
  (on one test PC that was 131 programs, among them Windows Security and driver helpers). It now
  closes only programs that have a visible window, so background and tray programs are left alone
  (on the same PC, 4 programs). If Windows cannot tell, StudyNook leaves the program open. Store
  apps that draw their window through another process may not be closed in this mode. Blocklist
  mode is unchanged. The NVIDIA overlay is added to the programs StudyNook never closes.

## 1.5.10

- **A clearer welcome tour.** Four short phases (first session, block distractions, stay motivated,
  stay in control) in ten steps. Each step dims the screen and rings the real button or page it is
  talking about (Start, Apps, Websites and the pairing code, your companion, your streak). Press
  Esc or Skip at any time; replay it from Settings, under About. The ring uses the app's accent
  colour, pulses twice, then stays still, and does not animate if your system asks for reduced motion.
- **About page:** it now says StudyNook is open source (MIT) and has a "See the latest release"
  link. StudyNook never checks for updates by itself and does not contact any server; the link opens
  GitHub in your browser only when you click it.

## 1.5.9

- **StudyNook is now open source under the MIT License.** You can use, copy, modify and share it,
  including commercially, as long as you keep the copyright notice (Copyright (c) 2026 Amorgabab)
  and the license text. The app itself did not change; the installer now carries the MIT license.

## 1.5.8

- **The mini timer now drags by the pill and opens StudyNook from the egg.** Before, you dragged
  the egg and clicked anywhere else to open. Now you drag from anywhere on the pill except the egg,
  and clicking the egg brings StudyNook back.

## 1.5.7

- **Sites no longer stay blocked after you end a session and close StudyNook right away.** The browser
  extension keeps blocking if StudyNook disappears mid-focus (so End task cannot switch blocking off).
  It could not tell that from a clean quit, so ending a session and closing the app within a few
  seconds left sites blocked until the session's original end time. StudyNook now waits (up to 8
  seconds) for the extension's next check before it exits, and only in that situation.

## 1.5.6

- **Force-closing StudyNook during a session is now relaunched every time.**
  - A kill in the first ~2 seconds after the app opened was never relaunched, because the
    relaunch helper only started on a 2-second timer. It now starts as the app boots.
  - After the helper gave up once (5 relaunches in 10 minutes), later kills got no relaunch at all
    for the next 10 minutes. That budget is now cleared whenever you open the app yourself, and
    raised to 10 relaunches.
- **The blocked page tells the truth.** It said "Blocking is set to always on" whenever it had no
  countdown, which also covered a paused session and a closed StudyNook. It now says "Session
  paused · 1:59:02 left", "StudyNook is closed · blocking stays on", or "always on" only when that
  is really your setting. Times over an hour show as h:mm:ss.
- Browser extension 1.4.2 (new block-page text). After updating, reload the extension once from
  `chrome://extensions`.

## 1.5.5

- **Notes keep the last thing you typed.** Text typed less than half a second before closing
  StudyNook (X, Alt+F4 or tray Quit) was lost. It is now saved to disk as the window closes.
- **Reset all data now deletes attached PDFs too**, and importing data removes the PDFs of notes
  the import replaced. They used to stay in the data folder.
- **The 50,000-character note limit is visible.** Near the limit the word count becomes a
  character count, and a paste that does not fit says how much was left out. Before, the end of a
  longer note was cut off silently the next time StudyNook started.

## 1.5.4

- **New Notes page.** A notes list on one side (newest first, with search) and a large editor on
  the other. Every note has its own **Auto / LTR / RTL** text direction, so Arabic reads right to
  left and English left to right. You can attach PDFs to a note (button or drag and drop, up to 20
  of 50 MB each); they are copied into the data folder's `attachments` folder and open in your PDF
  app. Dropping a file anywhere else in the window no longer replaces the whole interface.

## 1.5.3

- **Session recovery fixed.** If StudyNook was force-closed twice during one session, the second
  recovery restarted the timer from the full length. It now keeps its place however many times
  it is killed. Ending a recovered session early also counts the minutes focused before the
  kill (it counted none). The saved session file is now written atomically, so a kill in the
  middle of a save can no longer corrupt it.
- **Taskbar icon fixed.** `StudyNook.exe` carried Electron's default atom icon (the build skipped
  editing the executable), so the taskbar, Start menu and file lists showed it instead of the
  StudyNook icon. The build now stamps the real icon and product name into the exe.
- **Mini timer fixed.** Clicking it now brings StudyNook back (it could only be dragged before:
  Electron swallows clicks on a drag region). Drag it by its icon instead. The faint square
  around it is gone, and it can no longer be dragged off the screen.
- Build tooling: electron-builder 24 → 26.18. This clears all `npm audit` findings (they
  affected the build machine, not the installed app). No change to how the app behaves.
- Added `THIRD-PARTY-NOTICES.md` (Electron, Lucide, Inter) and ship it with the installer.
- Added issue and pull request templates and this changelog.

## 1.5.2

- Electron 31 → 45 (security updates and a current Chromium).
- The Apps page banner now says "Iron lock is active" instead of "Iron focus is running",
  because the lock outlasts the session.

## 1.5.1

- Closing the window now quits StudyNook when nothing needs to keep running, so it no longer
  lingers in Task Manager. It still hides to the tray while a session runs, while the guard or
  website blocking is set to run "Always", or when Settings → General → "Keep running in the
  tray" is on.
- The Task box and the app name/process boxes now clear after you add something. They kept
  their text since the 1.5.0 draft-preservation change.

## 1.5.0

- **New interface** in English, Arabic (right to left), French and Spanish, with light, dark,
  auto and system themes, a Settings page with eight sections, in-app Help with search, and a
  welcome tour.
- **Student resilience:** a watchdog relaunches StudyNook if it is killed during a session,
  sessions are recovered after a crash or restart, and Iron sessions can only end early after
  a 60-second wait and typing a sentence.
- **Extension handling:** finds the Chrome extension automatically, warns when it goes
  missing during a session, and (for Iron sessions) can close the browser.
- **Faster and leaner:** `main.js` split into modules, fewer process scans while idle, the
  extension rewrites blocking rules only when they change, and the mini timer is updated by
  push instead of polling.
- ESLint, a Windows CI workflow, a contributor guide (`CLAUDE.md`) and a new README with a
  GitHub Pages site.
- New personal-use license: download and use for yourself, no redistribution.

## First release

- Focus timer (Pomodoro and free focus), tasks, notes, app blocking, website blocking through
  a companion Chrome extension, progress, achievements and a study companion.
