import { SpriteSheetError } from "./error.js";
import { indexFrames, resolveAnimations, uprightRect } from "./frames.js";
import { resolveOptions } from "./options.js";
import { compareFrameNames } from "./order.js";
import {
	Context,
	SHEET,
	array,
	asObject,
	describe,
	integer,
	isRecord,
	object,
	point,
	positive,
	rect,
	size,
	text,
} from "./validate.js";
import type { Rect, Size, SpriteFrame, SpriteSheet, SpriteSheetMeta, TexturePackerJSON, TexturePackerParseOptions } from "./types.js";

/** Frame rate of sources that carry no timing. */
export const DEFAULT_FRAME_RATE = 10;

/**
 * Parses TexturePacker JSON (hash or array), Aseprite JSON (hash plus `meta.frameTags`)
 * and single-image Phaser multi-atlas JSON.
 */
export function parseTexturePacker(source: string | object, options: TexturePackerParseOptions = {}): SpriteSheet {
	const json = asObject(source);
	const opts = resolveOptions(options);
	const defaultName =
		options.defaultAnimationName === undefined ? undefined : text(options.defaultAnimationName, new Context("invalid-option", "options.defaultAnimationName"));
	const frames = readFrames(json);
	// A pivot given as an option applies to frames whose source has none.
	if (opts.pivot) for (const [i, f] of frames.entries()) if (!f.pivot) frames[i] = { ...f, pivot: opts.pivot };
	const firstTexture = Array.isArray(json.textures) ? json.textures[0] : undefined;
	const meta = readMeta(json, opts.image, isRecord(firstTexture) ? firstTexture : undefined);
	if (meta.sheet.size) checkInside(frames, meta.sheet);
	const index = indexFrames(frames);
	const loop = opts.loop ?? meta.loop ?? true;
	const animations = readLists(json, frames, defaultName, options.sortFrames === true).map(([name, names]) => {
		const members = names.map((frameName) => {
			const frame = index.get(frameName);
			if (!frame) throw new SpriteSheetError("invalid-sheet", `Animation "${name}" references unknown frame "${frameName}".`);
			return frame;
		});
		return {
			name,
			frames: names,
			frameRate: opts.frameRate ?? meta.frameRate ?? rateFrom(members) ?? DEFAULT_FRAME_RATE,
			loop,
		};
	});
	return { meta: meta.sheet, frames, animations };
}

function readMeta(json: Record<string, unknown>, optionImage: string | undefined, texture: Record<string, unknown> | undefined) {
	const raw = isRecord(json.meta) ? json.meta : {};
	const ctx = SHEET.at("meta");
	let image = optionImage;
	if (image === undefined && texture !== undefined) image = text(texture.image, SHEET.at("textures[0].image"));
	if (image === undefined) {
		if (raw.image === undefined)
			throw new SpriteSheetError("invalid-sheet", "The sheet does not name its image (meta.image is missing); pass { image } to set it.");
		image = text(raw.image, ctx.at("image"));
	}
	const str = (key: string): string | undefined => {
		const value = raw[key];
		return typeof value === "string" ? value : undefined;
	};
	const app = str("app");
	const version = str("version");
	const format = str("format");
	const scale = str("scale");
	const sheetSize = raw.size === undefined ? undefined : size(raw.size, ctx.at("size"));
	const sheet: SpriteSheetMeta = {
		image,
		...(sheetSize && { size: sheetSize }),
		...(app && { app }),
		...(version && { version }),
		...(format && { format }),
		...(scale && { scale }),
	};
	return {
		sheet,
		frameRate: raw.frameRate === undefined ? undefined : positive(raw.frameRate, ctx.at("frameRate")),
		loop: typeof raw.loop === "boolean" ? raw.loop : undefined,
	};
}

