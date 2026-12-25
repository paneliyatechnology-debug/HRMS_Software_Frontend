'use client';

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Camera, Loader2, AlertCircle, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import { api } from '../../lib/api';
import { validateImageFile } from '../../lib/imageUtils';
import { AvatarCropModal } from '../common/AvatarCropModal';

interface MandatoryProfilePhotoModalProps {
  isOpen: boolean;
  onClose?: () => void;
}

export const MandatoryProfilePhotoModal: React.FC<MandatoryProfilePhotoModalProps> = ({ isOpen, onClose }) => {
  const { user, updateUserProfile } = useAuth();
  const { showToast } = useSocket();
  const [mounted, setMounted] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [pendingCropFile, setPendingCropFile] = useState<File | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    import('../../lib/faceMatch')
      .then((m) => m.preloadFaceModels())
      .catch(() => {});
  }, [isOpen]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  if (!mounted || !isOpen || !user) return null;

  const performUpload = async (file: File) => {
    setUploading(true);
    setError(null);
    const localPreview = URL.createObjectURL(file);
    setPreviewUrl(localPreview);
    try {
      const { assertFaceInPhoto } = await import('../../lib/faceMatch');
      const faceDescriptor = await assertFaceInPhoto(file);
      const saved = await api.uploadProfilePhoto(file, faceDescriptor);
      if (!saved?.avatarUrl) {
        throw new Error('Profile photo was not saved.');
      }
      updateUserProfile({ avatarUrl: saved.avatarUrl, photoChangeAllowed: false });
      setPendingCropFile(null);
      showToast({
        type: 'success',
        title: 'Profile Photo Saved',
        message: 'Your profile picture has been updated.',
      });
    } catch (err: unknown) {
      setPreviewUrl(null);
      const msg = err instanceof Error ? err.message : 'Could not upload profile picture.';
      setError(msg);
      showToast({
        type: 'error',
        title: 'Upload Failed',
        message: msg,
      });
    } finally {
      setUploading(false);
    }
  };

  const fullName = `${user.firstName || ''} ${user.lastName || ''}`.trim() || 'Employee';
  const initials = `${(user.firstName || 'E')[0] || ''}${(user.lastName || '')[0] || ''}`.toUpperCase();

  const modalContent = (
    <div className="fixed inset-0 z-[260] bg-slate-900/35 flex items-center justify-center p-4 animate-in fade-in">
      <div className="relative bg-white rounded-2xl w-full max-w-md shadow-2xl border border-slate-200 overflow-hidden animate-in zoom-in-95 duration-150">
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            disabled={uploading}
            aria-label="Close"
            title="Close"
            className="absolute top-3.5 right-3.5 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <X className="w-4 h-4" />
          </button>
        )}
        <div className="p-6 text-center space-y-4">
          <div className="w-20 h-20 rounded-full mx-auto bg-emerald-50 border-2 border-emerald-200 flex items-center justify-center overflow-hidden relative">
            {previewUrl ? (
              <img src={previewUrl} alt={fullName} className="w-full h-full object-cover object-top" />
            ) : (
              <span className="text-xl font-bold text-[#166534]">{initials || 'E'}</span>
            )}
            {uploading && (
              <div className="absolute inset-0 bg-slate-900/50 flex items-center justify-center">
                <Loader2 className="w-6 h-6 text-white animate-spin" />
              </div>
            )}
          </div>

          <div>
            <h3 className="text-base font-bold text-slate-900">Set Your Profile Picture</h3>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              Welcome, <span className="font-semibold text-slate-700">{fullName}</span>. Please upload a clear, front-facing profile photo to continue.
            </p>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2 text-left">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="pt-1">
            <label
              className={`w-full py-2.5 px-4 rounded-xl bg-[#166534] hover:bg-[#14532D] text-white font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-2 transition-colors shadow-xs ${
                uploading ? 'opacity-60 cursor-wait pointer-events-none' : 'cursor-pointer'
              }`}
            >
              {uploading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Uploading...</span>
                </>
              ) : (
                <>
                  <Camera className="w-4 h-4" />
                  <span>Upload Profile Photo</span>
                </>
              )}
              <input
                type="file"
                accept=".jpg,.jpeg,.png,image/jpeg,image/png"
                disabled={uploading}
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  const val = validateImageFile(file);
                  if (!val.valid) {
                    setError(val.error || 'Invalid image file.');
                    return;
                  }
                  setError(null);
                  setPendingCropFile(file);
                }}
              />
            </label>
            <p className="text-[11px] text-slate-400 mt-2">
              Only .jpg, .jpeg, or .png supported. Clear face required.
            </p>
          </div>
        </div>
      </div>

      {pendingCropFile && (
        <AvatarCropModal
          file={pendingCropFile}
          onCancel={() => setPendingCropFile(null)}
          onConfirm={(croppedFile) => {
            setPendingCropFile(null);
            void performUpload(croppedFile);
          }}
        />
      )}
    </div>
  );

  return createPortal(modalContent, document.body);
};
