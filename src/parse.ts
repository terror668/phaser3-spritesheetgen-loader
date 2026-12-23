import { SpriteSheetError } from "./error.js";
import { parseTexturePacker } from "./texturepacker.js";
import { isExportManifest, parseExportManifest } from "./manifest.js";
import { asObject } from "./validate.js";
import type { SpriteSheet, TexturePackerParseOptions } from "./types.js";

/** Detects the format of a sprite sheet JSON and parses it: TexturePacker (hash/array), Aseprite,
 * single-image Phaser multi-atlas, or SpriteSheetGen export.json. */
export function parseSpriteSheet(source: string | object, options: TexturePackerParseOptions = {}): SpriteSheet {
	const json = asObject(source);
	if (json.frames !== undefined || json.textures !== undefined) return parseTexturePacker(json, options);
	if (isExportManifest(json)) return parseExportManifest(json, options);
	throw new SpriteSheetError(
		"unknown-format",
		'Unrecognised sprite sheet JSON: expected TexturePacker "frames" (object or array), a Phaser "textures" array, or a SpriteSheetGen export.json (frameWidth, frameHeight, columns).',
	);
}
