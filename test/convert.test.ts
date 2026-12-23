/// <reference types="phaser" />
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { Spritesheet, Texture, TextureSource } from "pixi.js";
import type { SpritesheetData } from "pixi.js";
import {
	SpriteSheetError,
	parseGrid,
	parseSpriteSheet,
	parseTexturePacker,
	toPhaserAnimations,
	toPhaserAtlas,
	toPhaserSpritesheet,
	toPixiSpritesheet,
	toTexturePackerJSON,
} from "../src/index.js";
import type { SpriteSheet, TexturePackerFrame } from "../src/index.js";

const fixture = (path: string): Record<string, unknown> =>
	JSON.parse(readFileSync(new URL(`./fixtures/${path}`, import.meta.url), "utf8")) as Record<string, unknown>;

const array = fixture("texturepacker/array.json");
const rotated = fixture("texturepacker/rotated.json");
const aseprite = fixture("texturepacker/aseprite.json");
const walkExport = fixture("spritesheetgen/knight_walk.export.json");
const walkSheet = fixture("spritesheetgen/knight_walk.sheet.json");
const grid = (): SpriteSheet => parseGrid({ columns: 4, rows: 2, cellWidth: 16, cellHeight: 20, spacing: 2, offset: 1 });

describe("Phaser output", () => {
	it("writes multi-atlas JSON with one texture and every frame", () => {
		const atlas = toPhaserAtlas(parseTexturePacker(array));
		expect(atlas.meta).toEqual({ app: "TexturePacker", version: "7.0.0", image: "hero.png", format: "RGBA8888", size: { w: 128, h: 64 }, scale: "1" });
		expect(atlas.textures).toHaveLength(1);
		const { image, format, scale, size, frames } = atlas.textures[0]!;
		expect({ image, format, scale, size }).toEqual({ image: "hero.png", format: "RGBA8888", scale: "1", size: { w: 128, h: 64 } });
		expect(frames.map((f) => f.filename)).toEqual(["hero_idle.png", "hero_run_0.png", "hero_run_1.png"]);
		// A rotated frame goes back into the JSON upright, the way TexturePacker wrote it.
		expect(frames[2]).toEqual({
			filename: "hero_run_1.png",
			frame: { x: 60, y: 0, w: 28, h: 30 },
			rotated: true,
			trimmed: true,
			spriteSourceSize: { x: 1, y: 2, w: 28, h: 30 },
			sourceSize: { w: 32, h: 32 },
		});
		expect(frames[0]!.pivot).toEqual({ x: 0.5, y: 1 });
		// Defaults for sources that say less, and the image override.
		const bare = toPhaserAtlas(parseSpriteSheet({ frames: { a: { frame: { x: 0, y: 0, w: 8, h: 8 } } } }, { image: "a.png" }), { size: { w: 8, h: 8 } });
		expect(bare.meta).toEqual({ app: "phaser3-spritesheetgen-loader", version: "1.0", image: "a.png", format: "RGBA8888", size: { w: 8, h: 8 }, scale: "1" });
		expect(toPhaserAtlas(parseSpriteSheet(walkExport), { image: "walk.png" }).textures[0]!.image).toBe("walk.png");
	});

	it("writes animations in the shape of Phaser's own toJSON(): fromJSON() and create() take each entry", () => {
		const anims = toPhaserAnimations(parseTexturePacker(aseprite), "slime");
		expect(anims.globalTimeScale).toBe(1);
		expect(anims.anims[0]).toEqual({
			key: "walk",
			type: "frame",
			frames: [
				{ key: "slime", frame: "0", duration: 100 },
				{ key: "slime", frame: "1", duration: 50 },
				{ key: "slime", frame: "2", duration: 100 },
			],
			frameRate: 3000 / 250,
			repeat: -1,
		});
		expect(anims.anims[1]!.frames).toHaveLength(4);
		// A uniform grid carries no per-frame timing: the animation's frameRate drives it.
		expect(toPhaserAnimations(grid(), "tiles").anims[0]).toEqual({
			key: "default",
			type: "frame",
			frames: Array.from({ length: 8 }, (_, i) => ({ key: "tiles", frame: `frame_${String(i).padStart(2, "0")}` })),
			frameRate: 10,
			repeat: -1,
		});
		expect(() => toPhaserAnimations(grid(), "")).toThrow(/texture key/);
	});

	it("writes a spritesheet loader config for regular grids", () => {
		const config = toPhaserSpritesheet(grid(), { textureKey: "tiles" });
		expect(config.frameConfig).toEqual({ frameWidth: 16, frameHeight: 20, endFrame: 7, margin: 1, spacing: 2 });
		expect(config.animation).toEqual({ key: "default", frames: "tiles", frameRate: 10, repeat: -1 });
		expect(toPhaserSpritesheet(parseSpriteSheet(walkExport), { textureKey: "knight" })).toEqual({
			frameConfig: { frameWidth: 16, frameHeight: 20, endFrame: 7 },
			animation: { key: "knight_walk", frames: "knight", frameRate: 10, repeat: -1 },
		});
	});

	it("refuses what the spritesheet loader cannot express", () => {
		const hero = (): unknown => toPhaserSpritesheet(parseTexturePacker(array), { textureKey: "hero" });
		expect(() => hero()).toThrow(SpriteSheetError);
		expect(() => hero()).toThrow(/untrimmed, unrotated frames of one size/);
		failsCode("not-a-uniform-grid", () => toPhaserSpritesheet(parseGrid({ columns: 2, cellWidth: 8, cellHeight: 8, spacing: { x: 1, y: 3 } }), { textureKey: "t" }), /one margin and one spacing/);
		failsCode("not-a-uniform-grid", () => toPhaserSpritesheet(parseGrid({ columns: 2, cellWidth: 8, cellHeight: 8, offset: { x: 1, y: 3 } }), { textureKey: "t" }), /offset 1\/3/);
		const shifted = grid().frames.map((f, i) => (i === 3 ? { ...f, frame: { ...f.frame, x: f.frame.x + 1 } } : f));
		failsCode("not-a-uniform-grid", () => toPhaserSpritesheet({ ...grid(), frames: shifted }, { textureKey: "t" }), /do not form one regular grid/);
		const reversed = { ...grid(), frames: [...grid().frames].reverse() };
		failsCode("not-a-uniform-grid", () => toPhaserSpritesheet(reversed, { textureKey: "t" }), /do not form one regular grid/);
		const two = [{ name: "second", frames: ["frame_00"], frameRate: 10, loop: true }];
		failsCode("not-a-uniform-grid", () => toPhaserSpritesheet({ ...grid(), animations: two }, { textureKey: "t" }), /do not form one regular grid/);
	});
});

