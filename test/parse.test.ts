import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
	DEFAULT_FRAME_RATE,
	SpriteSheetError,
	compareFrameNames,
	parseExportManifest,
	parseGrid,
	parseSpriteSheet,
	parseTexturePacker,
	toPhaserAtlas,
	toPhaserAnimations,
	toPixiSpritesheet,
} from "../src/index.js";
import type { TexturePackerFrame } from "../src/index.js";

const fixture = (path: string): Record<string, unknown> =>
	JSON.parse(readFileSync(new URL(`./fixtures/${path}`, import.meta.url), "utf8")) as Record<string, unknown>;

const walkExport = fixture("spritesheetgen/knight_walk.export.json");
const walkSheet = fixture("spritesheetgen/knight_walk.sheet.json");
const attackExport = fixture("spritesheetgen/knight_attack.export.json");
const attackSheet = fixture("spritesheetgen/knight_attack.sheet.json");
const array = fixture("texturepacker/array.json");
const rotated = fixture("texturepacker/rotated.json");
const aseprite = fixture("texturepacker/aseprite.json");
const multiatlas = fixture("phaser/multiatlas.json");

const fails = (code: SpriteSheetError["code"], run: () => unknown, pattern?: RegExp): void => {
	try {
		run();
	} catch (e) {
		expect(e).toBeInstanceOf(SpriteSheetError);
		expect((e as SpriteSheetError).code).toBe(code);
		if (pattern) expect((e as SpriteSheetError).message).toMatch(pattern);
		return;
	}
	throw new Error(`expected a ${code} error`);
};

describe("SpriteSheetGen fixtures (written by the real exporter)", () => {
	it("reads export.json as a uniform grid named after the animation", () => {
		const sheet = parseSpriteSheet(walkExport);
		expect(sheet.meta).toEqual({ image: "sheet.png", size: { w: 128, h: 20 } });
		expect(sheet.frames.map((f) => f.name)).toEqual(Array.from({ length: 8 }, (_, i) => `knight_walk_${String(i).padStart(2, "0")}`));
		expect(sheet.frames[3]!.frame).toEqual({ x: 48, y: 0, w: 16, h: 20 });
		expect(sheet.frames[3]).not.toHaveProperty("pivot");
		expect(sheet.animations).toEqual([{ name: "knight_walk", frames: sheet.frames.map((f) => f.name), frameRate: 10, loop: true }]);
	});

	it("reads sheet.json (TexturePacker hash) with the same rectangles, plus pivot and timing", () => {
		const fromExport = parseSpriteSheet(walkExport);
		const sheet = parseSpriteSheet(walkSheet);
		expect(sheet.frames.map((f) => f.frame)).toEqual(fromExport.frames.map((f) => f.frame));
		expect(sheet.meta).toMatchObject({ image: "sheet.png", size: { w: 128, h: 20 }, app: "sprite-studio", format: "RGBA8888", scale: "1" });
		expect(sheet.frames[0]!.pivot).toEqual({ x: 0.5, y: 0.9 });
		expect(sheet.frames.every((f) => f.duration === 100)).toBe(true);
		expect(sheet.animations[0]).toMatchObject({ name: "knight_walk", frameRate: 10, loop: true });
	});

	it("treats settings.ends / meta.loop as a move that plays once", () => {
		expect(parseSpriteSheet(attackExport).animations[0]).toMatchObject({ name: "knight_attack", frameRate: 10, loop: false });
		expect(parseSpriteSheet(attackSheet).animations[0]).toMatchObject({ name: "knight_attack", loop: false });
		const grid = parseSpriteSheet(attackExport);
		expect(grid.frames[5]!.frame).toEqual({ x: 16, y: 20, w: 16, h: 20 });
		expect(grid.meta.size).toEqual({ w: 64, h: 40 });
	});

	it("maps a one-off move to repeat: 0 and a loop to repeat: -1", () => {
		expect(toPhaserAnimations(parseSpriteSheet(attackExport), "hero").anims[0]).toMatchObject({ repeat: 0 });
		expect(toPhaserAnimations(parseSpriteSheet(walkExport), "hero").anims[0]).toMatchObject({ repeat: -1 });
	});
});