function checkInside(frames: SpriteFrame[], meta: SpriteSheetMeta): void {
	const { w, h } = meta.size!;
	for (const { name, frame } of frames)
		if (frame.x + frame.w > w || frame.y + frame.h > h)
			throw new SpriteSheetError("invalid-sheet", `Frame "${name}" extends outside the ${w}×${h} sheet "${meta.image}".`);
}

function readFrames(json: Record<string, unknown>): SpriteFrame[] {
	let raw: unknown = json.frames;
	let label = "frames";
	// Phaser's multi-atlas JSON wraps TexturePacker's array format in a `textures` array.
	if (Array.isArray(json.textures)) {
		if (json.textures.length !== 1)
			throw new SpriteSheetError("invalid-sheet", `Only single-image atlases are supported; "textures" has ${json.textures.length} entries.`);
		raw = object(json.textures[0], SHEET.at("textures[0]")).frames;
		label = "textures[0].frames";
	}
	const entries: Array<[unknown, unknown]> = [];
	if (isRecord(raw)) for (const entry of Object.entries(raw)) entries.push(entry);
	else if (Array.isArray(raw)) for (const data of raw) entries.push([isRecord(data) ? data.filename : undefined, data]);
	else if (raw === undefined) throw new SpriteSheetError("invalid-sheet", `Missing "${label}".`);
	else throw new SpriteSheetError("invalid-sheet", `"${label}" must be an object (JSON hash) or an array (JSON array) of frames, got ${describe(raw)}.`);
	if (entries.length === 0) throw new SpriteSheetError("invalid-sheet", `"${label}" is empty.`);
	return entries.map(([name, data]) => readFrame(name, data));
}

function readFrame(name: unknown, data: unknown): SpriteFrame {
	const frameName = text(name, SHEET.at("frame name"));
	const ctx = SHEET.at(`frame "${frameName}"`);
	const src = object(data, ctx);
	// TexturePacker describes a rotated frame upright: frame.w and frame.h are the sprite's own size.
	const upright = rect(src.frame, ctx.at("frame"));
	const rotated = src.rotated === true;
	const trimmed = src.trimmed === true;
	// Packed rotated, the frame lies on its side in the sheet, where it takes up height × width.
	const frame: Rect = rotated ? { x: upright.x, y: upright.y, w: upright.h, h: upright.w } : upright;
	// Only a trimmed frame says where it sits in its untrimmed image (Aseprite writes string sizes otherwise).
	let sourceSize: Size;
	let spriteSourceSize: Rect;
	if (trimmed) {
		sourceSize = size(src.sourceSize, ctx.at("sourceSize"));
		spriteSourceSize = rect(src.spriteSourceSize, ctx.at("spriteSourceSize"));
		const { w, h } = upright;
		if (spriteSourceSize.w !== w || spriteSourceSize.h !== h)
			ctx.fail(
				`spriteSourceSize (${spriteSourceSize.w}×${spriteSourceSize.h}) must match the frame (${w}×${h}${rotated ? ", as TexturePacker writes a rotated frame: upright" : ""})`,
			);
		if (spriteSourceSize.x + w > sourceSize.w || spriteSourceSize.y + h > sourceSize.h)
			ctx.fail(`the trimmed frame (${w}×${h} at ${spriteSourceSize.x},${spriteSourceSize.y}) does not fit inside sourceSize (${sourceSize.w}×${sourceSize.h})`);
	} else {
		sourceSize = { w: upright.w, h: upright.h };
		spriteSourceSize = { x: 0, y: 0, w: upright.w, h: upright.h };
	}
	const rawPivot = src.pivot ?? src.anchor;
	const rawDuration = src.duration;
	return {
		name: frameName,
		frame,
		rotated,
		trimmed,
		spriteSourceSize,
		sourceSize,
		...(rawPivot != null && { pivot: point(rawPivot, ctx.at(src.pivot != null ? "pivot" : "anchor")) }),
		...(rawDuration != null && { duration: positive(rawDuration, ctx.at("duration")) }),
	};
}