describe("PixiJS output", () => {
	it("writes spritesheet JSON that satisfies PixiJS's own SpritesheetData type", () => {
		const json = toPixiSpritesheet(parseTexturePacker(array));
		// Compile-time proof against the type shipped with pixi.js 8.
		const typed: SpritesheetData = json satisfies SpritesheetData;
		expect(typed.meta).toEqual({ app: "TexturePacker", version: "7.0.0", image: "hero.png", format: "RGBA8888", size: { w: 128, h: 64 }, scale: "1" });
		expect(json.animations).toEqual({ run: ["hero_run_0.png", "hero_run_1.png"], idle: ["hero_idle.png"] });
		expect(json.frames["hero_run_1.png"]).toEqual({
			frame: { x: 60, y: 0, w: 28, h: 30 },
			rotated: true,
			trimmed: true,
			spriteSourceSize: { x: 1, y: 2, w: 28, h: 30 },
			sourceSize: { w: 32, h: 32 },
		});
		// PixiJS calls the pivot an anchor and carries no timing.
		expect(json.frames["hero_idle.png"]!.anchor).toEqual({ x: 0.5, y: 1 });
		expect(JSON.stringify(json)).not.toMatch(/duration|frameRate|loop|pivot/);
	});

	it("is parsed by the real PixiJS Spritesheet class", async () => {
		const source = new TextureSource({ width: 128, height: 64 });
		const spritesheet = new Spritesheet({ texture: new Texture({ source }), data: toPixiSpritesheet(parseTexturePacker(array)) });
		await spritesheet.parse();
		expect(Object.keys(spritesheet.textures).sort()).toEqual(["hero_idle.png", "hero_run_0.png", "hero_run_1.png"]);
		// PixiJS swaps the axes itself and flags the rotation: frame is the region as it lies in the sheet.
		expect(spritesheet.textures["hero_run_1.png"]!.frame).toMatchObject({ x: 60, y: 0, width: 30, height: 28 });
		expect(spritesheet.textures["hero_run_1.png"]!.rotate).toBe(2);
		expect(spritesheet.animations.run!.map((t) => t.label)).toEqual(["hero_run_0.png", "hero_run_1.png"]);
		expect(spritesheet.animations.idle).toHaveLength(1);
	});

	it("hands PixiJS the on-its-side region of a real export's rotated frames", async () => {
		const source = new TextureSource({ width: 1896, height: 1279 });
		const spritesheet = new Spritesheet({ texture: new Texture({ source }), data: toPixiSpritesheet(parseSpriteSheet(rotated)) });
		await spritesheet.parse();
		expect(Object.keys(spritesheet.textures)).toHaveLength(10);
		const zero = spritesheet.textures["0.png"]!;
		expect(zero.frame).toMatchObject({ x: 740, y: 1071, width: 89, height: 73 });
		expect(zero.rotate).toBe(2);
		expect(zero.orig).toMatchObject({ width: 100, height: 100 });
		expect(spritesheet.textures["3.png"]!.frame).toMatchObject({ x: 1721, y: 1167, width: 69, height: 88 });
		expect(spritesheet.animations.score!.map((t) => t.label)).toEqual(["score-0.png"]);
	});
});

