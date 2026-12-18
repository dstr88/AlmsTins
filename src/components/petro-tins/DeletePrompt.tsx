import { useEffect, useId, useRef } from 'react';
import './DeletePrompt.css';

/**
 * "Are you sure?", asked inside the thing that will disappear while that has a red border around it
 * (the `pt-going` class), so what goes and what stays can be seen before anything is deleted.
 * It opens on "Keep it", and Escape keeps it too. Part of the page, not a window over it, so the
 * rest of the page can still be read and used.
 */
export default function DeletePrompt({ name, children, onDelete, onKeep }: {
  name: string;
  /** What goes, and what stays. */
  children: React.ReactNode;
  onDelete: () => void;
  onKeep: () => void;
}) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.scrollIntoView({ block: 'nearest' });
    keep.current?.focus({ preventScroll: true });
    return () => { if (before?.isConnected) before.focus({ preventScroll: true }); };
  }, []);

  return (
    <div className="pt-sure" ref={box} role="group" aria-labelledby={`${id}-q`} aria-describedby={`${id}-what`}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onKeep(); } }}>
      <p className="pt-sure__q" id={`${id}-q`}>Are you sure?</p>
      <p className="pt-sure__what" id={`${id}-what`}>{children} This can't be undone.</p>
      <div className="pt-sure__buttons">
        <button type="button" className="pt-sure__keep" ref={keep} onClick={onKeep}>Keep it</button>
        <button type="button" className="pt-sure__delete" onClick={onDelete}>Delete {name}</button>
      </div>
    </div>
  );
}
