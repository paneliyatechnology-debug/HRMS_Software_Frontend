'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Crosshair,
  History,
  Info,
  Laptop,
  Loader2,
  Lock,
  MapPin,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Smartphone,
  Trash2,
  Wifi,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { api, type AttendanceVerificationMode, type OfficeGeofenceApiData } from '../../lib/api';
import { getAttendanceDevicePayload } from '../../lib/deviceDetector';
import { getCurrentGPSLocation, saveOfficeGeofenceConfig } from '../../lib/geoService';

type Fence = {
  officeName?: string;
  latitude: number | string | null;
  longitude: number | string | null;
  radiusMeters: number;
  enabled: boolean;
  ipCheckEnabled: boolean;
  dynamicIpFallbackEnabled: boolean;
  verificationMode: AttendanceVerificationMode;
  faceVerificationRequired: boolean;
  deviceVerificationRequired: boolean;
  allowedIpAddresses: string[];
};

type StatusNotice = {
  tone: 'success' | 'error' | 'info';
  text: string;
};

type RegisteredDeviceRow = {
  id: string;
  userId: string | null;
  userName: string | null;
  userEmail: string | null;
  deviceFingerprint: string;
  deviceName: string;
  platform: string;
  deviceType: string | null;
  os: string | null;
  browser: string | null;
  lastIp: string | null;
  isActive: boolean;
  lastUsedAt: string | null;
  createdAt: string;
};

type IpHistoryRow = {
  id: string;
  actorName: string | null;
  eventType: string;
  previousIps: string[];
  newIps: string[];
  detectedIp: string | null;
  ipVersion: string | null;
  note: string | null;
  createdAt: string;
};

type VerificationAuditRow = {
  id: string;
  userName: string | null;
  punchAction: string;
  source: string;
  outcome: 'ALLOWED' | 'FALLBACK_ALLOWED' | 'BLOCKED';
  verificationMode: string;
  clientIp: string | null;
  ipVersion: string | null;
  ipMatched: boolean;
  fallbackUsed: boolean;
  gpsChecked: boolean;
  gpsMatched: boolean;
  gpsDistanceMeters: number | null;
  faceChecked: boolean;
  faceMatched: boolean;
  deviceChecked: boolean;
  deviceMatched: boolean;
  reason: string | null;
  createdAt: string;
};

type LeafletLib = {
  map: (el: HTMLDivElement) => LeafletMap;
  tileLayer: (url: string, opts: { attribution: string }) => { addTo: (map: LeafletMap) => void };
  divIcon: (opts: { className: string; html: string; iconSize: [number, number]; iconAnchor: [number, number] }) => unknown;
  marker: (point: [number, number], opts: { icon: unknown }) => {
    addTo: (map: LeafletMap) => { setLatLng: (point: [number, number]) => void };
  };
  circle: (
    point: [number, number],
    opts: { radius: number; color: string; weight: number; fillColor: string; fillOpacity: number },
  ) => {
    addTo: (map: LeafletMap) => { setLatLng: (point: [number, number]) => void; setRadius: (meters: number) => void };
  };
};

type LeafletMap = {
  setView: (center: [number, number], zoom: number) => LeafletMap;
  panTo: (center: [number, number]) => void;
  on: (event: string, handler: (event: { latlng: { lat: number; lng: number } }) => void) => void;
  remove: () => void;
};

const RADIUS_PRESETS = [50, 100, 200, 500, 1000];

const VERIFICATION_MODES: Array<{
  id: AttendanceVerificationMode;
  label: string;
  desc: string;
}> = [
  { id: 'COMBINED', label: 'Combined Verification', desc: 'Enforces all enabled checks with optional Dynamic IP Fallback' },
  { id: 'IP_ONLY', label: 'IP Address Verification', desc: 'Verify office IPv4/IPv6 or CIDR (supports Dynamic IP Fallback)' },
  { id: 'GPS_ONLY', label: 'GPS Geofencing', desc: 'Verify employee GPS location within configured office radius' },
  { id: 'FACE_ONLY', label: 'Face Verification', desc: 'Require live biometric face check on attendance' },
  { id: 'DEVICE_ONLY', label: 'Registered Device', desc: 'Allow attendance only from admin-registered devices' },
  { id: 'STANDARD', label: 'Smart Hybrid', desc: 'Office IP or GPS geofence, plus configured Face & Device rules' },
];

function ToggleSwitch({
  checked,
  onChange,
  label,
  description,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-xs font-bold text-slate-800">{label}</p>
        {description && <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">{description}</p>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-emerald-600/30 disabled:opacity-50 cursor-pointer ${
          checked ? 'bg-[#166534]' : 'bg-slate-200'
        }`}
      >
        <span
          className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow-xs transition-transform duration-200 ${
            checked ? 'translate-x-5.5' : 'translate-x-1'
          }`}
        />
      </button>
    </div>
  );
}