describe("parseTexturePacker", () => {
	it("reads the JSON array format: names, trim, rotation, anchor as pivot, animations in order", () => {
		const sheet = parseTexturePacker(array);
		expect(sheet.frames.map((f) => f.name)).toEqual(["hero_idle.png", "hero_run_0.png", "hero_run_1.png"]);
		const [idle, run0, run1] = sheet.frames;
		expect(idle!).toMatchObject({ frame: { x: 0, y: 0, w: 32, h: 32 }, trimmed: false, rotated: false, pivot: { x: 0.5, y: 1 } });
		expect(run0!).toMatchObject({ trimmed: true, spriteSourceSize: { x: 2, y: 2, w: 28, h: 30 }, sourceSize: { w: 32, h: 32 } });
		// TexturePacker writes this frame 28×30, upright; in the sheet it lies on its side, 30 wide and 28 high.
		expect(run1!).toMatchObject({ rotated: true, trimmed: true, frame: { x: 60, y: 0, w: 30, h: 28 } });
		expect(sheet.animations.map((a) => [a.name, a.frames, a.frameRate, a.loop])).toEqual([
			["run", ["hero_run_0.png", "hero_run_1.png"], DEFAULT_FRAME_RATE, true],
			["idle", ["hero_idle.png"], DEFAULT_FRAME_RATE, true],
		]);
	});

	it("builds one default animation when the source has none, optionally in natural name order", () => {
		const names = { ...array, animations: undefined, frames: [arrayFrame("b_10"), arrayFrame("b_2"), arrayFrame("a")] } as Record<string, unknown>;
		expect(parseTexturePacker(names).animations).toEqual([{ name: "default", frames: ["b_10", "b_2", "a"], frameRate: 10, loop: true }]);
		expect(parseTexturePacker(names, { sortFrames: true }).animations[0]!.frames).toEqual(["a", "b_2", "b_10"]);
		expect(parseTexturePacker(names, { defaultAnimationName: "all", frameRate: 24, loop: false }).animations[0]).toMatchObject({ name: "all", frameRate: 24, loop: false });
		expect(compareFrameNames("walk_10", "walk_9")).toBeGreaterThan(0);
		expect(compareFrameNames("walk_10", "walk_10")).toBe(0);
	});

	it("reads Aseprite frameTags: forward, reverse and ping-pong", () => {
		const sheet = parseTexturePacker(aseprite);
		expect(sheet.frames.map((f) => f.duration)).toEqual([100, 50, 100, 100]);
		// No frame rate anywhere: taken from the per-frame durations (4 frames in 350 ms).
		expect(sheet.animations[0]).toMatchObject({ name: "walk", frames: ["0", "1", "2"], frameRate: 3000 / 250 });
		expect(sheet.animations[1]!.frames).toEqual(["0", "1", "2", "1"]);
		expect(sheet.animations[2]!.frames).toEqual(["3", "2", "1"]);
	});

	it("prefers meta.frameRate over durations, and options over the source", () => {
		const withRate = { ...aseprite, meta: { ...(aseprite.meta as object), frameRate: 12, loop: false } } as Record<string, unknown>;
		expect(parseTexturePacker(withRate).animations[0]).toMatchObject({ frameRate: 12, loop: false });
		expect(parseTexturePacker(withRate, { frameRate: 30, loop: true }).animations[0]).toMatchObject({ frameRate: 30, loop: true });
	});

	it("reads a single-texture Phaser multi-atlas JSON", () => {
		const sheet = parseSpriteSheet(multiatlas);
		expect(sheet.meta).toEqual({ image: "hero.png", size: { w: 128, h: 64 }, app: "TexturePacker", version: "7.0.0", format: "RGBA8888", scale: "1" });
		expect(sheet.frames[0]).toMatchObject({ name: "hero_idle.png", pivot: { x: 0.5, y: 1 } });
		expect(parseTexturePacker(JSON.stringify(multiatlas)).frames).toEqual(sheet.frames);
	});

	it("accepts options.image and options.pivot for sources without them", () => {
		const sheet = parseTexturePacker({ frames: { a: { frame: { x: 0, y: 0, w: 8, h: 8 } } } }, { image: "tiles.png", pivot: { x: 0.5, y: 1 } });
		expect(sheet.meta.image).toBe("tiles.png");
		expect(sheet.frames[0]!.pivot).toEqual({ x: 0.5, y: 1 });
		expect(sheet.meta).not.toHaveProperty("size");
	});
});

