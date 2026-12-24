# Plan: multi-language builds for dendry-chat

Status: implemented and tested on a copy of the game. Now committed. The game itself was rebuilt.

All engine changes are now in `dendry-chat`. 

Scope: the engine (`dendry-chat-2`) and the small follow-up changes in a game project (`managecomplexity-9`).

---

## 1. What you get

A game project keeps its normal `source/` folder (the default language) and adds one folder per translation:

```
my-game/
  source/                 default language, declares "language: en-US" in info.dry
    info.dry
    scenes/...
    qdisplays/...
  source_de-DE/           German, only the files that are translated
    scenes/1_home.scene.dry
    scenes/2_intro.scene.dry
  source_fr-FR/
    ...
  out/
    game.json             default language (unchanged, as today)
    game_en-US.json       same content as game.json, under its tag
    game_de-DE.json
    game_fr-FR.json
    html/
      core.js             default language (unchanged, as today)
      core.en-US.js
      core.de-DE.js
      core.fr-FR.js
      languages.js        generated list of built languages
      i18n.js, game.js, index.html, game.css   (your files, never overwritten)
```

| Command | Builds |
| --- | --- |
| `make-html` | default language only: `game.json`, `core.js`, and `core.en-US.js` once `info.dry` declares the language |
| `make-html --lang de-DE` | default + German |
| `make-html --lang de-DE,fr-FR` | default + German + French |
| `make-html --lang de` / `--lang DE` | default + German (short forms work when they match exactly one folder) |
| `make-html --lang all` | default + every `source_*` folder found |

`compile` gets the same `--lang` option. `run`, `random-test` and `make-book` keep working on the default language.

---

## 2. Things I found while reading the code

These shape the design, and the first one has to be fixed before anything else.

### 2.1 `info.dry` was silently ignored on Windows (fixed)

`lib/parsers/compiler.js` detected the info file with `/(^|\/)info\.dry$/`. On Windows the paths coming from `dive` use backslashes, so the test never matched and the file was skipped without an error.

Evidence: both `managecomplexity-9/out/game.json` and `dendry-chat-2/out/game.json` start with `{"scenes":` and contain no game-level `"title"`, `"author"` or `"firstScene"`. The game only worked because `firstScene` falls back to `root`.

Fixed in 4.1. What changes for the game once it is built with the fixed engine:

- `game.title` is defined at runtime, so the engine's own localStorage keys for display settings change from `undefined_animate`, `undefined_dark_mode`, ... to `Manage Complexity_animate`, ... Returning players get the default settings once.
- Save slots are not affected, because `out/html/game.js` uses its own hard-coded `TITLE`. The game defines no achievements, so nothing is lost there.
- `dendry run` works on Windows again. It prints `game.title` on start and crashed while the title was missing.

### 2.2 `i18n.js` only understood two-letter codes (fixed)

`normalizeLang()` cut everything to two characters and `SUPPORTED_LANGS` was hard-coded to `['en', 'de']`. It also checked the `<html lang>` attribute before the browser language. Since `index.html` hard-codes `lang="en"`, the browser language was never reached, so a German visitor got English on the first visit.

Both are fixed in 5.3.

### 2.3 Saves and languages

A save is the engine state: scene id, qualities, visit counts and the rendered text of the current page. Scene ids come from file names.

Decision: players do not switch language in the middle of a game, so the current save and load code stays as it is and no reload handling is needed. Translations should still keep the same file, section, tag and quality names as the default language, and the build checks that (4.6), because a translation whose ids drift is a different game and hard to maintain.

### 2.4 The engine is small, the game data is big

In `managecomplexity-9`, `out/game.json` is 340 KB and the whole `out/html/core.js` is 377 KB, so the game data is by far the largest part of the bundle. Writing one full `core.<lang>.js` per language (as you proposed) therefore costs little compared to splitting engine and data into two files. So: keep your naming, no split.

---

## 3. Design decisions

1. **Folder convention:** `source_<tag>` next to `source/`. The tag is a BCP 47 language tag (`de-DE`, `en-US`, `pt-BR`, `de`). Tags are normalised (`de-de` becomes `de-DE`), so folder casing does not matter.

2. **Translations are overlays, not full copies.** For each file path, the file in `source_<tag>/` wins; anything missing there is taken from `source/`. An untranslated scene simply appears in the default language. Translators can go file by file and the game stays playable.

3. **`info.dry` is read from `source/` only.** A language folder must not contain its own `info.dry` (it is ignored with a warning). Reason: the engine uses `game.title` for localStorage keys, so a translated title would split achievements per language. The visible page title is already translated in `i18n.js` (`pageTitle`, `gameTitle`).

