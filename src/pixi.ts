import { indexFrames, resolveAnimations, uprightRect } from "./frames.js";
import type { PixiSpritesheetFrame, PixiSpritesheetJSON, SpriteSheet } from "./types.js";

/** PixiJS spritesheet JSON: the `spritesheet` asset that `Assets.load()` reads. No timing: PixiJS plays frame lists itself. */
export function toPixiSpritesheet(sheet: SpriteSheet): PixiSpritesheetJSON {
	const animations = resolveAnimations(sheet);
	const frames: Record<string, PixiSpritesheetFrame> = {};
	for (const f of indexFrames(sheet.frames).values())
		frames[f.name] = {
			frame: uprightRect(f),
			rotated: f.rotated,
			trimmed: f.trimmed,
			spriteSourceSize: { ...f.spriteSourceSize },
			sourceSize: { ...f.sourceSize },
			...(f.pivot && { anchor: { ...f.pivot } }),
		};
	const { app, version, format } = sheet.meta;
	const size = sheet.meta.size;
	return {
		frames,
		animations: Object.fromEntries(animations.map(({ animation, frames }) => [animation.name, frames.map((f) => f.name)])),
		meta: {
			...(app && { app }),
			...(version && { version }),
			image: sheet.meta.image,
			...(format && { format }),
			...(size && { size: { ...size } }),
			scale: sheet.meta.scale ?? "1",
		},
	};
}
