import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, ZoomIn, ZoomOut } from 'lucide-react';
import { useAnimatedPresence } from '../../utils/motionConfig';

export function ImageLightbox({
  image,
  onClose,
}: {
  image: { label: string; dataUrl: string } | null;
  onClose: () => void;
}) {
  const [zoom, setZoom] = useState(1);
  const lastImageRef = useRef<{ label: string; dataUrl: string } | null>(image);
  if (image) lastImageRef.current = image;
  const activeImage = image ?? lastImageRef.current;

  const { shouldRender, state } = useAnimatedPresence(Boolean(image), 150);

  useEffect(() => {
    if (!image) return;
    setZoom(1);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [image, onClose]);

  if (!shouldRender || !activeImage) return null;

  const isVisible = state === 'open';

  const lightboxContent = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Visualização ampliada: ${activeImage.label}`}
      className={`fixed inset-0 z-[80] flex flex-col px-4 sm:px-6 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] opacity-100 ${
        image ? '' : 'pointer-events-none'
      }`}
    >
      <div
        data-state={state}
        aria-hidden="true"
        onClick={onClose}
        className={`absolute inset-0 bg-black/90 backdrop-fade ${
          isVisible ? 'opacity-100' : 'opacity-0'
        }`}
      />
      <div className="relative z-10 flex items-center justify-between gap-4 pb-3 text-white">
        <div className="text-sm font-semibold truncate">{activeImage.label}</div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.75, z - 0.25))}
            aria-label="Reduzir zoom"
            className="min-h-[44px] min-w-[44px] rounded-lg bg-white/10 hover:bg-white/20 inline-flex items-center justify-center ui-press cursor-pointer"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <span className="text-xs font-mono tabular-nums w-12 text-center">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2.5, z + 0.25))}
            aria-label="Ampliar zoom"
            className="min-h-[44px] min-w-[44px] rounded-lg bg-white/10 hover:bg-white/20 inline-flex items-center justify-center ui-press cursor-pointer"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar visualização"
            className="min-h-[44px] min-w-[44px] rounded-lg bg-white/15 hover:bg-white/25 inline-flex items-center justify-center ui-press cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      <div className="relative z-10 flex-1 overflow-auto flex items-start justify-center rounded-xl bg-black/30 p-4">
        <img
          src={activeImage.dataUrl}
          alt={activeImage.label}
          referrerPolicy="no-referrer"
          style={{
            transform: `scale(${isVisible ? zoom : Math.max(0.98, zoom * 0.98)})`,
            transformOrigin: 'top center',
            transitionDuration: state === 'closing' ? '110ms' : '160ms',
            transitionTimingFunction: state === 'closing' ? 'ease-in' : 'var(--ease-premium)',
          }}
          className={`max-w-full rounded-lg shadow-xl transition-[transform,opacity] ${
            isVisible ? 'opacity-100' : 'opacity-0'
          }`}
        />
      </div>
    </div>
  );

  return typeof document !== 'undefined'
    ? createPortal(lightboxContent, document.body)
    : lightboxContent;
}
