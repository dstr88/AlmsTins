/**
 * useEarlyText: keeps text a visitor entered before the page's scripts had loaded.
 *
 * Our pages arrive as finished HTML, so a box can be pasted into before React takes it over. The
 * browser keeps that text, but no change event ever reaches React: its state stays empty, a button
 * that waits for text stays disabled, and the next render wipes the box.
 *
 * Once, right after mount, this reads the box and hands its text to the state. It only fills a
 * state that is still empty, so a value prefilled from the URL and anything typed since win. It
 * starts nothing by itself: a check still waits for the visitor.
 */

import { useEffect, type Dispatch, type RefObject, type SetStateAction } from 'react';

export function useEarlyText(
	field: RefObject<HTMLInputElement | HTMLTextAreaElement | null>,
	setText: Dispatch<SetStateAction<string>>,
): void {
	useEffect(() => {
		const early = field.current?.value;
		if (early) setText((current) => current || early);
		// Mount only: from here on, onChange keeps the state in step.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);
}