// A reduced copy of a real TexturePacker export (meta.app "https://www.codeandweb.com/texturepacker"):
// its rotated frames carry the sprite's own width and height, and lie on their side in the sheet.
describe("rotated frames, as TexturePacker writes them", () => {
	const source = rotated.frames as Record<string, TexturePackerFrame>;

	it("reads a rotated frame upright and lays it on its side in the sheet", () => {
		const byName = new Map(parseSpriteSheet(rotated).frames.map((f) => [f.name, f] as const));
		expect(byName.get("0.png")).toEqual({
			name: "0.png",
			frame: { x: 740, y: 1071, w: 89, h: 73 },
			rotated: true,
			trimmed: true,
			spriteSourceSize: { x: 13, y: 6, w: 73, h: 89 },
			sourceSize: { w: 100, h: 100 },
		});
		// An untrimmed frame takes its size from the JSON frame, the upright way round.
		expect(byName.get("errormeterbar.png")).toMatchObject({ frame: { x: 331, y: 1262, w: 300, h: 8 }, trimmed: false, sourceSize: { w: 8, h: 300 } });
		for (const [name, { frame, rotated: onSide }] of Object.entries(source))
			expect(byName.get(name)?.frame, name).toEqual(onSide ? { x: frame.x, y: frame.y, w: frame.h, h: frame.w } : frame);
	});

	it("reads the same frames from the array and the multi-atlas layouts", () => {
		const wrap = { textures: [{ image: "hero.png", format: "RGBA8888", size: { w: 128, h: 64 }, scale: "1", frames: array.frames }] };
		expect(parseTexturePacker(wrap).frames).toEqual(parseTexturePacker(array).frames);
	});

	it("measures a rotated frame against the sheet as it lies in it", () => {
		// 8×300 at y 1262 would leave a sheet 1279 high; on its side it is 300×8 and fits.
		expect(() => parseSpriteSheet(rotated)).not.toThrow();
		const meta = (w: number, h: number) => ({ ...rotated, meta: { ...(rotated.meta as object), size: { w, h } } });
		fails("invalid-sheet", () => parseSpriteSheet(meta(1896, 1269)), /Frame "errormeterbar\.png" extends outside the 1896×1269 sheet/);
		fails("invalid-sheet", () => parseSpriteSheet(meta(630, 1279)), /Frame "0\.png" extends outside the 630×1279 sheet/);
	});

	it("rejects a spriteSourceSize that is not the upright frame", () => {
		// Swapping the axes of a rotated frame is not how TexturePacker writes one.
		const swapped = { frames: { "0.png": { ...source["0.png"], spriteSourceSize: { x: 13, y: 6, w: 89, h: 73 } } }, meta: { image: "sprites.png" } };
		fails("invalid-sheet", () => parseTexturePacker(swapped), /spriteSourceSize \(89×73\) must match the frame \(73×89, as TexturePacker writes a rotated frame: upright\)/);
	});
});

