// Fills the desk's UpdatesBanner from the book. Called by the desk every time the book renders.
// Dismissing hides it for the rest of the visit; a reload shows it again if updates remain.
import { updatesBanner } from '@/lib/receivables/updatesBanner';

export interface UpdatesBannerHandlers {
	/** Load this contract into the check panel. */
	open(id: string): void;
	/** Turn on the book's "Updated only" filter and bring the book into view. */
	showUpdated(): void;
}

let dismissed = false;

export function renderUpdatesBanner(
	book: ReadonlyArray<{ id: string; updated?: boolean }>,
	handlers: UpdatesBannerHandlers,
): void {
	const el = document.getElementById('updates-banner');
	if (!el) return;
	const b = updatesBanner(book);
	if (!b || dismissed) { el.classList.remove('show'); el.replaceChildren(); return; }

	const text = document.createElement('span');
	const go = document.createElement('button');
	go.type = 'button';
	go.className = 'ub__go';
	go.title = b.title;
	go.textContent = b.linkText;
	go.addEventListener('click', () => {
		if (b.target.kind === 'open') handlers.open(b.target.id);
		else handlers.showUpdated();
	});
	text.append(go, b.rest);

	const x = document.createElement('button');
	x.type = 'button';
	x.className = 'ub__x';
	x.setAttribute('aria-label', 'Dismiss');
	x.textContent = '×';
	x.addEventListener('click', () => { dismissed = true; el.classList.remove('show'); });

	el.replaceChildren(text, x);
	el.classList.add('show');
}
