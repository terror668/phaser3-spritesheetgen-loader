import { SpriteSheetError, type SpriteSheetErrorCode } from "./error.js";
import { boolean, Context, integer, point, positive, text, wholePair } from "./validate.js";
import type { GridOptions, SpriteFrame, SpriteSheet } from "./types.js";

/**
 * Cuts a uniform grid into frames, named `<framePrefix><index>` (indexes zero-padded), and wraps
 * them in one animation. `code` tells whether bad values come from the caller or from a file.
 */
export function parseGrid(options: GridOptions, code: SpriteSheetErrorCode = "invalid-option"): SpriteSheet {
	const ctx = new Context(code);
	const columns = integer(options.columns, ctx.at("columns"), 1);
	const rows = options.rows === undefined ? 1 : integer(options.rows, ctx.at("rows"), 1);
	const cells = columns * rows;
	const frameCount = options.frameCount === undefined ? cells : integer(options.frameCount, ctx.at("frameCount"), 1);
	if (frameCount > cells) throw new SpriteSheetError(code, `frameCount (${frameCount}) exceeds the ${columns}×${rows} grid (${cells} cells).`);
	const spacing = wholePair(options.spacing, ctx.at("spacing"));
	const offset = wholePair(options.offset, ctx.at("offset"));
	const hasCell = options.cellWidth !== undefined || options.cellHeight !== undefined;
	if (hasCell && (options.cellWidth === undefined || options.cellHeight === undefined))
		throw new SpriteSheetError(code, "cellWidth and cellHeight must be given together.");
	const size = options.size === undefined ? undefined : {
		w: integer(options.size.w, ctx.at("size.w"), 1),
		h: integer(options.size.h, ctx.at("size.h"), 1),
	};
	// Derived cells take the remaining pixels; a leftover strip smaller than a column stays unused.
	const cell = hasCell
		? { w: integer(options.cellWidth, ctx.at("cellWidth"), 1), h: integer(options.cellHeight, ctx.at("cellHeight"), 1) }
		: size
			? {
					w: Math.floor((size.w - 2 * offset.x - (columns - 1) * spacing.x) / columns),
					h: Math.floor((size.h - 2 * offset.y - (rows - 1) * spacing.y) / rows),
				}
			: (() => {
					throw new SpriteSheetError(code, "Give either the cell size (cellWidth and cellHeight) or the sheet size.");
				})();
	const extent = {
		w: 2 * offset.x + columns * cell.w + (columns - 1) * spacing.x,
		h: 2 * offset.y + rows * cell.h + (rows - 1) * spacing.y,
	};
	if (cell.w < 1 || cell.h < 1)
		throw new SpriteSheetError(code, `No room for ${columns}×${rows} cells of at least 1px inside ${size!.w}×${size!.h} with this offset and spacing.`);
	if (size && (extent.w > size.w || extent.h > size.h))
		throw new SpriteSheetError(
			code,
			`The ${columns}×${rows} grid of ${cell.w}×${cell.h} cells (${extent.w}×${extent.h}) does not fit inside the ${size.w}×${size.h} sheet.`,
		);
	const prefix = options.framePrefix === undefined ? "frame_" : text(options.framePrefix, ctx.at("framePrefix"), true);
	const pad = Math.max(2, String(frameCount - 1).length);
	const pivot = options.pivot === undefined ? undefined : point(options.pivot, ctx.at("pivot"));
	const frames: SpriteFrame[] = [];
	for (let i = 0; i < frameCount; i++) {
		const col = i % columns;
		const row = Math.floor(i / columns);
		frames.push({
			name: `${prefix}${String(i).padStart(pad, "0")}`,
			frame: {
				x: offset.x + col * (cell.w + spacing.x),
				y: offset.y + row * (cell.h + spacing.y),
				w: cell.w,
				h: cell.h,
			},
			rotated: false,
			trimmed: false,
			spriteSourceSize: { x: 0, y: 0, w: cell.w, h: cell.h },
			sourceSize: { w: cell.w, h: cell.h },
			...(pivot && { pivot }),
		});
	}
	return {
		meta: { image: text(options.image ?? "sheet.png", ctx.at("image")), size: size ?? extent },
		frames,
		animations: [
			{
				name: text(options.animationName ?? "default", ctx.at("animationName")),
				frames: frames.map((f) => f.name),
				frameRate: positive(options.frameRate ?? 10, ctx.at("frameRate")),
				loop: options.loop === undefined ? true : boolean(options.loop, ctx.at("loop")),
			},
		],
	};
}
