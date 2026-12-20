import React, { useState } from 'react';
import { X, ZoomIn, ZoomOut } from 'lucide-react';

export function ImageLightbox({
  image,
  onClose,
}: {
  image: { label: string; dataUrl: string } | null;
  onClose: () => void;
}) {
  const [zoom, setZoom] = useState(1);

  if (!image) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Visualização ampliada: ${image.label}`}
      className="fixed inset-0 z-[60] bg-black/90 flex flex-col px-4 sm:px-6 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]"
    >
      <div className="flex items-center justify-between gap-4 pb-3 text-white">
        <div className="text-sm font-semibold truncate">{image.label}</div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.75, z - 0.25))}
            aria-label="Reduzir zoom"
            className="min-h-[44px] min-w-[44px] rounded-lg bg-white/10 hover:bg-white/20 inline-flex items-center justify-center cursor-pointer"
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
            className="min-h-[44px] min-w-[44px] rounded-lg bg-white/10 hover:bg-white/20 inline-flex items-center justify-center cursor-pointer"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar visualização"
            className="min-h-[44px] min-w-[44px] rounded-lg bg-white/15 hover:bg-white/25 inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-auto flex items-start justify-center rounded-xl bg-black/30 p-4">
        <img
          src={image.dataUrl}
          alt={image.label}
          referrerPolicy="no-referrer"
          style={{ transform: `scale(${zoom})`, transformOrigin: 'top center' }}
          className="max-w-full rounded-lg shadow-xl gpu-transition"
        />
      </div>
    </div>
  );
}
