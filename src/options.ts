import type { ParseOptions, Point } from "./types.js";
import { boolean, Context, positive, point, text } from "./validate.js";

const OPTION = new Context("invalid-option");

export interface ResolvedOptions {
	frameRate?: number;
	loop?: boolean;
	image?: string;
	pivot?: Point;
}

/** Reads the options every parser accepts, checking each one that is given. */
export function resolveOptions(options: ParseOptions): ResolvedOptions {
	return {
		...(options.frameRate !== undefined && { frameRate: positive(options.frameRate, OPTION.at("options.frameRate")) }),
		...(options.loop !== undefined && { loop: boolean(options.loop, OPTION.at("options.loop")) }),
		...(options.image !== undefined && { image: text(options.image, OPTION.at("options.image")) }),
		...(options.pivot !== undefined && { pivot: point(options.pivot, OPTION.at("options.pivot")) }),
	};
}