describe("TexturePacker output and round trips", () => {
	it("round-trips every format through TexturePacker JSON hash without loss", () => {
		const sheets = [array, aseprite, walkSheet, walkExport, rotated].map((source) => parseSpriteSheet(source)).concat(grid());
		for (const once of sheets) {
			const twice = parseSpriteSheet(toTexturePackerJSON(once));
			expect(twice.frames).toEqual(once.frames);
			expect(twice.animations).toEqual(once.animations);
			expect(twice.meta).toMatchObject({ image: once.meta.image, size: once.meta.size });
		}
		const written = toTexturePackerJSON(parseTexturePacker(aseprite));
		expect(written.meta).toMatchObject({ app: "aseprite", image: "slime.png", loop: true });
		// Its tags run at different rates: no single value to record.
		expect(written.meta).not.toHaveProperty("frameRate");
		const mixed = parseSpriteSheet(walkExport);
		expect(toTexturePackerJSON(mixed).meta).toMatchObject({ frameRate: 10, loop: true });
		mixed.animations.push({ ...mixed.animations[0]!, name: "slow", frameRate: 5, loop: false });
		expect(toTexturePackerJSON(mixed).meta).not.toHaveProperty("frameRate");
		expect(toTexturePackerJSON(mixed).meta).not.toHaveProperty("loop");
	});

	it("writes every frame of a real export back the way TexturePacker wrote it", () => {
		const sheet = parseSpriteSheet(rotated);
		const source = rotated.frames as Record<string, TexturePackerFrame>;
		const hash = toTexturePackerJSON(sheet).frames;
		const pixi = toPixiSpritesheet(sheet).frames;
		const atlas = Object.fromEntries(toPhaserAtlas(sheet).textures[0]!.frames.map(({ filename, ...frame }) => [filename, frame]));
		for (const [name, frame] of Object.entries(source)) {
			expect(hash[name], name).toEqual(frame);
			expect(pixi[name], name).toEqual(frame);
			expect(atlas[name], name).toEqual(frame);
		}
	});

	it("rejects hand-built sheets with duplicate names or dangling references", () => {
		const sheet = grid();
		failsCode("invalid-sheet", () => toTexturePackerJSON({ ...sheet, frames: [sheet.frames[0]!, sheet.frames[0]!] }), /Duplicate frame name/);
		failsCode("invalid-sheet", () => toPixiSpritesheet({ ...sheet, animations: [{ name: "a", frames: ["nope"], frameRate: 1, loop: true }] }), /unknown frame "nope"/);
		failsCode("invalid-sheet", () => toPhaserAnimations({ ...sheet, animations: [...sheet.animations, ...sheet.animations] }, "t"), /Duplicate animation name/);
	});
});