4. **The default language is declared in `source/info.dry`** with a new optional property:

   ```
   title: Manage Complexity
   author: ManageComplexity
   language: en-US
   first-scene: root
   ```

   Without `--lang` the property is optional and nothing changes. With `--lang` it is required, and the build stops with a message saying which line to add.

5. **Every compiled game knows its language.** The build writes `"language": "de-DE"` into each `game_<tag>.json`, available at runtime as `dendryUI.game.language`.

6. **Old outputs stay.** `out/game.json` and `out/html/core.js` are always the default language. Existing templates, `run`, `random-test`, `make-book` and old `index.html` files keep working untouched.

7. **The build tells the page which languages exist** through a generated `out/html/languages.js`. No hard-coded language list in `i18n.js` any more.

8. **Structure check, warnings only.** After compiling a translation, the build compares it with the default language and warns when scene ids differ or when non-text properties (`on-arrival`, `view-if`, `go-to`, `tags`, option targets, ...) differ.

---

## 4. Engine changes (`dendry-chat-2`), all done

| File | Change |
| --- | --- |
| `lib/parsers/compiler.js` | `info.dry` is now found on Windows paths too. |
| `lib/lang.js` (new) | `normalizeTag`: `de-de` and `DE_de` become `de-DE`. |
| `lib/parsers/validators.js`, `lib/parsers/info.js` | New optional `language` property in `info.dry`. |
| `lib/cli/utils.js` | `findLanguageDirs`, `resolveLanguages` (handles `all`, lists, short forms), `fetchLayeredContent` (translation file wins, rest falls back, `info.dry` only from `source/`), and `isUpToDate` accepts several folders. |
| `lib/cli/cmd/compile.js` | `--lang` option. One build per language; writes `out/game.json` and `out/game_<tag>.json`; stamps `language` into each game; runs the structure check. |
| `lib/cli/parity.js` (new) | The structure check: warns when a translation changes ids, tags or logic. Stored sentences may be translated, compared values may not. |
| `lib/cli/cmd/make-html.js` | `--lang` option. Compresses the engine once, writes `core.<tag>.js` per language and fills `languages.js`. |
| `lib/templates/html/default/languages.js` (new) | Template for the generated language list. |
| `test/test_cli_lang.js` (new), `test/test_parsers_info.js`, `test/files/test_game/source_de-DE/` | 35 new tests. |
| `README.md` | New "Translations" section. |

One difference from the first draft of this plan: `core.<tag>.js` is written for every language the build knows the tag of, also in a plain `make-html` without `--lang`. Otherwise `languages.js` would list `en-US` while only `core.js` exists, and the page would start with a failed request.

`run`, `random-test` and `make-book` are unchanged and use the default language.

### Test results

- New tests: 32 in `test_cli_lang.js` and 3 in `test_parsers_info.js`, all passing.
- `test_parsers_compiler.js`: 53 passing. Before the `info.dry` fix one of them failed on Windows.
- Failing before and after my changes, unrelated to them: 2 in `test_parsers_validators.js`, 1 in `test_parsers_dry.js`, 1 in `test_engine.js`; `test_doc.js` and `test_ui_cli.js` stop with an error. See the table in section 8.

Tested on a copy of the game with three German sample scenes:

- `compile --lang all` writes `game.json`, `game_en-US.json`, `game_de-DE.json`. The German file has the translated scenes and English for the rest.
- A renamed section and a translated `"org"` each produce a warning. A translated title, text or stored sentence does not.
- `--lang all` without `language:` in `info.dry` stops with a message that says which line to add.
- `--lang de`, `--lang DE,en-us` work; `--lang fr` reports the available languages.
- `make-html --lang all` writes `core.js`, `core.en-US.js`, `core.de-DE.js`, `languages.js`.

---

## 5. Game project changes (`managecomplexity-9`), all done

| File | Change |
| --- | --- |
| `source/info.dry` | `language: en-US` added. |
| `out/html/index.html` | Loads `languages.js` before `i18n.js`. |
| `out/html/i18n.js` | Full language tags; order is saved choice, browser language, page language; language list from `languages.js` with fallback `['en']`; buttons for missing languages are hidden; 11 new keys for the AI scene in English and German. |
| `source/scenes/23_holtext_ai.scene.dry` | The fixed texts are gone from the script. It asks `i18n.js` for them (`aiImproving`, `aiReviewLabel`, ...). The AI instructions end with a translatable sentence that sets the language of the review (`aiPromptLanguage`) and use a translatable example review (`aiNeutralReview`). |
| `AGENTS.md` | Rules 5 to 8: speaker prefixes, translation folders, stored sentences in logic lines, compared values stay English. The build command (rule 4) is unchanged by decision. |

