import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { IconClose } from '@/components/Icons';

export default function JournalDialog({ title, onClose, children, className = '', busy = false }: {
  title: string; onClose: () => void; children: ReactNode; className?: string; busy?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    const previous = document.activeElement as HTMLElement | null;
    dialog.showModal();
    return () => { dialog.close(); previous?.focus(); };
  }, []);
  return <dialog ref={ref} aria-label={title} className={`journal-dialog ${className}`}
    onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}
    onClick={event => { if (!busy && event.target === event.currentTarget) {
      const r = event.currentTarget.getBoundingClientRect();
      if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) onClose();
    } }}>
    <header>
      <strong>{title}</strong>
      <button className="btn btn-secondary btn-sm tl-dialog-close" disabled={busy} onClick={onClose} aria-label={`Close ${title}`}>
        <IconClose size={12} />
        <span>Close</span>
      </button>
    </header>
    {children}
  </dialog>;
}