function OfficeAreaMap({
  latitude,
  longitude,
  radiusMeters,
  onPick,
}: {
  latitude: number;
  longitude: number;
  radiusMeters: number;
  onPick: (latitude: number, longitude: number) => void;
}) {
  const holder = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const markerRef = useRef<{ setLatLng: (point: [number, number]) => void } | null>(null);
  const circleRef = useRef<{ setLatLng: (point: [number, number]) => void; setRadius: (meters: number) => void } | null>(null);
  const pickRef = useRef(onPick);
  const pointRef = useRef({ latitude, longitude, radiusMeters });

  useEffect(() => {
    pickRef.current = onPick;
  }, [onPick]);

  useEffect(() => {
    pointRef.current = { latitude, longitude, radiusMeters };
  }, [latitude, longitude, radiusMeters]);

  useEffect(() => {
    let cancelled = false;
    const draw = () => {
      const leaflet = (window as unknown as { L?: LeafletLib }).L;
      if (!leaflet || !holder.current || mapRef.current || cancelled) return;
      const here = pointRef.current;
      const map = leaflet.map(holder.current).setView([here.latitude, here.longitude], 16);
      leaflet.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap',
      }).addTo(map);
      const pin = leaflet.divIcon({
        className: '',
        html: '<div style="width:24px;height:24px;border-radius:999px;background:#0A4D33;border:3px solid #fff;box-shadow:0 3px 10px rgba(10,77,51,.45)"></div>',
        iconSize: [24, 24],
        iconAnchor: [12, 12],
      });
      markerRef.current = leaflet.marker([here.latitude, here.longitude], { icon: pin }).addTo(map);
      circleRef.current = leaflet.circle([here.latitude, here.longitude], {
        radius: here.radiusMeters,
        color: '#0A4D33',
        weight: 2,
        fillColor: '#22c55e',
        fillOpacity: 0.22,
      }).addTo(map);
      map.on('click', (event: { latlng: { lat: number; lng: number } }) => {
        pickRef.current(event.latlng.lat, event.latlng.lng);
      });
      mapRef.current = map;
    };
    if ((window as unknown as { L?: unknown }).L) {
      draw();
    } else {
      if (!document.getElementById('leaflet-css')) {
        const link = document.createElement('link');
        link.id = 'leaflet-css';
        link.rel = 'stylesheet';
        link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
        document.head.appendChild(link);
      }
      const existing = document.getElementById('leaflet-js');
      if (existing) existing.addEventListener('load', draw);
      else {
        const script = document.createElement('script');
        script.id = 'leaflet-js';
        script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
        script.onload = draw;
        document.body.appendChild(script);
      }
    }
    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!mapRef.current) return;
    const point: [number, number] = [latitude, longitude];
    markerRef.current?.setLatLng(point);
    circleRef.current?.setLatLng(point);
    circleRef.current?.setRadius(radiusMeters);
    mapRef.current.panTo(point);
  }, [latitude, longitude, radiusMeters]);

  return (
    <div className="relative rounded-2xl border border-[#DCE8E0] overflow-hidden shadow-2xs bg-slate-100">
      <div ref={holder} className="h-72 sm:h-80 w-full z-0" />
      <div className="pointer-events-none absolute bottom-3 left-3 z-[400] inline-flex items-center gap-2 rounded-xl bg-white/95 backdrop-blur-xs border border-slate-200/90 px-2.5 py-1 shadow-sm text-[11px] font-semibold text-slate-700 tabular-nums">
        <MapPin className="w-3.5 h-3.5 text-[#166534] shrink-0" />
        <span>
          {Number.isFinite(latitude) ? latitude.toFixed(5) : '—'}, {Number.isFinite(longitude) ? longitude.toFixed(5) : '—'}
        </span>
        <span className="h-3 w-px bg-slate-200" />
        <span className="text-[#166534] font-bold">{radiusMeters} m</span>
      </div>
    </div>
  );
}

function normalizeFence(data: Partial<OfficeGeofenceApiData>, lat: number, lng: number): Fence {
  return {
    officeName: data.officeName || 'Office',
    latitude: lat,
    longitude: lng,
    radiusMeters: Number(data.radiusMeters) || 100,
    enabled: data.enabled !== false,
    ipCheckEnabled: Boolean(data.ipCheckEnabled),
    dynamicIpFallbackEnabled: Boolean(data.dynamicIpFallbackEnabled),
    verificationMode: (data.verificationMode || 'STANDARD') as AttendanceVerificationMode,
    faceVerificationRequired: Boolean(data.faceVerificationRequired),
    deviceVerificationRequired: Boolean(data.deviceVerificationRequired),
    allowedIpAddresses: Array.isArray(data.allowedIpAddresses)
      ? data.allowedIpAddresses.map((s) => String(s || '').trim()).filter(Boolean)
      : [],
  };
}

