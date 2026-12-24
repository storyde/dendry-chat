![Dendry](http://dendry.org/img/logo_64.png) Dendry
======

[![Build Status](https://travis-ci.org/dendry/dendry.svg?branch=master)](https://travis-ci.org/dendry/dendry)
[![Dependencies Status](https://david-dm.org/dendry/dendry.svg)](https://david-dm.org/dendry/dendry)
[![Test Coverage](https://coveralls.io/repos/dendry/dendry/badge.png?branch=master)](https://coveralls.io/r/dendry/dendry)

This is a new project aimed at developing a suite of command line
tools and a common file format for hypertext interactive fiction.

**The best way to get started with dendry is to read [smhwr's guide](https://smwhr.notion.site/Getting-started-with-Dendry-188e7e39a961497fb2d0a0deee0c21a0).**

To install:

`npm install -g .`

To create a new project:

`dendry new [project name]`

To create a playable html/js from a dendry project:

`dendry make-html`

## Translations

A game can be built in several languages. The `source` directory holds the default language. Each translation lives in a directory next to it, named `source_<language tag>`:

```
my-game/
  source/              default language
    info.dry
    scenes/...
  source_de-DE/        German
    scenes/intro.scene.dry
```

To set this up:

1. Say which language the `source` directory is written in, with a `language` property in `source/info.dry`:

   ```
   title: My Game
   author: Jo Doe
   language: en-US
   ```

2. Copy a file into the translation directory, keeping its path and file name (`source/scenes/intro.scene.dry` becomes `source_de-DE/scenes/intro.scene.dry`), and translate the texts in it. Files that are not in the translation directory are taken from `source`, so a translation can grow file by file. `info.dry` is only read from `source`.

3. Build with `--lang`:

   | Command | Builds |
   | --- | --- |
   | `dendry make-html` | the default language |
   | `dendry make-html --lang de-DE` | the default language and German |
   | `dendry make-html --lang de-DE,fr-FR` | the default language, German and French |
   | `dendry make-html --lang all` | the default language and every `source_*` directory |

   A part of a tag is enough when it fits exactly one directory (`--lang de`). `dendry compile` takes the same option.

What the build writes:

- `out/game.json` is always the default language. With `--lang`, every language also gets `out/game_<tag>.json`.
- `out/html/core.js` is always the default language. Every language with a known tag also gets `out/html/core.<tag>.js`.
- `out/html/languages.js` lists the languages of the last build, as `window.dendryLanguages = {"default": "en-US", "available": ["en-US", "de-DE"]}`. A page can read it to decide which `core.<tag>.js` to load. The default template loads `core.js` and does not switch languages on its own.
- Each compiled game carries its language, available in the browser as `dendryUI.game.language`.

A translation has to keep the structure of the default language: the same file names, section ids, tags, qualities and logic. Only texts change. The build prints a warning when a translation differs in anything else, for example when a section was renamed or a value that conditions compare against (`view-if: player = "org"`) was translated. Text that logic merely stores (`on-arrival: name = "Friends and neighbours"`) may be translated.

`run`, `random-test` and `make-book` use the default language.


## Dendry scene keywords

These are elements that can be used following a scene declaration. A scene declaration is a line that contains `@scene_name`.

Note: all of these can be written in camelCase or dash-between-words.

```
    title: string
    subtitle: string
    unavailable-subtitle: string
    view-if: boolean expression
    choose-if: boolean expression
    on-arrival: semicolon-separated list of commands
    on-departure: semicolon-separated list of commands
    go-to: name of scene, or semicolon-separated list of the format 'scene1 if <condition>'
    tags: comma-separated list of tags
    max-visits: int
    priority: int (I'm not sure how this works yet)
    frequency: I'm not sure how this works yet

    is-special: boolean
    set-bg: path to background image, or hex color
    set-jump: name of scene
```

## Special scene names

`prevScene` - always goes to the previous scene.

`jumpScene` - always goes to the scene designated by the last `set-jump` command.

`backSpecialScene` - goes to the previous scene visited before entering the last visited special scene (a special scene is designated by `is-special: true`).


## Dendry syntax reference

All of these are elements that can be used in the body text.

```
    *some words* - emphasis
    **some words** - strong emphasis
    > paragraph - quotation
    >> paragraph - attribution
    = paragraph - heading
    // + <newline> - manual line break
    <blank line> - paragraph break
    --- - horizontal rule / break
    [some words] - hidable section
    [+ foo : bar +] - insert quality value with optional qdisplay
    [? if condition: text ?] - conditional display of text
    {!<span class="foo">aaa</span>!} - raw html
    #comment - comment
```

## Examples

Displaying variables in text: `[+ var +]`

Varying text based on a condition: `[? if var = 1 : something ?]`

Basic scene example:

```
title: scene0
go-to: scene1

# this is the start of the .scene.dry file.

@scene1
title: Scene
subtitle: subtitle of the scene
unavailable-subtitle: scene cannot be selected
view-if: var1 = 1 and (var2 = 2 or var3 = 3)
choose-if: var4 = 4
on-arrival: v2 = 1; v3 = 3; vs = "abc"
tags: start, tag1, tag2
new-page: true
max-visits: 2

Content goes here.

var1: [+ var1 +]

vs: [+ vs +]

[? if var1 = 1 : aaaaa ?]

# these are links

- @scene2: Choice 1
- @scene3: Choice 2


@scene2

Content for scene2 goes here.

@scene3

Content for scene3 goes here.
```

Including javascript in `on-arrival`: `{! Q['var1'] = Math.cos(Math.PI/4); !}`

Including javascript in `view-if`: `{! return ((Q['a'] || 0)===(Q['b'] || 0)); !}`


## Debugging

In the browser, the state is stored as `dendryUI.dendryEngine.state`. Qualities are at `dendryUI.dendryEngine.state.qualities`. You can use these variables in the browser console to inspect or alter the current state of the game.


## Random testing in dendry

To run random tests in dendry, run `dendry random-test -nruns <number of runs> -d game_data --choices_dump choices --scenes_dump scenes`

To see all the command-line options, run `dendry random-test -h`



## Example projects with source code

Given the current sparsity of the documentation, a good way to learn dendry is to read through the source code of existing games.

[Bee by Emily Short](https://github.com/aucchen/bee)

[Pageant by Autumn Chen](https://github.com/aucchen/pageant)

[New Year's Eve, 2019 by Autumn Chen](https://github.com/aucchen/new-years-eve-2019)

For a list of currently known dendry projects, see [IFDB](https://ifdb.org/search?searchfor=system:dendry).
