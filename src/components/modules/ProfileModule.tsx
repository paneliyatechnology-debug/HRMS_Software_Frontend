'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  User,
  Building2,
  Shield,
  Mail,
  Phone,
  MapPin,
  Calendar,
  Clock,
  RefreshCw,
  Copy,
  Check,
  AlertCircle,
  Briefcase,
  Pencil,
  Save,
  X,
  Camera,
  Loader2,
  ArrowLeft,
  CheckCircle2,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useCompanyLive } from '../../lib/useCompanyLive';
import { api } from '../../lib/api';
import { getSharpAvatarUrl, validateImageFile } from '../../lib/imageUtils';
import { AvatarCropModal } from '../common/AvatarCropModal';
import { PhotoPreviewModal } from '../common/PhotoPreviewModal';

/* ==========================================================================
   TYPE DEFINITIONS (Matching /api/users/profile response)
   ========================================================================== */

export interface ProfileUser {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  gender: 'Male' | 'Female' | 'Other' | null;
  dateOfBirth?: string | null;
  address: string | null;
  avatarUrl: string | null;
  companyId: string | null;
  companyName: string | null;
  role: string;
  status: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProfileCompany {
  id: string;
  name: string;
  email: string;
  phone: string;
  gstNumber: string | null;
  industrySector: string;
  industryId: string | null;
  state: string;
  city: string;
  address: string;
  status: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProfileResponseData {
  user: ProfileUser;
  role: string;
  company: ProfileCompany | null;
}

interface ProfileModuleProps {
  onNavigateSettings?: () => void;
}

type EditFormState = {
  firstName: string;
  lastName: string;
  phone: string;
  gender: '' | 'Male' | 'Female' | 'Other';
  dateOfBirth: string;
  address: string;
};

export const ProfileModule: React.FC<ProfileModuleProps> = () => {
  const { updateUserProfile } = useAuth();
  const [profileData, setProfileData] = useState<ProfileResponseData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [previewPhotoUrl, setPreviewPhotoUrl] = useState<string | null>(null);

  const [isEditing, setIsEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<EditFormState>({
    firstName: '',
    lastName: '',
    phone: '',
    gender: '',
    dateOfBirth: '',
    address: '',
  });
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [pendingCropFile, setPendingCropFile] = useState<File | null>(null);

  const fetchProfile = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const apiRes = await api.getProfile();
      const data = apiRes && (apiRes as ProfileResponseData).user ? (apiRes as ProfileResponseData) : null;
      if (data && data.user) {
        setProfileData(data);
      } else {
        throw new Error('Invalid profile response received from server.');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to load your profile details.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    api
      .getProfile()
      .then((apiRes) => {
        if (!active) return;
        const data = apiRes && (apiRes as ProfileResponseData).user ? (apiRes as ProfileResponseData) : null;
        if (data && data.user) {
          setProfileData(data);
        } else {
          setError('Invalid profile response received from server.');
        }
      })
      .catch((err: unknown) => {
        if (!active) return;
        const msg = err instanceof Error ? err.message : 'Unable to load your profile details.';
        setError(msg);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useCompanyLive(['employees', 'settings'], () => {
    if (!isEditing) void fetchProfile();
  });

  const handleCopy = (text: string, key: string) => {
    if (!text) return;
    navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const openEdit = () => {
    const u = profileData?.user;
    if (!u) return;
    setForm({
      firstName: u.firstName || '',
      lastName: u.lastName || '',
      phone: u.phone || '',
      gender: (u.gender || '') as EditFormState['gender'],
      dateOfBirth: u.dateOfBirth ? String(u.dateOfBirth).slice(0, 10) : '',
      address: u.address || '',
    });
    setFeedback(null);
    setIsEditing(true);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const firstName = form.firstName.trim();
    const lastName = form.lastName.trim();
    if (!firstName || !lastName) {
      setFeedback({ tone: 'error', text: 'First name and last name are required.' });
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const payload = {
        firstName,
        lastName,
        phone: form.phone.trim() || null,
        gender: form.gender ? form.gender : null,
        dateOfBirth: form.dateOfBirth.trim() || null,
        address: form.address.trim() || null,
      };
      const res = await api.updateOwnProfile(payload);
      const updatedUser = res?.user;
      if (updatedUser) {
        setProfileData((prev) => (prev ? { ...prev, user: { ...prev.user, ...updatedUser } } : prev));
        updateUserProfile({
          firstName: updatedUser.firstName,
          lastName: updatedUser.lastName,
          phone: updatedUser.phone || undefined,
          gender: updatedUser.gender || undefined,
          address: updatedUser.address || undefined,
        });
      }
      setIsEditing(false);
      setFeedback({ tone: 'success', text: 'Profile updated successfully.' });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not update your profile.';
      setFeedback({ tone: 'error', text: msg });
    } finally {
      setSaving(false);
    }
  };

  const handlePhotoConfirm = async (file: File) => {
    setUploadingPhoto(true);
    setFeedback(null);
    try {
      const roleUpper = String(profileData?.user?.role || '').toUpperCase();
      const isAdmin = roleUpper === 'ADMIN' || roleUpper === 'SUPER_ADMIN';
      let faceDescriptor: number[] | null = null;
      if (!isAdmin) {
        const { assertFaceInPhoto } = await import('../../lib/faceMatch');
        faceDescriptor = await assertFaceInPhoto(file);
      }
      const saved = await api.uploadProfilePhoto(file, faceDescriptor);
      if (!saved?.avatarUrl) throw new Error('Profile photo was not saved.');
      setProfileData((prev) =>
        prev ? { ...prev, user: { ...prev.user, avatarUrl: saved.avatarUrl } } : prev,
      );
      updateUserProfile({ avatarUrl: saved.avatarUrl, photoChangeAllowed: true });
      setPendingCropFile(null);
      setFeedback({ tone: 'success', text: 'Profile photo updated successfully.' });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Profile photo could not be updated.';
      setFeedback({ tone: 'error', text: msg });
    } finally {
      setUploadingPhoto(false);
    }
  };

  const formatDate = (isoString?: string | null) => {
    if (!isoString) return '—';
    try {
      const d = new Date(isoString);
      if (isNaN(d.getTime())) return isoString;
      return d.toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
    } catch {
      return isoString || '—';
    }
  };

  const formatDateTime = (isoString?: string | null) => {
    if (!isoString) return '—';
    try {
      const d = new Date(isoString);
      if (isNaN(d.getTime())) return isoString;
      return d.toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return isoString || '—';
    }
  };

  if (loading) {
    return (
      <div className="space-y-6 w-full p-4 sm:p-6 animate-in fade-in duration-200">
        <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/90 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-slate-100 animate-pulse" />
            <div className="space-y-2">
              <div className="w-48 h-6 bg-slate-100 rounded-md animate-pulse" />
              <div className="w-32 h-4 bg-slate-100 rounded-md animate-pulse" />
            </div>
          </div>
          <div className="w-28 h-9 bg-slate-100 rounded-xl animate-pulse" />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {[0, 1].map((card) => (
            <div key={card} className="bg-white rounded-3xl p-6 border border-slate-200/90 shadow-xs space-y-4">
              <div className="w-40 h-5 bg-slate-100 rounded-md animate-pulse" />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {[...Array(6)].map((_, i) => (
                  <div key={i} className="p-3 bg-slate-50/70 rounded-xl space-y-1">
                    <div className="w-20 h-3 bg-slate-200/60 rounded-sm animate-pulse" />
                    <div className="w-32 h-4 bg-slate-200/80 rounded-sm animate-pulse" />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (error || !profileData) {
  return (
      <div className="bg-white rounded-3xl p-8 sm:p-12 border border-slate-200/90 shadow-xs text-center max-w-xl mx-auto my-12 space-y-4">
        <div className="w-14 h-14 rounded-2xl text-rose-600 border border-rose-200 flex items-center justify-center mx-auto">
          <AlertCircle className="w-7 h-7" />
        </div>
        <div className="space-y-1">
          <h3 className="text-lg font-bold text-slate-900">Failed to Load Profile</h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {error || 'Unable to retrieve your profile details from the server.'}
          </p>
        </div>
        <button
          onClick={() => void fetchProfile()}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-bold text-xs shadow-xs transition-all cursor-pointer"
        >
          <RefreshCw className="w-4 h-4" />
          <span>Try Again</span>
        </button>
      </div>
    );
  }

  const user = profileData.user;
  const role = profileData.role || user?.role || 'USER';
  const company = profileData.company || null;
  const fullName = `${user?.firstName || ''} ${user?.lastName || ''}`.trim() || 'User Profile';
  const initials = `${user?.firstName?.[0] || 'U'}${user?.lastName?.[0] || ''}`.toUpperCase();

  if (isEditing) {
    return (
      <div className="min-h-[calc(100dvh-64px)] w-full bg-white p-4 sm:p-6 space-y-5 animate-in fade-in duration-200">
        <div className="w-full space-y-5">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                disabled={saving || uploadingPhoto}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer transition disabled:opacity-50"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>
              <div>
                <h2 className="text-lg font-bold text-slate-900">Edit Profile</h2>
                <p className="text-xs text-slate-500">Update your personal details and profile photo</p>
              </div>
            </div>
          </div>

          <form onSubmit={handleSaveProfile} className="w-full space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-2xl bg-slate-50 border border-slate-200">
              <div className="flex items-center gap-3.5 min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    if (user?.avatarUrl) setPreviewPhotoUrl(user.avatarUrl);
                  }}
                  className={`w-16 h-16 rounded-full bg-emerald-100 border border-emerald-200 flex items-center justify-center overflow-hidden shrink-0 ${
                    user?.avatarUrl ? 'cursor-pointer hover:ring-4 hover:ring-emerald-200 transition' : 'cursor-default'
                  }`}
                >
                  {user?.avatarUrl ? (
                    <img
                      src={getSharpAvatarUrl(user.avatarUrl, 160)}
                      alt={fullName}
                      className="w-full h-full object-cover object-top"
                    />
                  ) : (
                    <span className="text-lg font-bold text-[#166534]">{initials}</span>
                  )}
                </button>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-900">Profile Photo</p>
                  <p className="text-xs text-slate-500">Only .jpg, .jpeg, .png supported &bull; Adjust in square box</p>
                </div>
              </div>
              <label className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#166534] hover:bg-[#14532D] text-white text-xs font-bold cursor-pointer shrink-0">
                {uploadingPhoto ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Camera className="w-3.5 h-3.5" />}
                <span>{uploadingPhoto ? 'Uploading...' : 'Change Photo'}</span>
                <input
                  type="file"
                  accept=".jpg,.jpeg,.png,image/jpeg,image/png"
                  disabled={uploadingPhoto}
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    const val = validateImageFile(file);
                    if (!val.valid) {
                      setFeedback({ tone: 'error', text: val.error || 'Choose a valid image.' });
                      return;
                    }
                    setPendingCropFile(file);
                  }}
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1.5">First Name</label>
                <input
                  type="text"
                  required
                  value={form.firstName}
                  onChange={(e) => setForm((f) => ({ ...f, firstName: e.target.value }))}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:border-[#166534]"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1.5">Last Name</label>
                <input
                  type="text"
                  required
                  value={form.lastName}
                  onChange={(e) => setForm((f) => ({ ...f, lastName: e.target.value }))}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:border-[#166534]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1.5">Phone</label>
                <input
                  type="tel"
                  value={form.phone}
                  onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:border-[#166534]"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1.5">Gender</label>
                <select
                  value={form.gender}
                  onChange={(e) => setForm((f) => ({ ...f, gender: e.target.value as any }))}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-[#166534]"
                >
                  <option value="">Select</option>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                </select>
              </div>
            </div>

            <div className="text-xs">
              <label className="block font-bold text-slate-700 mb-1.5">Address</label>
              <textarea
                rows={3}
                value={form.address}
                onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:border-[#166534]"
              />
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                disabled={saving}
                className="px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#166534] hover:bg-[#14532D] text-white text-xs font-bold shadow-xs cursor-pointer disabled:opacity-60"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{saving ? 'Saving...' : 'Save Changes'}</span>
              </button>
            </div>
          </form>
        </div>

        {pendingCropFile && (
          <AvatarCropModal
            file={pendingCropFile}
            onCancel={() => setPendingCropFile(null)}
            onConfirm={(croppedFile) => {
              setPendingCropFile(null);
              void handlePhotoConfirm(croppedFile);
            }}
          />
        )}

        <PhotoPreviewModal
          imageUrl={previewPhotoUrl}
          title={fullName}
          onClose={() => setPreviewPhotoUrl(null)}
        />
      </div>
    );
  }

  return (
    <div className="min-h-[calc(100dvh-64px)] w-full bg-white p-4 sm:p-6 space-y-6 animate-in fade-in duration-200">
      <AvatarCropModal
        file={pendingCropFile}
        busy={uploadingPhoto}
        onCancel={() => setPendingCropFile(null)}
        onConfirm={handlePhotoConfirm}
      />

      {feedback && (
        <div
          className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs font-semibold ${
            feedback.tone === 'success'
              ? 'bg-[#E8F5ED] border-[#BCE2C9] text-[#166534]'
              : 'bg-rose-50 border-rose-200 text-rose-700'
          }`}
        >
          <span className="inline-flex items-center gap-2">
            {feedback.tone === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-1 rounded-lg hover:bg-black/5 cursor-pointer"
            aria-label="Dismiss message"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 1. TOP HERO PROFILE CARD */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/90 shadow-xs relative overflow-hidden">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6 relative z-10">
          <div className="flex items-center gap-4 sm:gap-5 min-w-0">
            {/* Avatar with preview on click + direct change button */}
            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => {
                  if (user?.avatarUrl) setPreviewPhotoUrl(user.avatarUrl);
                }}
                title={user?.avatarUrl ? 'Click to preview photo' : undefined}
                className={`w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-gradient-to-br from-emerald-600 to-teal-800 text-white font-extrabold text-2xl sm:text-3xl flex items-center justify-center shadow-md tracking-wider overflow-hidden ${
                  user?.avatarUrl ? 'cursor-pointer hover:ring-4 hover:ring-emerald-200 transition' : 'cursor-default'
                }`}
              >
                {user?.avatarUrl ? (
                  <img
                    src={getSharpAvatarUrl(user.avatarUrl, 160)}
                    alt={fullName}
                    className="w-full h-full object-cover object-top rounded-full"
                  />
                ) : (
                  <span>{initials}</span>
                )}
              </button>
              <label
                title="Change profile photo"
                className="absolute -bottom-0.5 -right-0.5 w-7 h-7 rounded-full bg-[#166534] hover:bg-[#0A4D33] text-white border-2 border-white shadow-sm flex items-center justify-center cursor-pointer transition"
              >
                {uploadingPhoto ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Camera className="w-3.5 h-3.5" />}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  disabled={uploadingPhoto}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = '';
                    if (!file) return;
                    const validation = validateImageFile(file);
                    if (!validation.valid) {
                      setFeedback({ tone: 'error', text: validation.error || 'Choose a valid image.' });
                      return;
                    }
                    setPendingCropFile(file);
                  }}
                />
              </label>
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight truncate">
                  {fullName}
                </h1>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <Shield className="w-3 h-3" />
                  <span>{user?.role || role || 'USER'}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-[11px] font-bold bg-slate-50 text-slate-700 border border-slate-200">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  <span>{user?.status || 'Active'}</span>
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-y-1 gap-x-4 text-xs text-slate-500 mt-1.5">
                {user?.email && (
                  <span className="inline-flex items-center gap-1.5 text-slate-600 truncate">
                    <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span>{user.email}</span>
                  </span>
                )}
                {user?.phone && (
                  <span className="inline-flex items-center gap-1.5 text-slate-600">
                    <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span>{user.phone}</span>
                  </span>
                )}
                {user?.companyName && (
                  <span className="inline-flex items-center gap-1.5 text-slate-600">
                    <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="font-medium text-slate-800">{user.companyName}</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex sm:flex-col items-center sm:items-end justify-between sm:justify-center w-full sm:w-auto gap-2.5 shrink-0 pt-3 sm:pt-0 border-t sm:border-t-0 border-slate-100">
            {!isEditing && (
              <button
                type="button"
                onClick={openEdit}
                className="inline-flex items-center gap-1.5 px-4 h-9 rounded-xl bg-[#166534] hover:bg-[#0A4D33] text-white text-xs font-bold shadow-xs transition cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Edit Profile</span>
              </button>
            )}
            <span className="text-[11px] text-slate-400 flex items-center gap-1 font-medium">
              <Calendar className="w-3 h-3 text-slate-400" />
              <span>Joined {formatDate(user?.createdAt)}</span>
            </span>
          </div>
        </div>
      </div>

      {/* 2. 2-COLUMN DETAILS LAYOUT */}
      <div className={`grid grid-cols-1 ${company ? 'lg:grid-cols-2' : 'lg:grid-cols-1'} gap-6 items-start`}>
        {/* CARD A: USER DETAILS / EDIT FORM */}
        <div className="bg-white rounded-3xl p-6 border border-slate-200/90 shadow-xs space-y-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl text-emerald-700 border border-emerald-200 flex items-center justify-center font-bold">
                <User className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm sm:text-base font-bold text-slate-900">
                  {isEditing ? 'Edit Personal Details' : 'User Account Details'}
                </h2>
                <p className="text-[11px] text-slate-500">
                  {isEditing ? 'Update your profile information directly' : 'Personal credentials and account identifiers'}
                </p>
              </div>
            </div>
            {!isEditing && (
              <button
                type="button"
                onClick={openEdit}
                className="text-[11px] font-bold text-[#166534] hover:text-[#0A4D33] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#E8F5ED] border border-[#CBE7D5] cursor-pointer transition"
              >
                <Pencil className="w-3 h-3" />
                <span>Edit</span>
              </button>
            )}
          </div>

          {isEditing ? (
            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-slate-600">First Name *</span>
                  <input
                    type="text"
                    required
                    value={form.firstName}
                    onChange={(e) => setForm({ ...form, firstName: e.target.value })}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-800 focus:outline-none focus:bg-white focus:border-[#166534] focus:ring-2 focus:ring-[#166534]/15"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-slate-600">Last Name *</span>
                  <input
                    type="text"
                    required
                    value={form.lastName}
                    onChange={(e) => setForm({ ...form, lastName: e.target.value })}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-800 focus:outline-none focus:bg-white focus:border-[#166534] focus:ring-2 focus:ring-[#166534]/15"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-slate-600">Phone Number</span>
                  <input
                    type="tel"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="Enter phone number"
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-800 focus:outline-none focus:bg-white focus:border-[#166534] focus:ring-2 focus:ring-[#166534]/15"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-slate-600">Gender</span>
                  <select
                    value={form.gender}
                    onChange={(e) => setForm({ ...form, gender: e.target.value as EditFormState['gender'] })}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-800 focus:outline-none focus:bg-white focus:border-[#166534] focus:ring-2 focus:ring-[#166534]/15"
                  >
                    <option value="">Not specified</option>
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                </label>

                <label className="block space-y-1 sm:col-span-2">
                  <span className="text-[11px] font-bold text-slate-600">Date of Birth</span>
                  <input
                    type="date"
                    value={form.dateOfBirth}
                    onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-800 focus:outline-none focus:bg-white focus:border-[#166534] focus:ring-2 focus:ring-[#166534]/15"
                  />
                </label>

                <label className="block space-y-1 sm:col-span-2">
                  <span className="text-[11px] font-bold text-slate-600">Residential Address</span>
                  <textarea
                    rows={3}
                    value={form.address}
                    onChange={(e) => setForm({ ...form, address: e.target.value })}
                    placeholder="Enter your residential address"
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-800 focus:outline-none focus:bg-white focus:border-[#166534] focus:ring-2 focus:ring-[#166534]/15 resize-none"
                  />
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    setIsEditing(false);
                    setFeedback(null);
                  }}
                  className="px-4 h-9 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 h-9 rounded-xl bg-[#166534] hover:bg-[#0A4D33] text-white text-xs font-bold shadow-xs cursor-pointer disabled:opacity-60"
                >
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>{saving ? 'Saving...' : 'Save Changes'}</span>
                </button>
              </div>
            </form>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
              <div className="p-3 bg-slate-50/70 border border-slate-100 rounded-xl space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">First Name</span>
                <span className="font-semibold text-slate-800 text-sm block">{user?.firstName || '—'}</span>
              </div>

              <div className="p-3 bg-slate-50/70 border border-slate-100 rounded-xl space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Last Name</span>
                <span className="font-semibold text-slate-800 text-sm block">{user?.lastName || '—'}</span>
              </div>

              <div className="p-3 bg-slate-50/70 border border-slate-100 rounded-xl space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Email Address</span>
                <span className="font-semibold text-slate-800 truncate block" title={user?.email}>
                  {user?.email || '—'}
                </span>
              </div>

              <div className="p-3 bg-slate-50/70 border border-slate-100 rounded-xl space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Phone Number</span>
                <span className="font-semibold text-slate-800 block">{user?.phone || '—'}</span>
              </div>

              <div className="p-3 bg-slate-50/70 border border-slate-100 rounded-xl space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Gender</span>
                <span className="font-semibold text-slate-800 block capitalize">{user?.gender || 'Not specified'}</span>
              </div>

              <div className="p-3 bg-slate-50/70 border border-slate-100 rounded-xl space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Date of Birth</span>
                <span className="font-semibold text-slate-800 block">{user?.dateOfBirth ? formatDate(user.dateOfBirth) : 'Not specified'}</span>
              </div>

              <div className="p-3 bg-slate-50/70 border border-slate-100 rounded-xl space-y-1 sm:col-span-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Residential Address</span>
                <span className="font-semibold text-slate-800 block">{user?.address || 'Not specified'}</span>
              </div>

              <div className="p-3 bg-slate-50/70 border border-slate-100 rounded-xl space-y-1 sm:col-span-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">User System ID</span>
                  {user?.id && (
                    <button
                      type="button"
                      onClick={() => handleCopy(user.id, 'user-id')}
                      className="text-[10px] font-semibold text-slate-500 hover:text-emerald-700 flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      {copiedKey === 'user-id' ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-600" />
                          <span className="text-emerald-600 font-bold">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
                <span className="font-mono text-xs text-slate-700 block truncate select-all">{user?.id || '—'}</span>
              </div>

              <div className="p-3 bg-slate-50/70 border border-slate-100 rounded-xl space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block flex items-center gap-1">
                  <Clock className="w-3 h-3" /> Created At
                </span>
                <span className="font-semibold text-slate-700 text-xs block">{formatDateTime(user?.createdAt)}</span>
              </div>

              <div className="p-3 bg-slate-50/70 border border-slate-100 rounded-xl space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block flex items-center gap-1">
                  <Clock className="w-3 h-3" /> Updated At
                </span>
                <span className="font-semibold text-slate-700 text-xs block">{formatDateTime(user?.updatedAt)}</span>
              </div>
            </div>
          )}
        </div>

        {/* CARD B: COMPANY DETAILS */}
        {company && (
          <div className="bg-white rounded-3xl p-6 border border-slate-200/90 shadow-xs space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl text-teal-700 border border-teal-200 flex items-center justify-center font-bold">
                  <Building2 className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm sm:text-base font-bold text-slate-900">Company Information</h2>
                  <p className="text-[11px] text-slate-500">Associated tenant workspace &amp; organization profile</p>
                </div>
              </div>
              <span className="text-[10px] font-bold uppercase bg-teal-50 text-teal-700 border border-teal-200 px-2 py-0.5 rounded-md">
                {company.status || 'Active'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
              <div className="p-3 bg-slate-50/70 border border-slate-100 rounded-xl space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Company Name</span>
                <span className="font-bold text-slate-900 text-sm block">{company.name || user?.companyName || '—'}</span>
              </div>

              <div className="p-3 bg-slate-50/70 border border-slate-100 rounded-xl space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block flex items-center gap-1">
                  <Briefcase className="w-3 h-3" /> Industry Sector
                </span>
                <span className="font-semibold text-slate-800 block">{company.industrySector || '—'}</span>
              </div>

              <div className="p-3 bg-slate-50/70 border border-slate-100 rounded-xl space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Official Email</span>
                <span className="font-semibold text-slate-800 truncate block" title={company.email}>
                  {company.email || '—'}
                </span>
              </div>

              <div className="p-3 bg-slate-50/70 border border-slate-100 rounded-xl space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Contact Phone</span>
                <span className="font-semibold text-slate-800 block">{company.phone || '—'}</span>
              </div>

              <div className="p-3 bg-slate-50/70 border border-slate-100 rounded-xl space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">GSTIN / Tax ID</span>
                <span className="font-semibold text-slate-800 block font-mono">{company.gstNumber || 'Not Registered'}</span>
              </div>

              <div className="p-3 bg-slate-50/70 border border-slate-100 rounded-xl space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block flex items-center gap-1">
                  <MapPin className="w-3 h-3" /> Location
                </span>
                <span className="font-semibold text-slate-800 block">
                  {company.city ? `${company.city}, ${company.state}` : company.state || '—'}
                </span>
              </div>

              <div className="p-3 bg-slate-50/70 border border-slate-100 rounded-xl space-y-1 sm:col-span-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Registered Address</span>
                <span className="font-semibold text-slate-800 block">{company.address || '—'}</span>
              </div>

              <div className="p-3 bg-slate-50/70 border border-slate-100 rounded-xl space-y-1 sm:col-span-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Company Workspace ID</span>
                  {company.id && (
                    <button
                      type="button"
                      onClick={() => handleCopy(company.id, 'company-id')}
                      className="text-[10px] font-semibold text-slate-500 hover:text-emerald-700 flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      {copiedKey === 'company-id' ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-600" />
                          <span className="text-emerald-600 font-bold">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
                <span className="font-mono text-xs text-slate-700 block truncate select-all">{company.id || user?.companyId || '—'}</span>
              </div>

              <div className="p-3 bg-slate-50/70 border border-slate-100 rounded-xl space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block flex items-center gap-1">
                  <Calendar className="w-3 h-3" /> Established
                </span>
                <span className="font-semibold text-slate-700 text-xs block">{formatDate(company.createdAt)}</span>
              </div>

              <div className="p-3 bg-slate-50/70 border border-slate-100 rounded-xl space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block flex items-center gap-1">
                  <Clock className="w-3 h-3" /> Record Updated
                </span>
                <span className="font-semibold text-slate-700 text-xs block">{formatDate(company.updatedAt)}</span>
              </div>
            </div>
          </div>
        )}
      </div>

      <PhotoPreviewModal
        imageUrl={previewPhotoUrl}
        title={fullName}
        onClose={() => setPreviewPhotoUrl(null)}
      />
    </div>
  );
};
