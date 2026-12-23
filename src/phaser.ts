import { SpriteSheetError } from "./error.js";
import { indexFrames, resolveAnimations } from "./frames.js";
import type {
	PhaserAnimationFrame,
	PhaserAnimsJSON,
	PhaserAtlasJSON,
	PhaserAtlasTexture,
	PhaserSpritesheetConfig,
	PhaserSpritesheetFrameConfig,
	Size,
	SpriteSheet,
} from "./types.js";
import { toTexturePackerJSON } from "./texturepacker.js";

export interface PhaserAtlasOptions {
	/** Sheet image file name, overriding the parsed one. */
	image?: string;
	/** Sheet image size, for sources that do not declare it. */
	size?: Size;
}

/** Phaser multi-atlas JSON: the file format `loader.multiatlas(key, url, path)` reads. */
export function toPhaserAtlas(sheet: SpriteSheet, options: PhaserAtlasOptions = {}): PhaserAtlasJSON {
	const image = options.image ?? sheet.meta.image;
	const format = sheet.meta.format ?? "RGBA8888";
	const scale = sheet.meta.scale ?? "1";
	const size = options.size ?? sheet.meta.size;
	const texture: PhaserAtlasTexture = {
		image,
		format,
		...(size && { size: { ...size } }),
		scale,
 		frames: Array.from(indexFrames(sheet.frames).values(), ({ name, frame, rotated, trimmed, spriteSourceSize, sourceSize, pivot }) => ({
				filename: name,
				frame: { ...frame },
				rotated,
				trimmed,
				spriteSourceSize: { ...spriteSourceSize },
				sourceSize: { ...sourceSize },
 				...(pivot && { pivot: { ...pivot } }),
		})),
	};
	return {
		textures: [texture],
		meta: {
			app: sheet.meta.app ?? "phaser3-spritesheetgen-loader",
			version: sheet.meta.version ?? "1.0",
			image,
			format,
			...(size && { size: { ...size } }),
			scale,
		},
	};
}

/** Animations for `anims.fromJSON()`; each entry of `anims` also fits `anims.create()`. Call after the texture loaded. */
export function toPhaserAnimations(sheet: SpriteSheet, textureKey: string): PhaserAnimsJSON {
	const key = textureKeyOf(textureKey);
	return {
		anims: resolveAnimations(sheet).map(({ animation, frames }) => {
			const frameList: PhaserAnimationFrame[] = frames.map(({ name, duration }) => ({ key, frame: name, ...(duration !== undefined && { duration }) }));
			return { key: animation.name, type: "frame", frames: frameList, frameRate: animation.frameRate, repeat: animation.loop ? -1 : 0 };
		}),
		globalTimeScale: 1,
	};
}

/**
 * For regular grids only: the frame config of `loader.spritesheet()` plus one animation playing every
 * frame. Phaser's spritesheet loader cannot express trimmed, rotated or differently sized frames.
 */
export function toPhaserSpritesheet(sheet: SpriteSheet, options: { textureKey: string }): PhaserSpritesheetConfig {
	const key = textureKeyOf(options.textureKey);
	const [first, ...rest] = sheet.frames;
	if (!first) throw new SpriteSheetError("not-a-uniform-grid", "The sheet has no frames.");
	const { w: cellW, h: cellH } = first.frame;
	if (first.rotated || first.trimmed || !rest.every((f) => !f.rotated && !f.trimmed && f.frame.w === cellW && f.frame.h === cellH))
		throw new SpriteSheetError("not-a-uniform-grid", "Phaser's spritesheet loader needs untrimmed, unrotated frames of one size; use toPhaserAtlas() instead.");
	const offsetX = first.frame.x;
	const offsetY = first.frame.y;
	const perRow = sheet.frames.findIndex((f) => f.frame.y !== offsetY);
	const columns = perRow === -1 ? sheet.frames.length : perRow;
	const spacingX = columns > 1 ? sheet.frames[1]!.frame.x - offsetX - cellW : 0;
	const nextRow = sheet.frames[columns];
	const spacingY = nextRow ? nextRow.frame.y - offsetY - cellH : 0;
	const onGrid = sheet.frames.every(
		(f, i) =>
			f.frame.x === offsetX + (i % columns) * (cellW + spacingX) && f.frame.y === offsetY + Math.floor(i / columns) * (cellH + spacingY),
	);
	const [only, ...others] = resolveAnimations(sheet);
	if (!onGrid || !only || others.length > 0 || only.frames.length !== sheet.frames.length || !only.frames.every((f, i) => f === sheet.frames[i]))
		throw new SpriteSheetError(
			"not-a-uniform-grid",
			"The frames do not form one regular grid with one animation; use toPhaserAtlas() and toPhaserAnimations() instead.",
		);
	const margin = offsetX;
	const spacing = spacingX;
	if (margin !== offsetY || spacing !== spacingY)
		throw new SpriteSheetError(
			"not-a-uniform-grid",
			`Phaser's spritesheet loader takes one margin and one spacing for both axes (here: offset ${offsetX}/${offsetY}, spacing ${spacingX}/${spacingY}); use toPhaserAtlas() instead.`,
		);
	const frameConfig: PhaserSpritesheetFrameConfig = {
		frameWidth: cellW,
		frameHeight: cellH,
		endFrame: sheet.frames.length - 1,
		...(margin > 0 && { margin }),
		...(spacing > 0 && { spacing }),
	};
	const { animation } = only;
	return {
		frameConfig,
		animation: { key: animation.name, frames: key, frameRate: animation.frameRate, repeat: animation.loop ? -1 : 0 },
	};
}

/** The part of the Phaser Loader Plugin this library calls (`scene.load`). */
export interface PhaserLoaderLike {
	atlas(key: string, textureUrl: string, atlasData: object): unknown;
}

/** The part of the Phaser Animation Manager this library calls (`scene.anims`). */
export interface PhaserAnimsLike {
	fromJSON(data: object, clearCurrentAnimations?: boolean): unknown;
}

/** In `preload()`: queues the sheet image under `key` with its frames as atlas data. */
export function preloadPhaserAtlas(loader: PhaserLoaderLike, sheet: SpriteSheet, options: { key: string; url: string }): void {
	loader.atlas(textureKeyOf(options.key), options.url, toTexturePackerJSON(sheet));
}

/** In `create()`, once the texture exists: adds every animation and returns what `anims.fromJSON()` returns. */
export function createPhaserAnims(anims: PhaserAnimsLike, sheet: SpriteSheet, textureKey: string): unknown {
	return anims.fromJSON(toPhaserAnimations(sheet, textureKey));
}

function textureKeyOf(key: string): string {
	if (typeof key !== "string" || key === "")
		throw new SpriteSheetError("invalid-option", "The texture key must be a non-empty string.");
	return key;
}
