# Third-party notices

StudyNook is distributed under the [MIT License](LICENSE). It includes the
third-party components below, which keep their own licenses. Their notices are reproduced here
as those licenses require. The installer carries a copy of this file in its `resources` folder.

| Component | Used for | License |
|---|---|---|
| [Electron](https://www.electronjs.org) | App runtime (includes Chromium and Node.js) | MIT |
| [Lucide](https://lucide.dev) icons | Interface icons (generated into `app/shared/icons.js`) | ISC (portions MIT, from Feather) |
| [Inter](https://github.com/rsms/inter) typeface | Interface font, bundled as `.woff2` | SIL Open Font License 1.1 |
| Sound effects by Universfield, GFX Sounds and Waterway Music | Achievement, level-up and stage-up sounds in `app/ui/sfx/` (level-matched) | See below |

Development tools that are not shipped to users (electron-builder, ESLint and their
dependencies) keep their own licenses and are not covered here.

---

## Electron — MIT License

Copyright (c) Electron contributors
Copyright (c) 2013-2020 GitHub Inc.

Permission is hereby granted, free of charge, to any person obtaining a copy of this software
and associated documentation files (the "Software"), to deal in the Software without
restriction, including without limitation the rights to use, copy, modify, merge, publish,
distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the
Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or
substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING
BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM,
DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

Electron bundles Chromium, Node.js and other components under their own licenses. Their full
notices ship with the app in `LICENSES.chromium.html`, and Electron's own license in
`LICENSE.electron.txt`, both next to `StudyNook.exe` in the install folder.

---

## Lucide — ISC License

ISC License

Copyright (c) for portions of Lucide are held by Cole Bemis 2013-2022 as part of Feather (MIT).
All other copyright (c) for Lucide are held by Lucide Contributors 2022.

Permission to use, copy, modify, and/or distribute this software for any purpose with or
without fee is hereby granted, provided that the above copyright notice and this permission
notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH REGARD TO THIS
SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE
AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT,
NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR
PERFORMANCE OF THIS SOFTWARE.

### Feather — MIT License

Copyright (c) 2013-2017 Cole Bemis

Permission is hereby granted, free of charge, to any person obtaining a copy of this software
and associated documentation files (the "Software"), to deal in the Software without
restriction, including without limitation the rights to use, copy, modify, merge, publish,
distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the
Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or
substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING
BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM,
DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

---

## Inter — SIL Open Font License 1.1

Copyright 2016 The Inter Project Authors (https://github.com/rsms/inter)

This Font Software is licensed under the SIL Open Font License, Version 1.1. The full license
text is in [`studynook/app/ui/fonts/OFL-Inter.txt`](studynook/app/ui/fonts/OFL-Inter.txt) and is
bundled with the app next to the font files. It is also available with a FAQ at
https://openfontlicense.org.

---

## Sound effects

The three reward sounds in `studynook/app/ui/sfx/` are level-matched versions of:

- `levelup.mp3`: "Level Up 06" by Universfield
- `stageup.mp3`: "Level up transition" by GFX Sounds
- `achievement.mp3`: "Achievement unlocked" by Waterway Music

They remain the property of their authors and are used under the terms of the site they were
downloaded from.
