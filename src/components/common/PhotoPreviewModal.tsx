'use client';

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { getSharpAvatarUrl } from '../../lib/imageUtils';

interface PhotoPreviewModalProps {
  imageUrl: string | null;
  title?: string;
  onClose: () => void;
}

export const PhotoPreviewModal: React.FC<PhotoPreviewModalProps> = ({
  imageUrl,
  title,
  onClose,
}) => {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!imageUrl) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [imageUrl, onClose]);

  if (!mounted || !imageUrl) return null;

  const displayUrl = getSharpAvatarUrl(imageUrl, 800);

  return createPortal(
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[10050] bg-slate-900/75 flex items-center justify-center p-4 animate-in fade-in"
    >
      <div className="relative bg-white rounded-2xl max-w-lg w-full p-3 shadow-2xl border border-slate-200 animate-in zoom-in-95 duration-150">
        <div className="flex items-center justify-between px-2 pb-2.5">
          <span className="text-sm font-bold text-slate-900 truncate pr-4">
            {title || 'Photo Preview'}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close preview"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="rounded-xl overflow-hidden bg-slate-100 flex items-center justify-center max-h-[75vh]">
          <img
            src={displayUrl}
            alt={title || 'Photo Preview'}
            className="max-w-full max-h-[75vh] object-contain"
          />
        </div>
      </div>
    </div>,
    document.body,
  );
};