describe("parseGrid", () => {
	it("cuts cells row by row with zero-padded names and derives the sheet size", () => {
		const sheet = parseGrid({ columns: 4, rows: 3, frameCount: 6, cellWidth: 16, cellHeight: 20, spacing: 2, offset: 1, framePrefix: "slime_", animationName: "idle", frameRate: 12 });
		expect(sheet.meta).toEqual({ image: "sheet.png", size: { w: 1 * 2 + 4 * 16 + 3 * 2, h: 1 * 2 + 3 * 20 + 2 * 2 } });
		expect(sheet.frames).toHaveLength(6);
		expect(sheet.frames[0]!.frame).toEqual({ x: 1, y: 1, w: 16, h: 20 });
		expect(sheet.frames[1]!.frame).toEqual({ x: 19, y: 1, w: 16, h: 20 });
		expect(sheet.frames[4]).toMatchObject({ name: "slime_04", frame: { x: 1, y: 23, w: 16, h: 20 }, trimmed: false, rotated: false });
		expect(sheet.animations).toEqual([{ name: "idle", frames: sheet.frames.map((f) => f.name), frameRate: 12, loop: true }]);
	});

	it("derives the cell size from the sheet size and pads indexes for long sheets", () => {
		const sheet = parseGrid({ columns: 12, rows: 2, size: { w: 130, h: 40 }, frameCount: 11 });
		expect(sheet.frames[0]!.frame).toMatchObject({ w: 10, h: 20 });
		expect(sheet.frames[0]!.name).toBe("frame_00");
		expect(sheet.frames[10]!.name).toBe("frame_10");
		expect(sheet.meta.size).toEqual({ w: 130, h: 40 });
	});

	it("rejects grids that cannot exist", () => {
		fails("invalid-option", () => parseGrid({ columns: 0 }), /columns: must be an integer ≥ 1, got 0/);
		fails("invalid-option", () => parseGrid({ columns: 4, cellWidth: 10 }), /cellWidth and cellHeight must be given together/);
		fails("invalid-option", () => parseGrid({ columns: 4, rows: 2 }), /Give either the cell size/);
		fails("invalid-option", () => parseGrid({ columns: 4, rows: 2, cellWidth: 10, cellHeight: 10, frameCount: 9 }), /frameCount \(9\) exceeds the 4×2 grid/);
		fails("invalid-option", () => parseGrid({ columns: 4, cellWidth: 10, cellHeight: 10, size: { w: 39, h: 10 } }), /does not fit inside the 39×10 sheet/);
		fails("invalid-option", () => parseGrid({ columns: 4, size: { w: 3, h: 10 } }), /No room for 4×1 cells/);
		fails("invalid-option", () => parseGrid({ columns: 4, cellWidth: 8, cellHeight: 8, spacing: -1 }), /spacing: must be an integer ≥ 0/);
		fails("invalid-option", () => parseGrid({ columns: 4, cellWidth: 8, cellHeight: 8, frameRate: 0 }), /frameRate: must be a number > 0/);
		fails("invalid-option", () => parseGrid({ columns: 4, cellWidth: 8, cellHeight: 8, loop: "yes" as unknown as boolean }), /loop: must be a boolean/);
		fails("invalid-option", () => parseGrid({ columns: 4, cellWidth: 8, cellHeight: 8, animationName: "" }), /animationName: must be a non-empty string/);
		fails("invalid-option", () => parseGrid({ columns: 4, cellWidth: 8, cellHeight: 8, image: "" }), /image: must be a non-empty string/);
		fails("invalid-option", () => parseGrid({ columns: 4, cellWidth: 8, cellHeight: 8, pivot: { x: Number.NaN, y: 0 } }), /pivot\.x: must be a finite number/);
		fails("invalid-option", () => parseExportManifest(walkExport, { frameRate: -1 }), /options\.frameRate/);
	});
});