function readLists(
	json: Record<string, unknown>,
	frames: SpriteFrame[],
	defaultName: string | undefined,
	sort: boolean,
): Array<[string, string[]]> {
	if (json.animations !== undefined) {
		const ctx = SHEET.at("animations");
		return Object.entries(object(json.animations, ctx)).map(([name, list]) => {
			const names = array(list, ctx.at(name)).map((frame) => text(frame, ctx.at(name)));
			if (names.length === 0) ctx.at(name).fail("must list at least one frame");
			return [text(name, ctx.at("name")), names] as const;
		});
	}
	const meta = isRecord(json.meta) ? json.meta : {};
	if (meta.frameTags !== undefined) {
		// Aseprite: tags index into the frame order.
		return array(meta.frameTags, SHEET.at("meta.frameTags")).map((tag) => {
			const t = object(tag, SHEET.at("meta.frameTags[]"));
			const name = text(t.name, SHEET.at("meta.frameTags[].name"));
			const tagCtx = SHEET.at(`meta.frameTags "${name}"`);
			const from = integer(t.from, tagCtx.at("from"), 0);
			const to = integer(t.to, tagCtx.at("to"), 0);
			if (to < from || to >= frames.length) tagCtx.fail(`must cover existing frames (from ${from} to ${to} of ${frames.length})`);
			const direction = t.direction ?? "forward";
			if (direction !== "forward" && direction !== "reverse" && direction !== "pingpong")
				tagCtx.at("direction").fail(`must be "forward", "reverse" or "pingpong", got ${describe(direction)}`);
			const names = frames.slice(from, to + 1).map((f) => f.name);
			if (direction === "reverse") names.reverse();
			else if (direction === "pingpong") names.push(...names.slice(1, -1).reverse());
			return [name, names] as const;
		});
	}
	const ordered = sort ? [...frames].sort((a, b) => compareFrameNames(a.name, b.name)) : frames;
	return [[defaultName ?? "default", ordered.map((f) => f.name)]];
}

/** Frame rate implied by per-frame durations, in ms. */
function rateFrom(frames: SpriteFrame[]): number | undefined {
	let total = 0;
	let timed = 0;
	for (const { duration } of frames)
		if (duration !== undefined) {
			total += duration;
			timed++;
		}
	return timed === 0 ? undefined : (1000 * timed) / total;
}

/** TexturePacker JSON hash: what Phaser's `loader.atlas()` and most engines read directly. */
export function toTexturePackerJSON(sheet: SpriteSheet): TexturePackerJSON {
	const animations = resolveAnimations(sheet);
	const frames: TexturePackerJSON["frames"] = {};
	for (const f of indexFrames(sheet.frames).values())
		frames[f.name] = {
			frame: uprightRect(f),
			rotated: f.rotated,
			trimmed: f.trimmed,
			spriteSourceSize: { ...f.spriteSourceSize },
			sourceSize: { ...f.sourceSize },
			...(f.pivot && { pivot: { ...f.pivot } }),
			...(f.duration !== undefined && { duration: f.duration }),
		};
	const rates = new Set(sheet.animations.map((a) => a.frameRate));
	const loops = new Set(sheet.animations.map((a) => a.loop));
	const format = sheet.meta.format ?? "RGBA8888";
	return {
		frames,
		animations: Object.fromEntries(animations.map(({ animation, frames }) => [animation.name, frames.map((f) => f.name)])),
		meta: {
			app: sheet.meta.app ?? "phaser3-spritesheetgen-loader",
			version: sheet.meta.version ?? "1.0",
			image: sheet.meta.image,
			format,
			...(sheet.meta.size && { size: { ...sheet.meta.size } }),
			scale: sheet.meta.scale ?? "1",
			...(rates.size === 1 && { frameRate: sheet.animations[0]!.frameRate }),
			...(loops.size === 1 && { loop: sheet.animations[0]!.loop }),
		},
	};
}
