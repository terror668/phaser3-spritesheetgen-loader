import { SpriteSheetError } from "./error.js";
import { parseGrid } from "./grid.js";
import { resolveOptions } from "./options.js";
import { SHEET, asObject, integer, isRecord, positive } from "./validate.js";
import type { ParseOptions, SpriteSheet } from "./types.js";

/** A grid manifest with a cell size and a column count: the shape of a SpriteSheetGen `export.json`. */
export function isExportManifest(json: Record<string, unknown>): boolean {
	return typeof json.frameWidth === "number" && typeof json.frameHeight === "number" && typeof json.columns === "number";
}

/** Parses a SpriteSheetGen `export.json`: a uniform grid plus its frame rate, name and repeat setting. */
export function parseExportManifest(source: string | object, options: ParseOptions = {}): SpriteSheet {
	const json = asObject(source);
	if (!isExportManifest(json))
		throw new SpriteSheetError("unknown-format", "Not a SpriteSheetGen export.json: expected numeric frameWidth, frameHeight and columns.");
	const opts = resolveOptions(options);
	// `settings.ends` marks a one-off move (attack, jump) that does not repeat.
	const settings = isRecord(json.settings) ? json.settings : {};
	const name = typeof json.animationName === "string" && json.animationName !== "" ? json.animationName : "animation";
	return parseGrid(
		{
			columns: integer(json.columns, SHEET.at("columns"), 1),
			...(json.rows !== undefined && { rows: integer(json.rows, SHEET.at("rows"), 1) }),
			...(json.frameCount !== undefined && { frameCount: integer(json.frameCount, SHEET.at("frameCount"), 1) }),
			cellWidth: integer(json.frameWidth, SHEET.at("frameWidth"), 1),
			cellHeight: integer(json.frameHeight, SHEET.at("frameHeight"), 1),
			...(json.width !== undefined && json.height !== undefined && {
				size: { w: integer(json.width, SHEET.at("width"), 1), h: integer(json.height, SHEET.at("height"), 1) },
			}),
			// export.json never names its image: the file ships next to sheet.png.
			...(opts.image && { image: opts.image }),
			framePrefix: `${name}_`,
			animationName: name,
			frameRate: opts.frameRate ?? positive(json.fps, SHEET.at("fps")),
			loop: opts.loop ?? settings.ends !== true,
			...(opts.pivot && { pivot: opts.pivot }),
		},
		"invalid-sheet",
	);
}
