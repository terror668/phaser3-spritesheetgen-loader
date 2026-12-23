/** Alphabetical order, except that runs of digits compare as numbers: `walk_2` sorts before `walk_10`. */
export function compareFrameNames(a: string, b: string): number {
	const partsA = a.match(/\d+|\D+/g) ?? [];
	const partsB = b.match(/\d+|\D+/g) ?? [];
	for (let i = 0; i < Math.min(partsA.length, partsB.length); i++) {
		const pa = partsA[i] ?? "";
		const pb = partsB[i] ?? "";
		if (/^\d/.test(pa) && /^\d/.test(pb)) {
			const byNumber = Number(pa) - Number(pb);
			if (byNumber !== 0) return byNumber;
		} else if (pa !== pb) {
			return pa < pb ? -1 : 1;
		}
	}
	return partsA.length - partsB.length;
}
