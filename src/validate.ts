import { SpriteSheetError, type SpriteSheetErrorCode } from "./error.js";
import type { Point, Rect, Size } from "./types.js";

export function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** How a value that failed a check is described in an error message. */
export function describe(value: unknown): string {
	if (typeof value === "string") return JSON.stringify(value.length > 40 ? `${value.slice(0, 40)}…` : value);
	if (value === null || typeof value === "number" || typeof value === "boolean") return String(value);
	if (Array.isArray(value)) return "an array";
	if (typeof value === "object") return "an object";
	return typeof value;
}

/**
 * Where a value comes from, so that an error can say `frames.walk_00.frame.w: must be a number ≥ 1`.
 * `code` is the error code every failure under this context reports.
 */
export class Context {
	constructor(
		readonly code: SpriteSheetErrorCode,
		readonly path = "value",
	) {}

	/** The context of a child value, e.g. `ctx.at("meta")` or `ctx.at("frame.w")`. */
	at(path: string): Context {
		return new Context(this.code, this.path === "value" ? path : `${this.path}.${path}`);
	}

	fail(message: string): never {
		throw new SpriteSheetError(this.code, `${this.path}: ${message}`);
	}
}

const SHEET = new Context("invalid-sheet");

/** JSON text is parsed; an object passes through; anything else is an error. */
export function asObject(source: string | object): Record<string, unknown> {
	let value: unknown = source;
	if (typeof source === "string") {
		try {
			value = JSON.parse(source);
		} catch (e) {
			throw new SpriteSheetError("invalid-json", `Invalid JSON: ${(e as Error).message}`);
		}
	}
	return object(value, new Context("invalid-json"));
}

export function object(value: unknown, ctx: Context): Record<string, unknown> {
	if (!isRecord(value)) ctx.fail(`must be an object, got ${describe(value)}`);
	return value;
}

export function array(value: unknown, ctx: Context): unknown[] {
	if (!Array.isArray(value)) ctx.fail(`must be an array, got ${describe(value)}`);
	return value;
}

export function text(value: unknown, ctx: Context, allowEmpty = false): string {
	if (typeof value !== "string" || (value === "" && !allowEmpty))
		ctx.fail(`must be a ${allowEmpty ? "" : "non-empty "}string, got ${describe(value)}`);
	return value;
}

export function boolean(value: unknown, ctx: Context): boolean {
	if (typeof value !== "boolean") ctx.fail(`must be a boolean, got ${describe(value)}`);
	return value;
}

/** A finite number no smaller than `min`. */
export function number(value: unknown, ctx: Context, min: number): number {
	if (typeof value !== "number" || !Number.isFinite(value) || value < min)
		ctx.fail(`must be a number ≥ ${min}, got ${describe(value)}`);
	return value;
}

/** A finite number above zero. */
export function positive(value: unknown, ctx: Context): number {
	if (typeof value !== "number" || !Number.isFinite(value) || value <= 0)
		ctx.fail(`must be a number > 0, got ${describe(value)}`);
	return value;
}

/** A whole number no smaller than `min`. */
export function integer(value: unknown, ctx: Context, min: number): number {
	if (typeof value !== "number" || !Number.isInteger(value) || value < min)
		ctx.fail(`must be an integer ≥ ${min}, got ${describe(value)}`);
	return value;
}

export function rect(value: unknown, ctx: Context): Rect {
	const r = object(value, ctx);
	return {
		x: number(r.x, ctx.at("x"), 0),
		y: number(r.y, ctx.at("y"), 0),
		w: number(r.w, ctx.at("w"), 1),
		h: number(r.h, ctx.at("h"), 1),
	};
}

export function size(value: unknown, ctx: Context): Size {
	const s = object(value, ctx);
	return { w: number(s.w, ctx.at("w"), 1), h: number(s.h, ctx.at("h"), 1) };
}

export function point(value: unknown, ctx: Context): Point {
	const p = object(value, ctx);
	const finite = (v: unknown, at: Context): number => {
		if (typeof v !== "number" || !Number.isFinite(v)) at.fail(`must be a finite number, got ${describe(v)}`);
		return v;
	};
	return { x: finite(p.x, ctx.at("x")), y: finite(p.y, ctx.at("y")) };
}

/** `value` given as one whole number for both axes, or as `{ x, y }`. Missing means zero. */
export function wholePair(value: unknown, ctx: Context): Point {
	if (value === undefined) return { x: 0, y: 0 };
	if (isRecord(value)) return { x: integer(value.x, ctx.at("x"), 0), y: integer(value.y, ctx.at("y"), 0) };
	return { x: integer(value, ctx, 0), y: integer(value, ctx, 0) };
}

export { SHEET };
