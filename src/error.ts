export type SpriteSheetErrorCode =
	/** The source is not JSON, or not a JSON object. */
	| "invalid-json"
	/** The source is neither TexturePacker JSON nor a SpriteSheetGen export.json. */
	| "unknown-format"
	/** A frame, animation, meta block or grid value in the source is missing or malformed. */
	| "invalid-sheet"
	/** An option passed to the library is malformed. */
	| "invalid-option"
	/** The sheet is not the regular grid Phaser's spritesheet loader needs. */
	| "not-a-uniform-grid";

/** Everything this library throws. `code` is stable; the message names the value that failed. */
export class SpriteSheetError extends Error {
	readonly code: SpriteSheetErrorCode;

	constructor(code: SpriteSheetErrorCode, message: string) {
		super(message);
		this.name = "SpriteSheetError";
		this.code = code;
	}
}
