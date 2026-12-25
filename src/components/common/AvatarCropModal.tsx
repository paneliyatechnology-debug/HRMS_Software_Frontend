'use client';

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Crop, Loader2, X } from 'lucide-react';

interface AvatarCropModalProps {
  file: File | null;
  onCancel: () => void;
  onConfirm: (croppedFile: File) => void | Promise<void>;
  busy?: boolean;
}

type DragMode = 'move' | 'nw' | 'ne' | 'sw' | 'se';

export const AvatarCropModal: React.FC<AvatarCropModalProps> = ({
  file,
  onCancel,
  onConfirm,
  busy = false,
}) => {
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [crop, setCrop] = useState<{ x: number; y: number; size: number }>({ x: 0, y: 0, size: 160 });
  const [saving, setSaving] = useState(false);

  const imgRef = useRef<HTMLImageElement | null>(null);
  const dragRef = useRef<{
    mode: DragMode;
    startX: number;
    startY: number;
    orig: { x: number; y: number; size: number };
  } | null>(null);

  const MAX_W = 440;
  const MAX_H = 340;
  const MIN_SIZE = 64;

  useEffect(() => {
    if (!file) {
      setImageUrl(null);
      setNaturalSize({ w: 0, h: 0 });
      return;
    }
    const url = URL.createObjectURL(file);
    setImageUrl(url);
    setNaturalSize({ w: 0, h: 0 });
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [file]);

  if (!file || !imageUrl || typeof document === 'undefined') return null;

  const fitScale =
    naturalSize.w > 0 && naturalSize.h > 0
      ? Math.min(MAX_W / naturalSize.w, MAX_H / naturalSize.h)
      : 1;
  const displayW = naturalSize.w > 0 ? Math.max(120, Math.round(naturalSize.w * fitScale)) : 320;
  const displayH = naturalSize.h > 0 ? Math.max(120, Math.round(naturalSize.h * fitScale)) : 240;

  const startDrag = (mode: DragMode, e: React.PointerEvent<HTMLElement>) => {
    if (busy || saving) return;
    e.stopPropagation();
    dragRef.current = {
      mode,
      startX: e.clientX,
      startY: e.clientY,
      orig: { ...crop },
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    const { orig, mode } = drag;

    if (mode === 'move') {
      const nx = Math.min(Math.max(0, orig.x + dx), Math.max(0, displayW - orig.size));
      const ny = Math.min(Math.max(0, orig.y + dy), Math.max(0, displayH - orig.size));
      setCrop({ x: nx, y: ny, size: orig.size });
      return;
    }

    let nx = orig.x;
    let ny = orig.y;
    let nSize = orig.size;

    if (mode === 'se') {
      const delta = Math.abs(dx) > Math.abs(dy) ? dx : dy;
      const maxAllow = Math.min(displayW - orig.x, displayH - orig.y);
      nSize = Math.min(maxAllow, Math.max(MIN_SIZE, orig.size + delta));
    } else if (mode === 'nw') {
      const delta = Math.abs(dx) > Math.abs(dy) ? -dx : -dy;
      const maxGrow = Math.min(orig.x, orig.y);
      const maxSize = orig.size + maxGrow;
      nSize = Math.min(maxSize, Math.max(MIN_SIZE, orig.size + delta));
      nx = orig.x + (orig.size - nSize);
      ny = orig.y + (orig.size - nSize);
    } else if (mode === 'ne') {
      const delta = Math.abs(dx) > Math.abs(dy) ? dx : -dy;
      const maxSize = Math.min(displayW - orig.x, orig.y + orig.size);
      nSize = Math.min(maxSize, Math.max(MIN_SIZE, orig.size + delta));
      ny = orig.y + (orig.size - nSize);
    } else if (mode === 'sw') {
      const delta = Math.abs(dx) > Math.abs(dy) ? -dx : dy;
      const maxSize = Math.min(orig.x + orig.size, displayH - orig.y);
      nSize = Math.min(maxSize, Math.max(MIN_SIZE, orig.size + delta));
      nx = orig.x + (orig.size - nSize);
    }

    setCrop({ x: nx, y: ny, size: nSize });
  };

  const endDrag = (e: React.PointerEvent<HTMLElement>) => {
    dragRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleConfirmCrop = async () => {
    const img = imgRef.current;
    if (!img || !naturalSize.w || !naturalSize.h) {
      await onConfirm(file);
      return;
    }
    setSaving(true);
    try {
      const OUTPUT = 512;
      const canvas = document.createElement('canvas');
      canvas.width = OUTPUT;
      canvas.height = OUTPUT;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        await onConfirm(file);
        return;
      }

      const scaleX = naturalSize.w / displayW;
      const scaleY = naturalSize.h / displayH;
      const sx = crop.x * scaleX;
      const sy = crop.y * scaleY;
      const sw = crop.size * scaleX;
      const sh = crop.size * scaleY;

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, OUTPUT, OUTPUT);
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, OUTPUT, OUTPUT);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', 0.92),
      );
      if (!blob) {
        await onConfirm(file);
        return;
      }
      const cleanName = file.name.replace(/\.[^.]+$/, '') || 'avatar';
      const croppedFile = new File([blob], `${cleanName}.jpg`, { type: 'image/jpeg' });
      await onConfirm(croppedFile);
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy && !saving) onCancel();
      }}
      className="fixed inset-0 z-[10060] flex items-center justify-center p-4 bg-slate-900/50 animate-in fade-in duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl max-w-lg w-full border border-[#E2EAE5] shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150"
      >
        <div className="px-5 py-3.5 border-b border-[#EEF3EF] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-[#E5F5EB] border border-[#CBEAD8] text-[#166534] flex items-center justify-center shrink-0">
              <Crop className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-[#111827]">Adjust Photo</h3>
              <p className="text-[11px] text-[#64748B] truncate">Move or resize the square frame over your photo</p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy || saving}
            onClick={onCancel}
            aria-label="Close"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Full Photo Stage with Darkened Overlay & White Corner Crop Box */}
        <div className="p-4 bg-[#2c2c2c] flex items-center justify-center select-none">
          <div
            style={{ width: displayW, height: displayH }}
            className="relative overflow-hidden bg-black/40"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              ref={imgRef}
              src={imageUrl}
              alt="Crop source"
              draggable={false}
              onLoad={(e) => {
                const nw = e.currentTarget.naturalWidth;
                const nh = e.currentTarget.naturalHeight;
                setNaturalSize({ w: nw, h: nh });
                const fs = Math.min(MAX_W / nw, MAX_H / nh);
                const dw = Math.max(120, Math.round(nw * fs));
                const dh = Math.max(120, Math.round(nh * fs));
                const initSize = Math.round(Math.min(dw, dh) * 0.88);
                setCrop({
                  x: Math.round((dw - initSize) / 2),
                  y: Math.round((dh - initSize) / 2),
                  size: initSize,
                });
              }}
              style={{ width: displayW, height: displayH }}
              className="block object-contain pointer-events-none select-none"
            />

            {/* Square Crop Frame */}
            <div
              onPointerDown={(e) => startDrag('move', e)}
              onPointerMove={handlePointerMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              style={{
                left: crop.x,
                top: crop.y,
                width: crop.size,
                height: crop.size,
                boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.55)',
              }}
              className="absolute border border-white/60 cursor-move touch-none"
            >
              {/* Subtle 3x3 alignment grid */}
              <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
                <div className="border-r border-b border-white/25" />
                <div className="border-r border-b border-white/25" />
                <div className="border-b border-white/25" />
                <div className="border-r border-b border-white/25" />
                <div className="border-r border-b border-white/25" />
                <div className="border-b border-white/25" />
                <div className="border-r border-white/25" />
                <div className="border-r border-white/25" />
                <div />
              </div>

              {/* White L-shaped corner handles */}
              <div
                onPointerDown={(e) => startDrag('nw', e)}
                onPointerMove={handlePointerMove}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
                style={{ borderTop: '3px solid #ffffff', borderLeft: '3px solid #ffffff' }}
                className="absolute top-0 left-0 w-4 h-4 cursor-nwse-resize"
              />
              <div
                onPointerDown={(e) => startDrag('ne', e)}
                onPointerMove={handlePointerMove}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
                style={{ borderTop: '3px solid #ffffff', borderRight: '3px solid #ffffff' }}
                className="absolute top-0 right-0 w-4 h-4 cursor-nesw-resize"
              />
              <div
                onPointerDown={(e) => startDrag('sw', e)}
                onPointerMove={handlePointerMove}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
                style={{ borderBottom: '3px solid #ffffff', borderLeft: '3px solid #ffffff' }}
                className="absolute bottom-0 left-0 w-4 h-4 cursor-nesw-resize"
              />
              <div
                onPointerDown={(e) => startDrag('se', e)}
                onPointerMove={handlePointerMove}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
                style={{ borderBottom: '3px solid #ffffff', borderRight: '3px solid #ffffff' }}
                className="absolute bottom-0 right-0 w-4 h-4 cursor-nwse-resize"
              />
            </div>
          </div>
        </div>

        <div className="px-5 py-3.5 bg-white border-t border-[#EEF3EF] flex items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={busy || saving}
            onClick={onCancel}
            className="px-4 py-2 rounded-xl border border-[#E2EAE5] bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 transition cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy || saving}
            onClick={() => void handleConfirmCrop()}
            className="px-5 py-2 rounded-xl bg-[#166534] hover:bg-[#14532D] text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition cursor-pointer disabled:opacity-50"
          >
            {busy || saving ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Uploading...</span>
              </>
            ) : (
              <>
                <Check className="w-3.5 h-3.5" />
                <span>Save &amp; Upload</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
};