/** Runs Phaser's own source files against the generated JSON: its JSON parsers and Animation class need no DOM. */
describe("consumed by Phaser 3's real code", () => {
	const require = createRequire(import.meta.url);
	const JSONArray = require("phaser/src/textures/parsers/JSONArray.js") as (texture: unknown, index: number, json: unknown) => unknown;
	const JSONHash = require("phaser/src/textures/parsers/JSONHash.js") as (texture: unknown, index: number, json: unknown) => unknown;
	const Animation = require("phaser/src/animations/Animation.js") as new (manager: unknown, key: string, config: unknown) => {
		frames: Array<{ textureKey: string; textureFrame: string; duration: number }>;
		frameRate: number;
		repeat: number;
		duration: number;
	};
	interface PhaserFrame {
		width: number;
		height: number;
		rotated: boolean;
		u0: number;
		v0: number;
		u1: number;
		v1: number;
		data: { spriteSourceSize: { w: number; h: number }; sourceSize: { w: number; h: number } };
	};

	const Frame = require("phaser/src/textures/Frame.js") as new (texture: unknown, name: string, index: number, x: number, y: number, w: number, h: number) => PhaserFrame;

	/** What Phaser.Textures.Texture is to the real Frame class: its sources, and a map that add() fills with real Frames. */
	function phaserFrames(width: number, height: number, json: object, parser: typeof JSONArray) {
		const frames = new Map<string, PhaserFrame>();
		const texture = {
			frames,
			source: [{ width, height }],
			customData: {} as Record<string, unknown>,
			add(name: string, index: number, x: number, y: number, w: number, h: number) {
				if (frames.has(name)) return null;
				const frame = new Frame(texture, name, index, x, y, w, h);
				frames.set(name, frame);
				return frame;
			},
		};
		parser(texture, 0, json);
		return frames;
	}

	/** What Phaser.Textures.Texture looks like to its two JSON parsers. */
	function texture(width: number, height: number) {
		const frames = new Map<string, Record<string, unknown>>();
		return {
			frames,
			source: [{ width, height }],
			customData: {} as Record<string, unknown>,
			add(name: string, _index: number, x: number, y: number, w: number, h: number) {
				if (frames.has(name)) return null;
				const frame = {
					name,
					x,
					y,
					width: w,
					height: h,
					rotated: false,
					customPivot: false,
					pivotX: 0,
					pivotY: 0,
					setTrim(width: number, height: number, x: number, y: number, w: number, h: number) {
						Object.assign(this, { trim: { width, height, x, y, w, h } });
					},
					updateUVsInverted() {
						Object.assign(this, { uvsInverted: true });
					},
				};
				frames.set(name, frame);
				return frame;
			},
		};
	}

	it("multi-atlas JSON goes through the JSONArray parser", () => {
		const atlas = toPhaserAtlas(parseTexturePacker(array));
		const t = texture(128, 64);
		JSONArray(t, 0, atlas);
		// Phaser adds "__BASE" for the whole sheet itself.
		expect([...t.frames.keys()].filter((k) => k !== "__BASE")).toEqual(["hero_idle.png", "hero_run_0.png", "hero_run_1.png"]);
		expect(t.frames.get("hero_run_1.png")).toMatchObject({ x: 60, y: 0, width: 28, height: 30, rotated: true, uvsInverted: true, trim: { width: 32, height: 32, x: 1, y: 2, w: 28, h: 30 } });
		expect(t.frames.get("hero_idle.png")).toMatchObject({ customPivot: true, pivotX: 0.5, pivotY: 1 });
	});

	it("makes Phaser 3's real Frame sample the height × width region of a rotated frame", () => {
		// The sprite is 73×89; the texture coordinates Phaser derives run 89 wide and 73 high.
		for (const parser of [JSONArray, JSONHash]) {
			const json = parser === JSONArray ? toPhaserAtlas(parseSpriteSheet(rotated)) : toTexturePackerJSON(parseSpriteSheet(rotated));
			const zero = phaserFrames(1896, 1279, json, parser).get("0.png")!;
			expect([zero.width, zero.height, zero.rotated, zero.data.spriteSourceSize.w, zero.data.spriteSourceSize.h], parser.name).toEqual([73, 89, true, 73, 89]);
			expect([zero.u0, zero.v0, zero.u1, zero.v1], parser.name).toEqual([(740 + 89) / 1896, 1071 / 1279, 740 / 1896, (1071 + 73) / 1279]);
			const plain = phaserFrames(1896, 1279, json, parser).get("3.png")!;
			expect([plain.rotated, plain.u0, plain.v0, plain.u1, plain.v1], parser.name).toEqual([false, 1721 / 1896, 1167 / 1279, (1721 + 69) / 1896, (1167 + 88) / 1279]);
		}
	});

	it("TexturePacker hash goes through the JSONHash parser (what loader.atlas() uses for inline data)", () => {
		const t = texture(128, 20);
		JSONHash(t, 0, toTexturePackerJSON(parseSpriteSheet(walkSheet)));
		expect(t.frames.size).toBe(9);
		expect(t.frames.get("knight_walk_07")).toMatchObject({ x: 112, y: 0, width: 16, height: 20, customPivot: true });
		expect(t.customData.animations).toEqual({ knight_walk: expect.any(Array) });
	});

	it("animations go through the Animation class with their timing intact", () => {
		const manager = { textureManager: { getFrame: () => ({}) } };
		const anims = toPhaserAnimations(parseTexturePacker(aseprite), "slime").anims;
		// Compile-time proof: every entry is a valid `anims.create()` config.
		const configs: Phaser.Types.Animations.Animation[] = anims;
		expect(configs).toHaveLength(3);
		const walk = new Animation(manager, "walk", anims[0]);
		expect(walk.frames.map((f) => [f.textureKey, f.textureFrame, f.duration])).toEqual([
			["slime", "0", 100],
			["slime", "1", 50],
			["slime", "2", 100],
		]);
		expect([walk.frameRate, walk.repeat, walk.duration]).toEqual([12, -1, 250]);
		const once = new Animation(manager, "walk", toPhaserAnimations(parseSpriteSheet(walkExport), "knight").anims[0]);
		expect([once.frameRate, once.repeat, once.frames[0]!.duration]).toEqual([10, -1, 0]);
	});
});

function failsCode(code: SpriteSheetError["code"], run: () => unknown, pattern: RegExp): void {
	try {
		run();
	} catch (e) {
		expect((e as SpriteSheetError).code).toBe(code);
		expect((e as Error).message).toMatch(pattern);
		return;
	}
	throw new Error(`expected a ${code} error`);
}