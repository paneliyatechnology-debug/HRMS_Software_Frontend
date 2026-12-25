'use client';

import React, { useEffect, useState } from 'react';
import { Camera, ScanFace, Trash2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import { api } from '../../lib/api';
import { useCompanyLive } from '../../lib/useCompanyLive';
import { validateImageFile } from '../../lib/imageUtils';
import { AvatarCropModal } from './AvatarCropModal';

const LIMITED = ['EMPLOYEE', 'HR', 'MANAGER'];

export function ProfilePhotoCard() {
  const { user, updateUserProfile } = useAuth();
  const { showToast } = useSocket();
  const role = String(user?.role || '').toUpperCase();
  const limited = LIMITED.includes(role);
  const [faceStatus, setFaceStatus] = useState<{ enrolled: boolean; embeddingVersion: string | null; needsReenrollment: boolean } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [pendingCropFile, setPendingCropFile] = useState<File | null>(null);

  const performUpload = async (file: File) => {
    setUploading(true);
    try {
      const { assertFaceInPhoto } = await import('../../lib/faceMatch');
      const faceDescriptor = await assertFaceInPhoto(file);
      const saved = await api.uploadProfilePhoto(file, faceDescriptor);
      if (!saved.avatarUrl) throw new Error('Profile photo was not saved.');
      updateUserProfile({ avatarUrl: saved.avatarUrl, photoChangeAllowed: true });
      setPendingCropFile(null);
      showToast({ type: 'success', title: 'Photo saved', message: 'Your profile photo has been updated.' });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Photo could not be saved.';
      showToast({ type: 'error', title: 'Upload failed', message: msg });
    } finally {
      setUploading(false);
    }
  };

  const load = async () => {
    try {
      const fst = await api.getFaceBiometricStatus();
      setFaceStatus(fst);
    } catch {
      setFaceStatus(null);
    }
  };

  useEffect(() => {
    if (!user?.id || !limited) return;
    let active = true;
    api
      .getFaceBiometricStatus()
      .then((fst) => {
        if (active) setFaceStatus(fst);
      })
      .catch(() => {
        if (active) setFaceStatus(null);
      });
    return () => {
      active = false;
    };
  }, [user?.id, user?.avatarUrl, limited]);
  useCompanyLive(['employees'], () => {
    if (limited) void load();
  });

  if (!limited) return null;

  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="min-w-0 flex-1 space-y-1.5">
          <p className="text-sm font-black text-slate-900">Profile photo</p>
          <p className="text-xs text-slate-600">
            Upload a clear front-facing photo anytime. No admin approval is required.
          </p>
          <div className="flex flex-wrap gap-2">
            <label className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer">
              <Camera className="w-3.5 h-3.5" />
              <span>{uploading ? 'Uploading...' : user?.avatarUrl ? 'Change photo' : 'Upload photo'}</span>
              <input
                type="file"
                accept=".jpg,.jpeg,.png,image/jpeg,image/png"
                className="hidden"
                disabled={uploading}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = '';
                  if (!file) return;
                  const validation = validateImageFile(file);
                  if (!validation.valid) {
                    showToast({ type: 'error', title: 'Invalid image', message: validation.error || 'Choose a photo.' });
                    return;
                  }
                  setPendingCropFile(file);
                }}
              />
            </label>

            {faceStatus?.enrolled ? (
              <button
                type="button"
                onClick={async () => {
                  try {
                    await api.deleteFaceBiometrics();
                    showToast({ type: 'info', title: 'Biometrics removed', message: 'Your face biometrics were deleted.' });
                    await load();
                  } catch (err: unknown) {
                    const msg = err instanceof Error ? err.message : 'Could not delete biometrics.';
                    showToast({ type: 'error', title: 'Delete failed', message: msg });
                  }
                }}
                className="px-3 py-2 rounded-xl border border-rose-200 text-rose-700 hover:bg-rose-50 font-semibold text-xs flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Face Data
              </button>
            ) : (
              <span className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-600 font-semibold text-xs inline-flex items-center gap-1.5">
                <ScanFace className="w-3.5 h-3.5 text-emerald-700" />
                Face syncs on photo upload
              </span>
            )}
          </div>
          {faceStatus?.needsReenrollment && (
            <p className="mt-1 text-[11px] font-semibold text-amber-700">
              Upload a fresh clear photo to update your face attendance profile.
            </p>
          )}
        </div>
      </div>
      <AvatarCropModal
        file={pendingCropFile}
        busy={uploading}
        onCancel={() => setPendingCropFile(null)}
        onConfirm={performUpload}
      />
    </div>
  );
}
