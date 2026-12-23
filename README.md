# phaser3-spritesheetgen-loader

Converts sprite sheet data into configs Phaser 3 and PixiJS load directly. It reads the PNG + JSON exports of [SpriteSheetGen](https://spritesheetgen.com/) (see its [Unity and Phaser import guide](https://spritesheetgen.com/guides/unity-phaser-sprite-sheet-import/)), but any TexturePacker JSON or plain uniform grid works just as well.

- Reads **TexturePacker JSON** (hash and array), **Aseprite JSON** (hash with `frameTags`), single-image **Phaser multi-atlas JSON**, a **SpriteSheetGen `export.json`**, or a **uniform grid** you describe in code.
- Writes **Phaser 3 multi-atlas JSON**, **Phaser animation configs** (`anims.fromJSON()` / `anims.create()`), a **Phaser spritesheet loader config** for regular grids, **PixiJS spritesheet JSON** and **TexturePacker JSON hash**.
- Zero dependencies, ES modules, fully typed. It never touches the network or the file system: pass objects in, get objects out.

```sh
npm install github:terror668/phaser3-spritesheetgen-loader
```

## Phaser 3 in ten lines

```js
import { readFileSync } from "node:fs"; // or fetch() the two files yourself
import { parseSpriteSheet, toPhaserAnimations, toTexturePackerJSON } from "phaser3-spritesheetgen-loader";

const sheet = parseSpriteSheet(readFileSync("assets/knight_walk/sheet.json", "utf8"));

function preload() {
  // Inline atlas data: the same JSON that this.load.atlas(key, url, "sheet.json") reads from disk.
  this.load.atlas("knight_walk", "assets/knight_walk/sheet.png", toTexturePackerJSON(sheet));
}

function create() {
  // After the texture exists. Adds every animation: key, frames, frameRate, repeat.
  this.anims.fromJSON(toPhaserAnimations(sheet, "knight_walk"));
  this.add.sprite(200, 200, "knight_walk").play("knight_walk");
}
```

`preloadPhaserAtlas(scene.load, sheet, { key, url })` and `createPhaserAnims(scene.anims, sheet, key)` wrap the two calls above.

Only have `export.json` and the PNG? `parseSpriteSheet` detects the format, so the same code works. A raw grid PNG needs the cell layout:

```js
const sheet = parseSpriteSheet(exportJson);                     // { frameWidth, frameHeight, columns, rows, fps, animationName, settings.ends }
const grid = parseGrid({ columns: 8, rows: 2, cellWidth: 32, cellHeight: 32, frameRate: 12, animationName: "run" });
```

A regular grid can skip the atlas and use Phaser's own spritesheet loader:

```js
const { frameConfig, animation } = toPhaserSpritesheet(sheet, { textureKey: "knight_walk" });
this.load.spritesheet("knight_walk", "assets/knight_walk/sheet.png", frameConfig); // preload()
this.anims.create(animation);                                                    // create()
```

To load the atlas from a file instead, write the multi-atlas JSON next to the PNG and call `this.load.multiatlas("knight_walk", "assets/knight_walk/atlas.json", "assets/knight_walk/")`.

## PixiJS v8

```js
import { Assets, Spritesheet, Texture } from "pixi.js";
import { parseSpriteSheet, toPixiSpritesheet } from "phaser3-spritesheetgen-loader";

const sheet = parseSpriteSheet(exportJson);
const texture = await Assets.load("assets/knight_walk/sheet.png");
const spritesheet = new Spritesheet({ texture, data: toPixiSpritesheet(sheet) });
await spritesheet.parse();
spritesheet.animations.knight_walk; // Texture[] in playback order; play them with AnimatedSprite
```

## What maps to what

| Source | Frame names | Animation | Timing | Pivot |
| --- | --- | --- | --- | --- |
| TexturePacker hash / array | `filename` (or the hash key) | `animations` block, else one `default` animation over every frame | per-frame `duration` in ms, else `frameRate` (default 10) | `pivot` or `anchor` |
| Aseprite JSON | hash key | `meta.frameTags` (`forward`, `reverse`, `pingpong`) | per-frame `duration` | none |
| SpriteSheetGen `export.json` | `<animationName>_00…` | `animationName` | `fps` | none (`{ pivot }` option) |
| `parseGrid()` | `<framePrefix>00…` | `animationName` | `frameRate` | `pivot` option |

- **Loop**: a looping animation becomes `repeat: -1`, a one-off move `repeat: 0`. `export.json` marks a move that plays once with `settings.ends: true`; a SpriteSheetGen `sheet.json` with `meta.loop: false`.
- **Rotated frames.** TexturePacker describes a `rotated: true` frame upright: its `frame.w`/`h` are the sprite's own size, and in the sheet it lies on its side, taking up `h × w`. A parsed frame carries that on-its-side rectangle; every writer puts it back upright.
- **Phaser**: pivots stay normalised (0..1), trimmed frames keep `sourceSize` and `spriteSourceSize`, rotated frames are written back upright, which is what Phaser's parsers expect. The tests feed the output to Phaser 3.90.0's own `JSONArray` / `JSONHash` parsers and its `Frame` and `Animation` classes.
- **PixiJS**: the pivot is written as `anchor`; PixiJS carries no timing, so `animations` are frame-name lists. The tests parse the output with PixiJS 8's `Spritesheet` class.
- Every parser validates its input and throws a `SpriteSheetError` whose message names the failing value (`frames.hero.frame.w: must be a number ≥ 1, got 0`), with a stable `code` (`invalid-json`, `unknown-format`, `invalid-sheet`, `invalid-option`, `not-a-uniform-grid`).

## API

```ts
parseSpriteSheet(source: string | object, options?) : SpriteSheet   // detects the format
parseTexturePacker(source, options?)             : SpriteSheet   // { frameRate?, loop?, image?, pivot?, defaultAnimationName?, sortFrames? }
parseExportManifest(source, options?)            : SpriteSheet   // SpriteSheetGen export.json
parseGrid({ columns, rows?, frameCount?, spacing?, offset?, cellWidth?, cellHeight?, size?, image?,
            framePrefix?, animationName?, frameRate?, loop?, pivot? }) : SpriteSheet

toPhaserAtlas(sheet, { image?, size? }?)         : PhaserAtlasJSON        // loader.multiatlas()
toPhaserAnimations(sheet, textureKey)            : PhaserAnimsJSON        // anims.fromJSON(); each entry fits anims.create()
toPhaserSpritesheet(sheet, { textureKey })       : PhaserSpritesheetConfig// loader.spritesheet() + anims.create(); regular grids only
toPixiSpritesheet(sheet)                         : PixiSpritesheetJSON    // new Spritesheet({ texture, data })
toTexturePackerJSON(sheet)                       : TexturePackerJSON      // loader.atlas(key, url, data) and most engines

preloadPhaserAtlas(loader, sheet, { key, url })   // preload()
createPhaserAnims(anims, sheet, textureKey)      // create()
```

A `SpriteSheet` is `{ meta, frames, animations }`: frames carry `name`, `frame` (x, y, w, h), `rotated`, `trimmed`, `spriteSourceSize`, `sourceSize` and optional `pivot` / `duration`; animations carry `name`, `frames` (names in playback order), `frameRate` and `loop`. A parsed `frame` is the rectangle as the frame lies in the sheet, so it is `h × w` for a rotated frame.

Sources without animation data get one animation named `default` holding every frame. Pass `sortFrames: true` to order those frames by name, digit runs compared as numbers (`walk_2` before `walk_10`).

## Development

```sh
npm install
npm test        # vitest: 34 tests, including runs through Phaser's and PixiJS's real code
npm run typecheck
npm run build
```

The SpriteSheetGen fixtures under `test/fixtures/spritesheetgen/` were written by the current exporter from an original geometric animation. `test/fixtures/texturepacker/rotated.json` keeps ten frames of a real TexturePacker export (five of them rotated) with their numbers unchanged.

## License

[MIT](LICENSE)