describe("parseSpriteSheet detection and errors", () => {
	it("tells which formats it recognises", () => {
		expect(parseSpriteSheet(walkExport).frames).toHaveLength(8);
		expect(parseSpriteSheet(array).frames).toHaveLength(3);
		fails("unknown-format", () => parseSpriteSheet({ hello: "world" }), /Unrecognised sprite sheet JSON/);
		fails("invalid-json", () => parseSpriteSheet("{nope"), /Invalid JSON/);
		fails("invalid-json", () => parseSpriteSheet("[1, 2]"), /must be an object, got an array/);
	});

	it("names the frame, animation or option that is wrong", () => {
		fails("invalid-sheet", () => parseTexturePacker({ frames: {} }), /"frames" is empty/);
		fails("invalid-sheet", () => parseTexturePacker({ frames: 3 }), /"frames" must be an object \(JSON hash\) or an array/);
		fails("invalid-sheet", () => parseTexturePacker({ frames: [] }), /is empty/);
		fails("invalid-sheet", () => parseTexturePacker({ frames: { a: { frame: { x: 0, y: 0, w: 0, h: 8 } } } }), /frame "a"\.frame\.w: must be a number ≥ 1, got 0/);
		fails("invalid-sheet", () => parseTexturePacker({ frames: [{ filename: "a", frame: { x: 0, y: 0, w: 8, h: 8 } }, { filename: "a", frame: { x: 8, y: 0, w: 8, h: 8 } }], meta: { image: "x.png" } }), /Duplicate frame name "a"/);
		fails("invalid-sheet", () => parseTexturePacker({ frames: { a: { frame: { x: 0, y: 0, w: 8, h: 8 } } }, animations: { walk: ["a", "zzz"] } }, { image: "x.png" }), /Animation "walk" references unknown frame "zzz"/);
		fails("invalid-sheet", () => parseTexturePacker({ frames: { a: { frame: { x: 0, y: 0, w: 8, h: 8 } } }, animations: { walk: [] } }, { image: "x.png" }), /animations\.walk: must list at least one frame/);
		fails("invalid-sheet", () => parseTexturePacker({ frames: { a: { frame: { x: 0, y: 0, w: 8, h: 8 } } }, animations: { walk: "a" } }, { image: "x.png" }), /animations\.walk: must be an array/);
		fails("invalid-sheet", () => parseTexturePacker({ frames: { a: { frame: { x: 0, y: 0, w: 8, h: 8 } } } }), /does not name its image/);
		fails("invalid-sheet", () => parseTexturePacker({ frames: { a: { frame: { x: 0, y: 0, w: 8, h: 8 } } }, meta: { image: "x.png", frameRate: 0 } }), /meta\.frameRate: must be a number > 0/);
		fails("invalid-sheet", () => parseTexturePacker({ frames: { a: { frame: { x: 0, y: 0, w: 8, h: 8 } } }, meta: { image: "x.png", size: { w: 4, h: 8 } } }), /Frame "a" extends outside the 4×8 sheet/);
		fails("invalid-sheet", () => parseTexturePacker({ frames: [{ filename: "", frame: { x: 0, y: 0, w: 8, h: 8 } }] }), /frame name: must be a non-empty string/);
		fails("invalid-sheet", () => parseTexturePacker({ frames: { a: { frame: { x: 0, y: 0, w: 8, h: 8 }, trimmed: true, spriteSourceSize: { x: 0, y: 0, w: 6, h: 8 }, sourceSize: { w: 8, h: 8 } } } }, { image: "x.png" }), /spriteSourceSize \(6×8\) must match the frame \(8×8\)/);
		fails("invalid-sheet", () => parseTexturePacker({ frames: { a: { frame: { x: 0, y: 0, w: 8, h: 8 }, trimmed: true, spriteSourceSize: { x: 4, y: 0, w: 8, h: 8 }, sourceSize: { w: 8, h: 8 } } } }, { image: "x.png" }), /does not fit inside sourceSize/);
		fails("invalid-sheet", () => parseTexturePacker({ textures: [1, 2] }), /Only single-image atlases/);
		fails("invalid-sheet", () => parseTexturePacker({ ...aseprite, meta: { ...(aseprite.meta as object), frameTags: [{ name: "x", from: 1, to: 9 }] } }), /must cover existing frames/);
		fails("invalid-sheet", () => parseTexturePacker({ ...aseprite, meta: { ...(aseprite.meta as object), frameTags: [{ name: "x", from: 0, to: 1, direction: "sideways" }] } }), /direction/);
		fails("invalid-sheet", () => parseExportManifest({ ...walkExport, frameCount: 99 }), /frameCount \(99\) exceeds/);
		fails("invalid-sheet", () => parseExportManifest({ ...walkExport, width: 64 }), /does not fit inside the 64×20 sheet/);
		fails("invalid-sheet", () => parseExportManifest({ ...walkExport, fps: 0 }), /fps: must be a number > 0/);
		fails("unknown-format", () => parseExportManifest(array), /Not a SpriteSheetGen export\.json/);
	});
});

describe("offline and dependency free", () => {
	it("never touches the network while parsing and converting", () => {
		const fetch = vi.spyOn(globalThis, "fetch");
		vi.stubGlobal("XMLHttpRequest", class {
			constructor() {
				throw new Error("network access");
			}
		});
		vi.stubGlobal("WebSocket", class {
			constructor() {
				throw new Error("network access");
			}
		});
		const sheet = parseSpriteSheet(walkSheet);
		toPhaserAtlas(sheet);
		toPhaserAnimations(sheet, "hero");
		toPixiSpritesheet(sheet);
		expect(fetch).not.toHaveBeenCalled();
		vi.unstubAllGlobals();
		fetch.mockRestore();
	});
});

function arrayFrame(filename: string): Record<string, unknown> {
	return { filename, frame: { x: 0, y: 0, w: 8, h: 8 }, rotated: false, trimmed: false, spriteSourceSize: { x: 0, y: 0, w: 8, h: 8 }, sourceSize: { w: 8, h: 8 } };
}
