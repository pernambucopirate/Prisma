# Contributing to Prisma Player

Thanks for helping! Bug reports, translations, tests on other TV models and pull requests are all welcome.

## Reporting bugs

Open an [issue](https://github.com/pernambucopirate/Prisma-Player/issues) with:
- the TV model and year. *Settings › Your TV* in the app shows the model, firmware and Tizen version;
- the source you used (USB, network folder, link, Jellyfin) and the file format, if relevant (for example "MKV, HEVC 10-bit, DTS");
- what you did, what you expected and what happened. A photo of the screen helps a lot.

Reports of what **works** on other TV models are useful too.

## Translations

The interface texts are written in the code in Portuguese, the original language, through `T()`:
```js
T("Voltando {0} s", seconds)
```
The Portuguese text is the **key**. Each file in `js/lang/` maps the keys to one language:

| File | Language |
|---|---|
| (built in) | Português |
| `js/lang/en.js` | English |
| `js/lang/es.js` | Español |
| `js/lang/zh-CN.js` | 中文（简体） |
| `js/lang/hi.js` | हिन्दी |
| `js/lang/fr.js` | Français |
| `js/lang/ar.js` | العربية (right-to-left) |
| `js/lang/bn.js` | বাংলা |
| `js/lang/ru.js` | Русский |
| `js/lang/ur.js` | اردو (right-to-left) |

The current translations were made without native-speaker review, so corrections are very welcome.

Rules:
- Keep the placeholders `{0}`, `{1}`… You may change their order in the sentence.
- Keep HTML tags, and spaces at the start or end of a text, as they are.
- Keep "Prisma", "Jellyfin", codec and brand names untranslated.

Check your work with:
```bash
cd tools && npm install acorn acorn-walk && cd ..
node tools/i18n-keys.js
```
It lists missing keys, unused keys and broken placeholders for every language.

**To add a language:**
1. Create `js/lang/<code>.js` with `PRISMA_I18N.add('<code>', { … })`.
2. Add a line to `LANGS` in `js/i18n.js`, with its name, date locale and right-to-left flag.
3. Add the matching TMDB language in `js/tmdb.js` and the default subtitle/audio language in `js/settings.js`.

## Code

- **Plain ES5**, with no build step and no dependencies: the app must still run on 2015 TVs. Check with `npx acorn --ecma5 js/*.js`.
- APIs newer than Chromium 47 need a fallback in `js/polyfills.js` or a feature check.
- Never hard-code user-visible text: use `T("…")`. For dates, numbers and episode codes use `P.fmtDate`, `P.dec` and `P.epCode`.
- Ask `P.tv` (in `js/platform.js`) what the TV supports, instead of assuming a model.
- After editing `css/app.css`, regenerate the fallbacks:
  ```bash
  python3 tools/make-legacy-css.py
  python3 tools/make-rtl-css.py
  ```
- New files start with `SPDX-License-Identifier: GPL-3.0-or-later`.
- If you publish a fork, change the addresses in `js/links.js` and run `python3 tools/make-qr.py`.

You can test the interface in Chrome or Chromium by opening `index.html` at 1920×1080. To test a language, run `localStorage.setItem('prisma.uiLang','ar')` in the console and reload.

By contributing, you agree that your contributions are licensed under the GPL-3.0-or-later.
