import { SpriteSheetError } from "./error.js";
import type { Rect, SpriteAnimation, SpriteFrame } from "./types.js";

/** Frames by name. Throws when two frames share a name. */
export function indexFrames(frames: SpriteFrame[]): Map<string, SpriteFrame> {
	const index = new Map<string, SpriteFrame>();
	for (const frame of frames) {
		if (index.has(frame.name)) throw new SpriteSheetError("invalid-sheet", `Duplicate frame name "${frame.name}".`);
		index.set(frame.name, frame);
	}
	return index;
}

/** Each animation with its frame names resolved to frames. Throws on duplicate names and dangling references. */
export function resolveAnimations(sheet: {
	readonly frames: SpriteFrame[];
	readonly animations: SpriteAnimation[];
}): Array<{ animation: SpriteAnimation; frames: SpriteFrame[] }> {
	const index = indexFrames(sheet.frames);
	const names = new Set<string>();
	return sheet.animations.map((animation) => {
		if (names.has(animation.name)) throw new SpriteSheetError("invalid-sheet", `Duplicate animation name "${animation.name}".`);
		names.add(animation.name);
		const frames = animation.frames.map((name) => {
			const frame = index.get(name);
			if (!frame) throw new SpriteSheetError("invalid-sheet", `Animation "${animation.name}" references unknown frame "${name}".`);
			return frame;
		});
			return { animation, frames };
		});
	}

/**
 * The `frame` rectangle the way TexturePacker JSON writes it: a rotated frame upright, with the sprite's own
 * width and height. In a parsed sheet `frame` is the rectangle as the frame lies in the sheet (height × width).
 */
export function uprightRect(frame: SpriteFrame): Rect {
	const { x, y, w, h } = frame.frame;
	return frame.rotated ? { x, y, w: h, h: w } : { x, y, w, h };
}
