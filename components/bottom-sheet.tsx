'use client';

import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { useScrollLock } from '@/lib/viewport';
import { BodyPortal } from '@/components/body-portal';
import { useSheetDrag } from '@/lib/sheet-drag';

/** A phone-style bottom sheet that becomes a centered card on larger screens. */
export function BottomSheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  useScrollLock();
  const sheetRef = useSheetDrag<HTMLDivElement>(onClose);

  return <BodyPortal><div
    className="fit-visible z-[60] flex items-end justify-center bg-sunset-denim/55 p-0 backdrop-blur-[3px] sm:items-center sm:p-4"
    onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}
  >
    <div
      ref={sheetRef}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="sheet-rise fit-visible-max w-full max-w-[460px] overflow-y-auto overflow-x-hidden overscroll-contain rounded-t-[28px] border border-border bg-card px-6 pb-[max(24px,env(safe-area-inset-bottom))] pt-3 shadow-2xl sm:rounded-[28px] sm:pt-6"
    >
      <div className="mx-auto mb-4 h-1.5 w-11 rounded-full bg-sunset-sun/80 sm:hidden" aria-hidden="true" />
      <div className="mb-5 flex items-center justify-between gap-3">
        <h2 className="serif text-[25px] leading-tight">{title}</h2>
        <button type="button" onClick={onClose} aria-label="Close" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground"><X size={17}/></button>
      </div>
      {children}
    </div>
  </div></BodyPortal>;
}

export default BottomSheet;