export function OfficeGeofenceCard() {
  const { planStatus } = useAuth();
  const hasGeofenceFeature =
    !planStatus.checked || (planStatus.premium && (!planStatus.features.length || planStatus.features.includes('geofence')));
  const [fence, setFence] = useState<Fence | null>(null);
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);
  const [addingCurrentIp, setAddingCurrentIp] = useState(false);
  const [refreshingIp, setRefreshingIp] = useState(false);
  const [ipDraft, setIpDraft] = useState('');
  const [currentDetectedIp, setCurrentDetectedIp] = useState<string>('');
  const [currentIpVersion, setCurrentIpVersion] = useState<string>('');
  const [notice, setNotice] = useState<StatusNotice | null>(null);

  // Registered devices & Audit / History state
  const [devices, setDevices] = useState<RegisteredDeviceRow[]>([]);
  const [devicesLoading, setDevicesLoading] = useState(false);
  const [registeringDevice, setRegisteringDevice] = useState(false);
  const [deviceUsers, setDeviceUsers] = useState<Array<{ id: string; firstName: string; lastName: string; role?: string }>>([]);
  const [deviceTargetUserId, setDeviceTargetUserId] = useState<string>('');
  const [deviceCustomName, setDeviceCustomName] = useState<string>('');

  const [historyTab, setHistoryTab] = useState<'ip' | 'audits'>('ip');
  const [ipHistory, setIpHistory] = useState<IpHistoryRow[]>([]);
  const [audits, setAudits] = useState<VerificationAuditRow[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);

  const loadAuxiliaryData = useCallback(async () => {
    setDevicesLoading(true);
    setLogsLoading(true);
    try {
      const [devRows, histRows, auditRows, empRows] = await Promise.all([
        api.listRegisteredDevices().catch(() => []),
        api.listIpHistory(40).catch(() => []),
        api.listVerificationAudits({ limit: 40 }).catch(() => []),
        api.getEmployees().catch(() => []),
      ]);
      setDevices(Array.isArray(devRows) ? devRows : []);
      setIpHistory(Array.isArray(histRows) ? histRows : []);
      setAudits(Array.isArray(auditRows) ? auditRows : []);
      setDeviceUsers(Array.isArray(empRows) ? empRows : []);
    } finally {
      setDevicesLoading(false);
      setLogsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (planStatus.checked && !hasGeofenceFeature) return;
    let cancelled = false;

    const placeHere = (data: OfficeGeofenceApiData) => {
      if (data.currentIp) {
        setCurrentDetectedIp(data.currentIp);
        setCurrentIpVersion(data.currentIpVersion || '');
      }
      const rawLat = data?.latitude;
      const rawLng = data?.longitude;
      const hasCoords = rawLat !== null && rawLat !== undefined && rawLng !== null && rawLng !== undefined;
      const latitude = hasCoords ? Number(rawLat) : NaN;
      const longitude = hasCoords ? Number(rawLng) : NaN;
      const suratPlaceholder =
        Number.isFinite(latitude) &&
        Number.isFinite(longitude) &&
        Math.abs(latitude - 21.1702) < 0.01 &&
        Math.abs(longitude - 72.8311) < 0.01;
      const missing = !Number.isFinite(latitude) || !Number.isFinite(longitude) || (latitude === 0 && longitude === 0);
      if (!suratPlaceholder && !missing) {
        setFence(normalizeFence(data, latitude, longitude));
        saveOfficeGeofenceConfig({
          officeName: data.officeName || '',
          latitude,
          longitude,
          radiusMeters: Number(data.radiusMeters) || 100,
          enabled: data.enabled !== false,
        });
        return;
      }
      setNotice({ tone: 'info', text: 'Finding your current location...' });
      getCurrentGPSLocation()
        .then(async (coords) => {
          if (cancelled) return;
          const entered = Number(data.radiusMeters);
          const radiusMeters = Number.isFinite(entered) && entered >= 10 && entered <= 5000 ? entered : 100;
          const saved = await api.saveGeofence({
            latitude: coords.latitude,
            longitude: coords.longitude,
            radiusMeters,
            enabled: data.enabled !== false,
          });
          if (cancelled) return;
          setFence(normalizeFence(saved, Number(saved.latitude), Number(saved.longitude)));
          saveOfficeGeofenceConfig({
            officeName: saved.officeName,
            latitude: Number(saved.latitude),
            longitude: Number(saved.longitude),
            radiusMeters: Number(saved.radiusMeters) || radiusMeters,
            enabled: saved.enabled !== false,
          });
          setNotice({ tone: 'success', text: 'Office area set to your current location.' });
        })
        .catch((error: Error) => {
          if (cancelled) return;
          const fallbackLat = Number.isFinite(latitude) ? latitude : 23.0225;
          const fallbackLng = Number.isFinite(longitude) ? longitude : 72.5714;
          setFence(normalizeFence(data, fallbackLat, fallbackLng));
          setNotice({
            tone: 'info',
            text: error.message || 'Allow location access so the map can center on your office.',
          });
        });
    };

    api
      .getGeofence()
      .then((data) => {
        if (!cancelled) {
          placeHere(data);
          void loadAuxiliaryData();
        }
      })
      .catch((error: Error) => {
        if (!cancelled) setNotice({ tone: 'error', text: error.message || 'Office verification settings could not be loaded.' });
      });

    return () => {
      cancelled = true;
    };
  }, [planStatus.checked, hasGeofenceFeature, loadAuxiliaryData]);

  const refreshPublicIp = async () => {
    setRefreshingIp(true);
    try {
      const res = await api.getMyIp();
      if (res?.ip) {
        setCurrentDetectedIp(res.ip);
        setCurrentIpVersion(res.ipVersion || '');
        setNotice({ tone: 'info', text: `Detected current public IP: ${res.ip}${res.ipVersion ? ` (${res.ipVersion})` : ''}` });
      }
    } catch {
      setNotice({ tone: 'error', text: 'Could not detect current public IP.' });
    } finally {
      setRefreshingIp(false);
    }
  };

  const handleAddCurrentIp = async () => {
    if (!fence || addingCurrentIp) return;
    setAddingCurrentIp(true);
    setNotice(null);
    try {
      const res = await api.addCurrentOfficeIp();
      if (res?.ip) {
        setCurrentDetectedIp(res.ip);
        setCurrentIpVersion(res.ipVersion || '');
      }
      if (res?.geofence) {
        setFence(normalizeFence(res.geofence, Number(fence.latitude), Number(fence.longitude)));
      }
      setNotice({
        tone: res.added ? 'success' : 'info',
        text: res.added
          ? `Added current public IP (${res.ip}) to Allowed Office IPs and recorded in IP Change History.`
          : `Current public IP (${res.ip}) is already in the allowed list.`,
      });
      void loadAuxiliaryData();
    } catch (error) {
      setNotice({
        tone: 'error',
        text: error instanceof Error ? error.message : 'Could not add current IP.',
      });
    } finally {
      setAddingCurrentIp(false);
    }
  };

  const handleAddIpDraft = () => {
    if (!fence) return;
    const entries = ipDraft
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!entries.length) return;
    const next = Array.from(new Set([...fence.allowedIpAddresses, ...entries]));
    setFence({ ...fence, allowedIpAddresses: next });
    setIpDraft('');
  };

  const removeAllowedIp = (ipToRemove: string) => {
    if (!fence) return;
    setFence({
      ...fence,
      allowedIpAddresses: fence.allowedIpAddresses.filter((ip) => ip !== ipToRemove),
    });
  };

  const useCurrentLocation = () => {
    if (!fence || locating) return;
    setLocating(true);
    setNotice({ tone: 'info', text: 'Finding your current GPS location...' });
    getCurrentGPSLocation()
      .then(async (coords) => {
        setFence({ ...fence, latitude: coords.latitude, longitude: coords.longitude });
        const saved = await api.saveGeofence({
          latitude: coords.latitude,
          longitude: coords.longitude,
          radiusMeters: Number(fence.radiusMeters) || 100,
          enabled: fence.enabled,
          ipCheckEnabled: fence.ipCheckEnabled,
          dynamicIpFallbackEnabled: fence.dynamicIpFallbackEnabled,
          verificationMode: fence.verificationMode,
          faceVerificationRequired: fence.faceVerificationRequired,
          deviceVerificationRequired: fence.deviceVerificationRequired,
          allowedIpAddresses: fence.allowedIpAddresses,
        });
        setFence(normalizeFence(saved, Number(saved.latitude), Number(saved.longitude)));
        saveOfficeGeofenceConfig({
          officeName: saved.officeName,
          latitude: Number(saved.latitude),
          longitude: Number(saved.longitude),
          radiusMeters: Number(saved.radiusMeters) || 100,
          enabled: saved.enabled !== false,
        });
        setNotice({ tone: 'success', text: 'Office pin updated to your current location.' });
      })
      .catch((error: Error) => {
        setNotice({ tone: 'error', text: error.message || 'Current location was not available.' });
      })
      .finally(() => {
        setLocating(false);
      });
  };

  const save = async () => {
    if (!fence) return;
    const lat = Number(fence.latitude);
    const lng = Number(fence.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      setNotice({ tone: 'error', text: 'Please enter valid latitude and longitude coordinates.' });
      return;
    }
    const radiusMeters = Math.round(Number(fence.radiusMeters));
    if (!Number.isFinite(radiusMeters) || radiusMeters < 10 || radiusMeters > 5000) {
      setNotice({ tone: 'error', text: 'Radius must be between 10 and 5000 meters.' });
      return;
    }
    setSaving(true);
    setNotice(null);
    try {
      const saved = await api.saveGeofence({
        latitude: lat,
        longitude: lng,
        radiusMeters,
        enabled: fence.enabled,
        ipCheckEnabled: fence.ipCheckEnabled,
        autoSyncIp: false,
        dynamicIpFallbackEnabled: fence.dynamicIpFallbackEnabled,
        verificationMode: fence.verificationMode,
        faceVerificationRequired: fence.faceVerificationRequired,
        deviceVerificationRequired: fence.deviceVerificationRequired,
        allowedIpAddresses: fence.allowedIpAddresses,
      });
      setFence(normalizeFence(saved, Number(saved.latitude), Number(saved.longitude)));
      if (saved.currentIp) {
        setCurrentDetectedIp(saved.currentIp);
        setCurrentIpVersion(saved.currentIpVersion || '');
      }
      saveOfficeGeofenceConfig({
        officeName: saved.officeName,
        latitude: Number(saved.latitude),
        longitude: Number(saved.longitude),
        radiusMeters: Number(saved.radiusMeters) || 100,
        enabled: saved.enabled !== false,
      });
      setNotice({ tone: 'success', text: 'Attendance verification & geofence settings saved successfully.' });
      void loadAuxiliaryData();
    } catch (error) {
      setNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Settings could not be saved.' });
    } finally {
      setSaving(false);
    }
  };

  const handleModeSelect = (mode: AttendanceVerificationMode) => {
    if (!fence) return;
    if (mode === 'IP_ONLY') {
      setFence({ ...fence, verificationMode: mode, ipCheckEnabled: true });
    } else if (mode === 'GPS_ONLY') {
      setFence({ ...fence, verificationMode: mode, enabled: true });
    } else if (mode === 'FACE_ONLY') {
      setFence({ ...fence, verificationMode: mode, faceVerificationRequired: true });
    } else if (mode === 'DEVICE_ONLY') {
      setFence({ ...fence, verificationMode: mode, deviceVerificationRequired: true });
    } else {
      setFence({ ...fence, verificationMode: mode });
    }
  };

  const handleRegisterCurrentDevice = async () => {
    if (registeringDevice) return;
    setRegisteringDevice(true);
    setNotice(null);
    try {
      const dev = getAttendanceDevicePayload();
      await api.registerAttendanceDevice({
        userId: deviceTargetUserId || null,
        deviceFingerprint: dev.deviceFingerprint,
        deviceName: deviceCustomName.trim() || dev.deviceName,
        platform: dev.devicePlatform,
        deviceType: dev.deviceType,
        os: dev.deviceOs,
        browser: dev.deviceBrowser,
      });
      setDeviceCustomName('');
      setNotice({ tone: 'success', text: 'Current device registered for attendance verification.' });
      void loadAuxiliaryData();
    } catch (error) {
      setNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Could not register device.' });
    } finally {
      setRegisteringDevice(false);
    }
  };

  const handleToggleDevice = async (row: RegisteredDeviceRow) => {
    try {
      await api.updateRegisteredDevice(row.id, { isActive: !row.isActive });
      void loadAuxiliaryData();
    } catch (error) {
      setNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Could not update device.' });
    }
  };

  const handleDeleteDevice = async (row: RegisteredDeviceRow) => {
    try {
      await api.deleteRegisteredDevice(row.id);
      setNotice({ tone: 'info', text: `Removed device "${row.deviceName}".` });
      void loadAuxiliaryData();
    } catch (error) {
      setNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Could not delete device.' });
    }
  };

  if (planStatus.checked && !hasGeofenceFeature) {
    return (
      <div className="rounded-3xl border border-slate-200/90 bg-white p-8 shadow-xs text-center space-y-3">
        <div className="w-12 h-12 rounded-2xl bg-[#E8F5ED] text-[#166534] flex items-center justify-center mx-auto">
          <Lock className="w-5 h-5" />
        </div>
        <h3 className="text-base font-black text-slate-900">Office Geofencing is Locked</h3>
        <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
          Office GPS Geofence &amp; Dynamic IP Verification requires an active plan that includes the Geofence feature.
        </p>
      </div>
    );
  }

  if (!fence) {
    return (
      <div className="rounded-3xl border border-slate-200/90 bg-white p-6 sm:p-7 shadow-xs space-y-5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-slate-100 animate-pulse" />
          <div className="space-y-2">
            <div className="h-4 w-44 rounded bg-slate-100 animate-pulse" />
            <div className="h-3 w-64 rounded bg-slate-100 animate-pulse" />
          </div>
        </div>
        <div className="h-72 sm:h-80 w-full rounded-2xl bg-slate-100 animate-pulse" />
        {notice?.tone === 'error' ? (
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 px-2.5 py-1 rounded-xl">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{notice.text}</span>
          </div>
        ) : (
          <p className="text-xs text-slate-500">{notice?.text || 'Loading attendance verification settings...'}</p>
        )}
      </div>
    );
  }

  const activeIpCount = fence.allowedIpAddresses.length;
  const safeRadius = Number(fence.radiusMeters) || 100;

  return (
    <div className="bg-white rounded-3xl p-5 sm:p-7 border border-slate-200/90 shadow-xs space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5 border-b border-slate-100">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-2xl bg-[#E8F5ED] border border-[#CBE7D5] text-[#0A4D33] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-base font-black text-slate-900 leading-tight">
              Attendance Verification, Dynamic IP &amp; Geofencing
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Configure IPv4/IPv6 rules, Dynamic IP GPS+Face fallback, registered devices, and verification audit history.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-bold ${
              fence.enabled
                ? 'bg-[#E8F5ED] text-[#166534] border-[#BCE2C9]'
                : 'bg-slate-50 text-slate-500 border-slate-200'
            }`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${fence.enabled ? 'bg-[#166534]' : 'bg-slate-400'}`} />
            {fence.enabled ? `GPS · ${safeRadius}m` : 'GPS Off'}
          </span>
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-bold ${
              fence.ipCheckEnabled
                ? 'bg-[#E8F5ED] text-[#166534] border-[#BCE2C9]'
                : 'bg-slate-50 text-slate-500 border-slate-200'
            }`}
          >
            <Wifi className="w-3 h-3" />
            {fence.ipCheckEnabled ? `IP · ${activeIpCount} Rule${activeIpCount === 1 ? '' : 's'}` : 'IP Off'}
          </span>
          {fence.dynamicIpFallbackEnabled && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border bg-emerald-50 text-emerald-800 border-emerald-200 text-[11px] font-bold">
              Dynamic Fallback ON
            </span>
          )}
        </div>
      </div>

      {/* Verification Mode Selector */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-black uppercase tracking-wider text-slate-700">Attendance Verification Mode</p>
          <span className="text-[11px] text-slate-500">Applied across Clock In, Clock Out, Breaks, Web &amp; Kiosk</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {VERIFICATION_MODES.map((m) => {
            const active = fence.verificationMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => handleModeSelect(m.id)}
                className={`text-left p-3 rounded-2xl border transition cursor-pointer ${
                  active
                    ? 'bg-[#E8F5ED] border-[#166534] shadow-2xs'
                    : 'bg-[#FAFCFB] border-slate-200 hover:border-[#166534]/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-xs font-bold ${active ? 'text-[#0A4D33]' : 'text-slate-800'}`}>{m.label}</span>
                  <span
                    className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center ${
                      active ? 'border-[#166534] bg-[#166534]' : 'border-slate-300 bg-white'
                    }`}
                  >
                    {active && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 mt-1 leading-snug">{m.desc}</p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Interactive Map Section */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <p className="text-xs text-slate-600">
            Click anywhere on the map to drop the office pin. The green circle marks the allowed GPS geofence zone.
          </p>
          <button
            type="button"
            disabled={locating}
            onClick={useCurrentLocation}
            className="inline-flex items-center gap-1.5 px-3.5 h-8 rounded-xl border border-[#CBE7D5] bg-[#F4FAF6] hover:bg-[#E8F5ED] text-xs font-bold text-[#0A4D33] transition disabled:opacity-50 cursor-pointer shrink-0"
          >
            {locating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Crosshair className="w-3.5 h-3.5" />}
            <span>{locating ? 'Locating...' : 'Use My Location'}</span>
          </button>
        </div>

        <OfficeAreaMap
          latitude={Number(fence.latitude)}
          longitude={Number(fence.longitude)}
          radiusMeters={safeRadius}
          onPick={(latitude, longitude) => setFence({ ...fence, latitude, longitude })}
        />
      </div>

      {/* Settings Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {/* Card A: GPS Coordinates, Radius, Face & Device Verification */}
        <div className="rounded-2xl border border-slate-200/90 bg-[#FAFCFB] p-4 sm:p-5 space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-200/70">
            <MapPin className="w-4 h-4 text-[#166534]" />
            <h4 className="text-xs font-black uppercase tracking-wider text-slate-800">
              GPS Geofence, Face &amp; Device Rules
            </h4>
          </div>

          <ToggleSwitch
            checked={fence.enabled}
            onChange={(enabled) => setFence({ ...fence, enabled })}
            label="Enable GPS Geofencing"
            description="Requires employees to be inside the green office radius."
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <label className="block space-y-1">
              <span className="text-[11px] font-bold text-slate-600">Office Latitude</span>
              <input
                type="number"
                step="0.000001"
                value={fence.latitude ?? ''}
                onChange={(event) => {
                  const val = event.target.value;
                  setFence({ ...fence, latitude: val === '' ? '' : Number(val) });
                }}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 tabular-nums focus:outline-none focus:border-[#166534] focus:ring-2 focus:ring-[#166534]/15 transition"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-bold text-slate-600">Office Longitude</span>
              <input
                type="number"
                step="0.000001"
                value={fence.longitude ?? ''}
                onChange={(event) => {
                  const val = event.target.value;
                  setFence({ ...fence, longitude: val === '' ? '' : Number(val) });
                }}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 tabular-nums focus:outline-none focus:border-[#166534] focus:ring-2 focus:ring-[#166534]/15 transition"
              />
            </label>
          </div>

          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-slate-600">Geofence Radius (meters)</span>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={10}
                  max={5000}
                  step={1}
                  value={fence.radiusMeters}
                  onChange={(event) => {
                    const next = event.target.value === '' ? 0 : Number(event.target.value);
                    setFence({ ...fence, radiusMeters: next });
                  }}
                  className="w-24 h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-800 text-right tabular-nums focus:outline-none focus:border-[#166534] focus:ring-2 focus:ring-[#166534]/15"
                />
                <span className="text-[11px] font-semibold text-slate-500">m</span>
              </div>
            </div>

            <input
              type="range"
              min={10}
              max={1500}
              step={10}
              value={Math.min(1500, Math.max(10, safeRadius))}
              onChange={(event) => setFence({ ...fence, radiusMeters: Number(event.target.value) })}
              className="w-full accent-[#166534] cursor-pointer"
            />

            <div className="flex flex-wrap gap-1.5">
              {RADIUS_PRESETS.map((preset) => {
                const active = Math.round(safeRadius) === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setFence({ ...fence, radiusMeters: preset })}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition cursor-pointer ${
                      active
                        ? 'bg-[#166534] text-white border-[#166534] shadow-2xs'
                        : 'bg-white text-slate-600 border-slate-200 hover:border-[#166534]/40 hover:text-[#0A4D33]'
                    }`}
                  >
                    {preset >= 1000 ? `${preset / 1000} km` : `${preset} m`}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200/70 space-y-3.5">
            <ToggleSwitch
              checked={fence.faceVerificationRequired}
              onChange={(faceVerificationRequired) => setFence({ ...fence, faceVerificationRequired })}
              label="Require Live Face Verification"
              description="Enforces live face verification on attendance punches and Dynamic IP Fallback."
            />
            <ToggleSwitch
              checked={fence.deviceVerificationRequired}
              onChange={(deviceVerificationRequired) => setFence({ ...fence, deviceVerificationRequired })}
              label="Require Registered Device"
              description="Allows attendance only from devices registered and approved below."
            />
          </div>
        </div>

        {/* Card B: Dynamic IP Restriction & CIDR Manager */}
        <div className="rounded-2xl border border-slate-200/90 bg-[#FAFCFB] p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200/70 flex-wrap">
            <div className="flex items-center gap-2">
              <Wifi className="w-4 h-4 text-[#166534]" />
              <h4 className="text-xs font-black uppercase tracking-wider text-slate-800">
                Dynamic IP &amp; CIDR Restriction
              </h4>
            </div>
            <div className="flex items-center gap-1.5">
              {currentDetectedIp && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#E8F5ED] border border-[#CBE7D5] text-[10.5px] font-mono font-bold text-[#0A4D33]">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  {currentDetectedIp}
                  {currentIpVersion && currentIpVersion !== 'unknown' ? ` (${currentIpVersion})` : ''}
                </span>
              )}
              <button
                type="button"
                onClick={() => void refreshPublicIp()}
                disabled={refreshingIp}
                title="Refresh detected public IP"
                className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-[#E8F5ED] text-[#0A4D33] cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshingIp ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          <div className="space-y-3.5">
            <ToggleSwitch
              checked={fence.ipCheckEnabled}
              onChange={(ipCheckEnabled) => setFence({ ...fence, ipCheckEnabled })}
              label="Enable Office IP Restriction"
              description="Only allow attendance from listed office IPv4, IPv6, or CIDR ranges. Unknown IPs are never auto-whitelisted."
            />

            <div className="pt-3 border-t border-slate-200/60">
              <ToggleSwitch
                checked={fence.dynamicIpFallbackEnabled}
                onChange={(dynamicIpFallbackEnabled) => setFence({ ...fence, dynamicIpFallbackEnabled })}
                label="Enable Dynamic IP Fallback"
                description="If the office ISP IP changes, allow attendance only when verified via Office GPS Radius (and Face Verification if enabled)."
              />
            </div>
          </div>

          {/* Current IP quick action */}
          <div className="rounded-xl border border-[#CBE7D5] bg-white p-3 flex flex-wrap items-center justify-between gap-2.5">
            <div className="min-w-0">
              <p className="text-[11px] font-bold text-slate-600">Current Public IP Address</p>
              <p className="text-xs font-mono font-bold text-[#0A4D33] truncate">
                {currentDetectedIp || 'Not detected'}
              </p>
            </div>
            <button
              type="button"
              disabled={addingCurrentIp}
              onClick={() => void handleAddCurrentIp()}
              className="inline-flex items-center gap-1.5 px-3 h-8 rounded-xl bg-[#166534] hover:bg-[#0A4D33] text-white text-[11px] font-bold transition disabled:opacity-50 cursor-pointer shrink-0"
            >
              {addingCurrentIp ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
              <span>Add Current IP</span>
            </button>
          </div>

          {/* Add IP / CIDR input */}
          <div className="space-y-2">
            <label className="text-[11px] font-bold text-slate-600 block">
              Add Allowed IPv4, IPv6, or CIDR Range
            </label>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={ipDraft}
                onChange={(e) => setIpDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddIpDraft();
                  }
                }}
                placeholder="e.g., 103.21.45.0/24 or 2401:4900:1c20::/48"
                className="flex-1 min-w-0 h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-mono font-semibold text-slate-800 placeholder:text-slate-400 placeholder:font-sans focus:outline-none focus:border-[#166534] focus:ring-2 focus:ring-[#166534]/15 transition"
              />
              <button
                type="button"
                onClick={handleAddIpDraft}
                className="inline-flex items-center gap-1 px-3 h-10 rounded-xl border border-[#CBE7D5] bg-white hover:bg-[#E8F5ED] text-[11px] font-bold text-[#0A4D33] transition cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add</span>
              </button>
            </div>
          </div>

          {/* Allowed IP Chips */}
          <div className="space-y-1.5">
            <span className="text-[11px] font-bold text-slate-600 block">
              Allowed IP Addresses &amp; CIDR Ranges ({activeIpCount})
            </span>
            {activeIpCount === 0 ? (
              <p className="text-[11px] text-slate-500 bg-white border border-dashed border-slate-200 rounded-xl px-3 py-2.5">
                No office IPs or CIDR ranges configured yet. Click <strong>Add Current IP</strong> or enter an IP/CIDR above.
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {fence.allowedIpAddresses.map((ip) => (
                  <span
                    key={ip}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-[#CBE7D5] text-[11px] font-mono font-semibold text-[#0A4D33]"
                  >
                    <span>{ip}</span>
                    <button
                      type="button"
                      onClick={() => removeAllowedIp(ip)}
                      aria-label={`Remove ${ip}`}
                      className="text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-start gap-2 rounded-xl bg-[#F4FAF6] border border-[#DCECE2] px-3 py-2.5 text-[11px] text-slate-600 leading-relaxed">
            <Info className="w-3.5 h-3.5 text-[#166534] shrink-0 mt-0.5" />
            <span>
              Tip for dynamic ISP subnets: use IPv4 CIDR (<code className="px-1 py-0.5 rounded bg-white border border-[#DCECE2] text-[10px]">103.21.45.0/24</code>) or IPv6 prefix (<code className="px-1 py-0.5 rounded bg-white border border-[#DCECE2] text-[10px]">2401:4900::/48</code>), and enable <strong>Dynamic IP Fallback</strong> so employees inside GPS radius can still verify securely.
            </span>
          </div>
        </div>
      </div>

      {/* Footer Save Bar */}
      <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 pt-4 border-t border-slate-100">
        <div className="min-w-0">
          {notice && (
            <div
              className={`inline-flex items-center gap-2 rounded-xl border px-2.5 py-1 text-xs font-semibold ${
                notice.tone === 'success'
                  ? 'bg-[#E8F5ED] border-[#BCE2C9] text-[#166534]'
                  : notice.tone === 'error'
                    ? 'bg-rose-50 border-rose-200 text-rose-700'
                    : 'bg-sky-50 border-sky-200 text-sky-800'
              }`}
            >
              {notice.tone === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : notice.tone === 'error' ? (
                <AlertCircle className="w-4 h-4 shrink-0" />
              ) : (
                <Info className="w-4 h-4 shrink-0" />
              )}
              <span>{notice.text}</span>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={save}
          disabled={saving}
          className="inline-flex items-center justify-center gap-2 px-5 h-10 rounded-xl bg-[#166534] hover:bg-[#0A4D33] text-white text-xs font-bold shadow-xs transition disabled:opacity-60 cursor-pointer shrink-0"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          <span>{saving ? 'Saving...' : 'Save Settings'}</span>
        </button>
      </div>

      {/* Registered Devices & Audit History Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 pt-4 border-t border-slate-100">
        {/* Registered Devices */}
        <div className="rounded-2xl border border-slate-200/90 bg-[#FAFCFB] p-4 sm:p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200/70">
            <div className="flex items-center gap-2">
              <Laptop className="w-4 h-4 text-[#166534]" />
              <h4 className="text-xs font-black uppercase tracking-wider text-slate-800">
                Registered Devices ({devices.length})
              </h4>
            </div>
            <button
              type="button"
              disabled={registeringDevice}
              onClick={() => void handleRegisterCurrentDevice()}
              className="inline-flex items-center gap-1.5 px-3 h-8 rounded-xl bg-[#166534] hover:bg-[#0A4D33] text-white text-[11px] font-bold transition disabled:opacity-50 cursor-pointer"
            >
              {registeringDevice ? <Loader2 className="w-3 h-3 animate-spin" /> : <Plus className="w-3 h-3" />}
              <span>Register This Device</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <select
              value={deviceTargetUserId}
              onChange={(e) => setDeviceTargetUserId(e.target.value)}
              className="h-9 px-2.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-700 focus:outline-none focus:border-[#166534]"
            >
              <option value="">Company-wide / Shared Device</option>
              {deviceUsers.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {`${emp.firstName || ''} ${emp.lastName || ''}`.trim()} ({emp.role || 'Staff'})
                </option>
              ))}
            </select>
            <input
              type="text"
              value={deviceCustomName}
              onChange={(e) => setDeviceCustomName(e.target.value)}
              placeholder="Optional device label (e.g. Reception PC)"
              className="h-8 px-2.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#166534]"
            />
          </div>

          <div className="max-h-64 overflow-y-auto space-y-2 pr-1">
            {devicesLoading ? (
              <p className="text-xs text-slate-500 py-4 text-center">Loading registered devices...</p>
            ) : devices.length === 0 ? (
              <p className="text-xs text-slate-500 bg-white border border-dashed border-slate-200 rounded-xl p-3 text-center">
                No registered devices yet. Click <strong>Register This Device</strong> to approve your current browser/kiosk terminal.
              </p>
            ) : (
              devices.map((dev) => (
                <div
                  key={dev.id}
                  className="p-3 rounded-xl bg-white border border-slate-200/90 flex items-center justify-between gap-2.5"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-[#E8F5ED] text-[#166534] flex items-center justify-center shrink-0">
                      {dev.deviceType === 'Mobile' || dev.platform === 'android' || dev.platform === 'ios' ? (
                        <Smartphone className="w-4 h-4" />
                      ) : (
                        <Laptop className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 truncate">{dev.deviceName}</p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {dev.userName ? dev.userName : 'Company Shared'} · {dev.platform.toUpperCase()}
                        {dev.lastIp ? ` · ${dev.lastIp}` : ''}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleToggleDevice(dev)}
                      className={`px-2 py-1 rounded-lg text-[10.5px] font-bold border cursor-pointer ${
                        dev.isActive
                          ? 'bg-[#E8F5ED] text-[#166534] border-[#CBE7D5]'
                          : 'bg-slate-100 text-slate-500 border-slate-200'
                      }`}
                    >
                      {dev.isActive ? 'Active' : 'Disabled'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteDevice(dev)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                      title="Remove device"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* IP Change History & Verification Audit Logs */}
        <div className="rounded-2xl border border-slate-200/90 bg-[#FAFCFB] p-4 sm:p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200/70 flex-wrap">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-[#166534]" />
              <h4 className="text-xs font-black uppercase tracking-wider text-slate-800">
                IP History &amp; Verification Audits
              </h4>
            </div>
            <div className="flex items-center gap-1 bg-white p-0.5 rounded-xl border border-slate-200">
              <button
                type="button"
                onClick={() => setHistoryTab('ip')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                  historyTab === 'ip' ? 'bg-[#166534] text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                IP Changes ({ipHistory.length})
              </button>
              <button
                type="button"
                onClick={() => setHistoryTab('audits')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                  historyTab === 'audits' ? 'bg-[#166534] text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Verification Audits ({audits.length})
              </button>
            </div>
          </div>

          <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
            {logsLoading ? (
              <p className="text-xs text-slate-500 py-4 text-center">Loading audit records...</p>
            ) : historyTab === 'ip' ? (
              ipHistory.length === 0 ? (
                <p className="text-xs text-slate-500 bg-white border border-dashed border-slate-200 rounded-xl p-3 text-center">
                  No IP configuration changes recorded yet.
                </p>
              ) : (
                ipHistory.map((item) => (
                  <div key={item.id} className="p-3 rounded-xl bg-white border border-slate-200/90 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#E8F5ED] text-[#0A4D33] text-[10px] font-bold">
                        {item.eventType}
                      </span>
                      <span className="text-[10.5px] text-slate-400">
                        {new Date(item.createdAt).toLocaleString()}
                      </span>
                    </div>
                    {item.note && <p className="text-xs text-slate-700 leading-snug">{item.note}</p>}
                    <p className="text-[10.5px] text-slate-500">
                      By {item.actorName || 'Administrator'}
                      {item.detectedIp ? ` · Client IP: ${item.detectedIp}` : ''}
                    </p>
                  </div>
                ))
              )
            ) : audits.length === 0 ? (
              <p className="text-xs text-slate-500 bg-white border border-dashed border-slate-200 rounded-xl p-3 text-center">
                No attendance verification audits recorded yet.
              </p>
            ) : (
              audits.map((row) => (
                <div key={row.id} className="p-3 rounded-xl bg-white border border-slate-200/90 space-y-1">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold ${
                          row.outcome === 'ALLOWED'
                            ? 'bg-[#E8F5ED] text-[#166534]'
                            : row.outcome === 'FALLBACK_ALLOWED'
                              ? 'bg-amber-50 text-amber-800 border border-amber-200'
                              : 'bg-rose-50 text-rose-700 border border-rose-200'
                        }`}
                      >
                        {row.outcome === 'FALLBACK_ALLOWED' ? 'DYNAMIC IP FALLBACK' : row.outcome}
                      </span>
                      <span className="text-xs font-bold text-slate-800 truncate">{row.userName || 'Staff'}</span>
                      <span className="text-[10.5px] text-slate-400">· {row.punchAction}</span>
                    </div>
                    <span className="text-[10.5px] text-slate-400">
                      {new Date(row.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] text-slate-600">
                    {row.clientIp && <span className="font-mono bg-slate-50 px-1.5 py-0.5 rounded border border-slate-200">{row.clientIp}</span>}
                    {row.gpsDistanceMeters !== null && (
                      <span className={`px-1.5 py-0.5 rounded border ${row.gpsMatched ? 'bg-emerald-50 border-emerald-200 text-emerald-700' : 'bg-rose-50 border-rose-200 text-rose-700'}`}>
                        GPS: {row.gpsDistanceMeters}m
                      </span>
                    )}
                    {row.faceChecked && (
                      <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border ${row.faceMatched ? 'bg-emerald-50 border-emerald-200 text-emerald-700' : 'bg-rose-50 border-rose-200 text-rose-700'}`}>
                        <Camera className="w-2.5 h-2.5" />
                        {row.faceMatched ? 'Face OK' : 'Face Failed'}
                      </span>
                    )}
                  </div>
                  {row.reason && <p className="text-[11px] text-slate-500">{row.reason}</p>}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
