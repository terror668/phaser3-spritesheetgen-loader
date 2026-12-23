/** Axis-aligned rectangle in sheet pixels. */
export interface Rect {
	x: number;
	y: number;
	w: number;
	h: number;
}

/** A point. Pivots are normalised to 0..1 inside the untrimmed frame, from its top-left corner. */
export interface Point {
	x: number;
	y: number;
}

/** Size in pixels. */
export interface Size {
	w: number;
	h: number;
}

/** One frame of a sheet: a rectangle in the sheet image plus the data TexturePacker writes next to it. */
export interface SpriteFrame {
	/** Frame name, unique in its sheet (TexturePacker's "filename"). */
	name: string;
	/** Where the frame sits in the sheet image: for a rotated frame the rectangle after rotation, `h × w`. */
	frame: Rect;
	/** The source image was rotated 90° clockwise when packed. */
	rotated: boolean;
	/** Transparent pixels were cut off before packing; `spriteSourceSize` says where the rest belongs. */
	trimmed: boolean;
	/** Where the (trimmed) frame sits inside the untrimmed source image. */
	spriteSourceSize: Rect;
	/** Size of the untrimmed source image. */
	sourceSize: Size;
	/** Pivot inside the untrimmed image. Absent when the source has none. */
	pivot?: Point;
	/** How long the frame is shown, in milliseconds. Absent when the source has no per-frame timing. */
	duration?: number;
}

/** A named sequence of frames. */
export interface SpriteAnimation {
	name: string;
	/** Frame names in playback order. */
	frames: string[];
	/** Playback speed in frames per second. */
	frameRate: number;
	/** Whether the animation repeats. */
	loop: boolean;
}

/** What the source says about the sheet image. */
export interface SpriteSheetMeta {
	/** File name of the sheet image, e.g. "sheet.png". */
	image: string;
	/** Size of the sheet image, when the source declares it. */
	size?: Size;
	app?: string;
	version?: string;
	format?: string;
	scale?: string;
}

/** The parsed sheet every converter takes. */
export interface SpriteSheet {
	meta: SpriteSheetMeta;
	/** Every frame, in source order. */
	frames: SpriteFrame[];
	/** Every animation, in source order. Sources without animation data get one animation holding all frames. */
	animations: SpriteAnimation[];
}

/** Options every parser accepts. */
export interface ParseOptions {
	/** Frame rate in frames per second, overriding the source. */
	frameRate?: number;
	/** Whether animations repeat, overriding the source. */
	loop?: boolean;
	/** Sheet image file name, overriding the source. */
	image?: string;
	/** Pivot (0..1) for frames whose source has none, e.g. `{ x: 0.5, y: 1 }` for a character's feet. */
	pivot?: Point;
}

export interface TexturePackerParseOptions extends ParseOptions {
	/** Name of the animation holding every frame when the source lists no animations. Default: `default`. */
	defaultAnimationName?: string;
	/** Order frames by name (digit runs compared as numbers) before building the default animation. */
	sortFrames?: boolean;
}

export interface GridOptions extends ParseOptions {
	/** Cells per row. */
	columns: number;
	/** Rows in the grid. Default: 1. */
	rows?: number;
	/** Frames to cut, read left-to-right then top-to-bottom. Default: every cell. */
	frameCount?: number;
	/** Gap between cells. Default: 0. */
	spacing?: number | Point;
	/** Empty margin before the first cell. Default: 0. */
	offset?: number | Point;
	/** Cell size. Either give this or `size`. */
	cellWidth?: number;
	cellHeight?: number;
	/** Size of the sheet image. Either give this or the cell size. */
	size?: Size;
	/** Sheet image file name. Default: `sheet.png`. */
	image?: string;
	/** Frame names are this prefix plus a zero-padded index. Default: `frame_`. */
	framePrefix?: string;
	/** Name of the animation holding every frame. Default: `default`. */
	animationName?: string;
	/** Frame rate. Default: 10. */
	frameRate?: number;
	/** Whether the animation repeats. Default: true. */
	loop?: boolean;
}

/** Frame of a Phaser multi-atlas JSON file. */
export interface PhaserAtlasFrame {
	filename: string;
	frame: Rect;
	rotated: boolean;
	trimmed: boolean;
	spriteSourceSize: Rect;
	sourceSize: Size;
	pivot?: Point;
}

/** One image and its frames in a Phaser multi-atlas JSON file. */
export interface PhaserAtlasTexture {
	image: string;
	format: string;
	size?: Size;
	scale: string;
	frames: PhaserAtlasFrame[];
}

/** The file format `loader.multiatlas(key, url, path)` reads. */
export interface PhaserAtlasJSON {
	textures: PhaserAtlasTexture[];
	meta: {
		app: string;
		version: string;
		image: string;
		format: string;
		size?: Size;
		scale: string;
	};
}

/** One frame of a Phaser animation, as `anims.create()` and `anims.fromJSON()` take it. */
export interface PhaserAnimationFrame {
	key: string;
	frame: string;
	duration?: number;
}

/** One animation, as `anims.create()` takes it. The shape matches Phaser's own `anims.toJSON()` output. */
export interface PhaserAnimation {
	key: string;
	type: "frame";
	frames: PhaserAnimationFrame[];
	frameRate: number;
	/** -1 repeats forever, 0 plays once. */
	repeat: number;
}

/** The object `anims.fromJSON()` reads. */
export interface PhaserAnimsJSON {
	anims: PhaserAnimation[];
	globalTimeScale: number;
}

/** Frame config of `loader.spritesheet(key, url, frameConfig)`. */
export interface PhaserSpritesheetFrameConfig {
	frameWidth: number;
	frameHeight: number;
	endFrame: number;
	margin?: number;
	spacing?: number;
}

/** What `toPhaserSpritesheet()` returns: the frame config for `preload()` and the animation for `create()`. */
export interface PhaserSpritesheetConfig {
	frameConfig: PhaserSpritesheetFrameConfig;
	/** `frames` is the texture key: the animation plays every frame of the texture. */
	animation: {
		key: string;
		frames: string;
		frameRate: number;
		repeat: number;
	};
}

/** Frame of a PixiJS spritesheet JSON file. */
export interface PixiSpritesheetFrame {
	frame: Rect;
	rotated: boolean;
	trimmed: boolean;
	spriteSourceSize: Rect;
	sourceSize: Size;
	anchor?: Point;
}

/** The JSON PixiJS `Assets.load()` reads (`spritesheet` asset). */
export interface PixiSpritesheetJSON {
	frames: Record<string, PixiSpritesheetFrame>;
	animations?: Record<string, string[]>;
	meta: {
		app?: string;
		version?: string;
		image: string;
		format?: string;
		size?: Size;
		scale: string;
	};
}

/** Frame of a TexturePacker JSON hash file. */
export interface TexturePackerFrame {
	frame: Rect;
	rotated: boolean;
	trimmed: boolean;
	spriteSourceSize: Rect;
	sourceSize: Size;
	pivot?: Point;
	duration?: number;
}

/** TexturePacker JSON hash, the layout Phaser's `loader.atlas()` and most engines read directly. */
export interface TexturePackerJSON {
	frames: Record<string, TexturePackerFrame>;
	animations?: Record<string, string[]>;
	meta: {
		app: string;
		version: string;
		image: string;
		format: string;
		size?: Size;
		scale: string;
		/** Present when every animation runs at one frame rate. */
		frameRate?: number;
		/** Present when every animation shares one repeat setting. */
		loop?: boolean;
	};
}
