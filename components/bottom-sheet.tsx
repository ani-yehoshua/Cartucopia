'use client';

import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';

/** A phone-style bottom sheet that becomes a centered card on larger screens. */
export function BottomSheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);

  return <div
    className="fixed inset-0 z-[60] flex items-end justify-center bg-sunset-denim/55 p-0 backdrop-blur-[3px] sm:items-center sm:p-4"
    onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}
  >
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="sheet-rise max-h-[92dvh] w-full max-w-[460px] overflow-y-auto rounded-t-[28px] border border-border bg-card px-6 pb-[max(24px,env(safe-area-inset-bottom))] pt-3 shadow-2xl sm:rounded-[28px] sm:pt-6"
    >
      <div className="mx-auto mb-4 h-1.5 w-11 rounded-full bg-sunset-sun/80 sm:hidden" aria-hidden="true" />
      <div className="mb-5 flex items-center justify-between gap-3">
        <h2 className="serif text-[25px] leading-tight">{title}</h2>
        <button type="button" onClick={onClose} aria-label="Close" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground"><X size={17}/></button>
      </div>
      {children}
    </div>
  </div>;
}

export default BottomSheet;