Checked in a browser on the built copy:

- A German browser gets `core.de-DE.js`, the German interface and the translated home scene on the first visit. No errors.
- The language buttons switch to English and back, and the choice survives a reload.
- With `core.de-DE.js` removed, the page falls back to `core.en-US.js` instead of staying blank.
- In German, the AI scene shows its German messages. Only the failure path was exercised, because the test server has no AI endpoint. The real request, with the new language instruction, has not been run.

Until the game is rebuilt with the `dendry-chat-2` CLI, `out/html/languages.js` does not exist. The page then logs one failed request for it and behaves as before (English only).

### Build command

By decision, `AGENTS.md` rule 4 and `package.json` keep pointing at `../dendry-chat`. To build with the new engine, call it by hand from the game folder:

```
bun run ../dendry-chat-2/lib/cli/main.js make-html --lang all
```

A build without `--lang` rewrites `languages.js` with only the default language, so the page stops offering German until the next `--lang` build.

### Rules for translators

- Keep file names, `@section` ids, tags and quality names.
- Translate `title`, `subtitle`, `unavailable-subtitle`, the text content, and text inside HTML (`aria-label`, `placeholder`).
- Translate sentences that logic lines store, for example `on-arrival: rb_human = "Friends, neighbours and local community"`. About 215 such lines exist in 25 scene files.
- Never translate values that conditions compare against: `player` (`one`, `group`, `org`) and `sector` (`business`, `publicservice`, `policymaking`, `nonprofit`, `industry`, `education`, `culture`, `agriculture`).
- Never translate the speaker prefixes (`Me: `, `Facilyn: `, `Vendor: `, `Paper: `, `Image: `, ...).
- No `info.dry` in a translation folder.

---

## 6. Known limits and open points

1. **Stale files.** Deleting a `source_fr-FR` folder leaves `out/game_fr-FR.json` and `out/html/core.fr-FR.js` behind. They are harmless, because `languages.js` no longer lists French, but have to be deleted by hand.
2. **Deleting a single translated file** does not change any file date, so the up-to-date check will not notice. Use `-f` once after removing files from a language folder.
3. **`i18n.js` lives only in the game project.** If other games should get it, move it into the engine template as `+i18n.js` (the `+` means it is created once and never overwritten).

Decided, so not open any more:

- Languages are not switched in the middle of a game. Save, load and the page reload on language change stay as they are.
- `run` and `random-test` only handle the default language. Random testing is not in use at the moment.

---

## 7. What is left

1. Rebuild the game with the `dendry-chat-2` CLI (see section 5). The first build recompiles by itself, because `info.dry` changed. done, I moved the changes to dendry-chat!
2. Create `source_de-DE/` and translate the scenes.
3. Commit the changes in both repositories.

---

## 8. Test files that already failed before this work

Run one file at a time with Bun 1.2.21 on Windows. All five gave the same result on the unchanged code. The table is taken from those recorded runs.

| Test file | Result | Failing test | Recorded error | Cause |
| --- | --- | --- | --- | --- |
| `test/test_parsers_validators.js` | 108 passing, 2 failing | "passes on magic eval errors" (once for predicates, once for actions) | Expected `Unexpected token 'case'`, got `Unexpected keyword 'case'. Expected a closing '}' after a function body.` (recorded for the first one) | Bun words the error differently than Node. |
| `test/test_parsers_dry.js` | 78 passing, 1 failing | "copes with full paths" | `expected true to be false` | Probably Unix paths in the test, not confirmed. |
| `test/test_engine.js` | 144 passing, 1 failing | "should report malformed JSON" | Expected `Unexpected token a in JSON at position 31`, got `JSON Parse error: Unexpected identifier "a"` | Bun words the error differently than Node. |
| `test/test_doc.js` | stops with an error | check that every property is documented | `expected 'call' be present in the docs` | A real gap: the property `call` is missing in the docs. Not related to Bun or Windows. |
| `test/test_ui_cli.js` | stops with an error | not recorded | `expected true to be false` | Not investigated. |

A sixth file, `test/test_parsers_compiler.js`, had 1 failing test before this work. The `info.dry` fix (2.1) solved it, and it now has 53 passing.
