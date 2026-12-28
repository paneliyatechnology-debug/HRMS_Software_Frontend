'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Crosshair,
  Info,
  Loader2,
  Lock,
  MapPin,
  RefreshCw,
  Save,
  ShieldCheck,
  Wifi,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../lib/api';
import { getCurrentGPSLocation, saveOfficeGeofenceConfig } from '../../lib/geoService';

type Fence = {
  officeName?: string;
  latitude: number | string | null;
  longitude: number | string | null;
  radiusMeters: number;
  enabled: boolean;
  ipCheckEnabled?: boolean;
  autoSyncIp?: boolean;
  allowedIpAddresses?: string[];
};

type StatusNotice = {
  tone: 'success' | 'error' | 'info';
  text: string;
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
      <div className="pointer-events-none absolute bottom-3 left-3 z-[400] inline-flex items-center gap-2 rounded-xl bg-white/95 backdrop-blur-xs border border-slate-200/90 px-3 py-1.5 shadow-sm text-[11px] font-semibold text-slate-700 tabular-nums">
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

export function OfficeGeofenceCard() {
  const { planStatus } = useAuth();
  const hasGeofenceFeature =
    !planStatus.checked || (planStatus.premium && (!planStatus.features.length || planStatus.features.includes('geofence')));
  const [fence, setFence] = useState<Fence | null>(null);
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);
  const [detectingSlot, setDetectingSlot] = useState<0 | 1 | null>(null);
  const [currentDetectedIp, setCurrentDetectedIp] = useState<string>('');
  const [notice, setNotice] = useState<StatusNotice | null>(null);

  useEffect(() => {
    if (planStatus.checked && !hasGeofenceFeature) return;
    let cancelled = false;

    const autoFillEmptyIp = async () => {
      try {
        const res = await api.getMyIp();
        const detected = String(res?.ip || '').trim();
        if (cancelled || !detected) return;
        setCurrentDetectedIp(detected);
        if (detected === '127.0.0.1' || detected === '::1') return;
        setFence((prev) => {
          if (!prev) return prev;
          const existing = Array.isArray(prev.allowedIpAddresses)
            ? prev.allowedIpAddresses.map((s) => s.trim()).filter(Boolean)
            : [];
          if (existing.length > 0) return prev;
          return { ...prev, allowedIpAddresses: [detected] };
        });
      } catch {
        // Ignore if IP detection fails
      }
    };

    const placeHere = (data: Fence) => {
      const rawLat = data?.latitude;
      const rawLng = data?.longitude;
      const hasCoords =
        rawLat !== null && rawLat !== undefined && rawLat !== '' && rawLng !== null && rawLng !== undefined && rawLng !== '';
      const latitude = hasCoords ? Number(rawLat) : NaN;
      const longitude = hasCoords ? Number(rawLng) : NaN;
      const suratPlaceholder =
        Number.isFinite(latitude) &&
        Number.isFinite(longitude) &&
        Math.abs(latitude - 21.1702) < 0.01 &&
        Math.abs(longitude - 72.8311) < 0.01;
      const missing = !Number.isFinite(latitude) || !Number.isFinite(longitude) || (latitude === 0 && longitude === 0);
      if (!suratPlaceholder && !missing) {
        setFence({
          ...data,
          latitude,
          longitude,
          radiusMeters: Number(data.radiusMeters) || 100,
          enabled: data.enabled !== false,
        });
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
          setFence(saved);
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
          setFence({
            ...data,
            latitude: Number.isFinite(latitude) ? latitude : 23.0225,
            longitude: Number.isFinite(longitude) ? longitude : 72.5714,
            radiusMeters: Number(data.radiusMeters) || 100,
            enabled: data.enabled !== false,
          });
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
          void autoFillEmptyIp();
        }
      })
      .catch((error: Error) => {
        if (!cancelled) setNotice({ tone: 'error', text: error.message || 'Office area could not be loaded.' });
      });
    return () => {
      cancelled = true;
    };
  }, [planStatus.checked, hasGeofenceFeature]);

  const useCurrentLocation = () => {
    if (!fence || locating) return;
    setLocating(true);
    setNotice({ tone: 'info', text: 'Finding your current GPS location...' });
    getCurrentGPSLocation()
      .then(async (coords) => {
        const next = { ...fence, latitude: coords.latitude, longitude: coords.longitude };
        setFence(next);
        const saved = await api.saveGeofence({
          latitude: coords.latitude,
          longitude: coords.longitude,
          radiusMeters: Number(fence.radiusMeters) || 100,
          enabled: fence.enabled,
          ipCheckEnabled: Boolean(fence.ipCheckEnabled),
          autoSyncIp: fence.autoSyncIp !== false,
          allowedIpAddresses: Array.isArray(fence.allowedIpAddresses)
            ? fence.allowedIpAddresses.map((s) => s.trim()).filter(Boolean)
            : [],
        });
        setFence(saved);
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
        enabled: fence.enabled !== false,
        ipCheckEnabled: Boolean(fence.ipCheckEnabled),
        autoSyncIp: fence.autoSyncIp !== false,
        allowedIpAddresses: Array.isArray(fence.allowedIpAddresses)
          ? fence.allowedIpAddresses.map((s) => s.trim()).filter(Boolean)
          : [],
      });
      setFence(saved);
      saveOfficeGeofenceConfig({
        officeName: saved.officeName,
        latitude: Number(saved.latitude),
        longitude: Number(saved.longitude),
        radiusMeters: Number(saved.radiusMeters) || 100,
        enabled: saved.enabled !== false,
      });
      setNotice({ tone: 'success', text: 'Office geofence settings saved successfully.' });
    } catch (error) {
      setNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Office area could not be saved.' });
    } finally {
      setSaving(false);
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
          Office GPS Geofence &amp; Wi-Fi IP Verification requires an active plan that includes the Geofence feature.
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
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 px-3 py-2 rounded-xl">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{notice.text}</span>
          </div>
        ) : (
          <p className="text-xs text-slate-500">{notice?.text || 'Loading office geofence...'}</p>
        )}
      </div>
    );
  }

  const ips = Array.isArray(fence.allowedIpAddresses) ? fence.allowedIpAddresses : [];
  const activeIpCount = ips.map((s) => s.trim()).filter(Boolean).length;
  const wifi1 = ips[0] || '';
  const wifi2 = ips[1] || '';
  const extraIps = ips.slice(2).filter(Boolean);
  const safeRadius = Number(fence.radiusMeters) || 100;

  const updateIpSlot = (slot: 0 | 1, val: string) => {
    const next = [slot === 0 ? val : wifi1, slot === 1 ? val : wifi2, ...extraIps];
    while (next.length > 0 && !next[next.length - 1]) next.pop();
    setFence({ ...fence, allowedIpAddresses: next });
  };

  const removeExtraIp = (index: number) => {
    const nextExtra = extraIps.filter((_, i) => i !== index);
    const next = [wifi1, wifi2, ...nextExtra];
    while (next.length > 0 && !next[next.length - 1]) next.pop();
    setFence({ ...fence, allowedIpAddresses: next });
  };

  const detectForSlot = async (slot: 0 | 1) => {
    setDetectingSlot(slot);
    setNotice({ tone: 'info', text: `Detecting Wi-Fi ${slot + 1} IP address...` });
    try {
      const res = await api.getMyIp();
      if (!res?.ip) {
        setNotice({ tone: 'error', text: 'Could not detect current IP address.' });
        return;
      }
      const next = [slot === 0 ? res.ip : wifi1, slot === 1 ? res.ip : wifi2, ...extraIps]
        .map((s) => s.trim())
        .filter(Boolean);
      setFence({ ...fence, ipCheckEnabled: true, allowedIpAddresses: Array.from(new Set(next)) });
      setNotice({
        tone: 'success',
        text: `Wi-Fi ${slot + 1} detected (${res.ip}). Click Save Settings to apply.`,
      });
    } catch {
      setNotice({ tone: 'error', text: 'Could not detect current IP address.' });
    } finally {
      setDetectingSlot(null);
    }
  };

  return (
    <div className="bg-white rounded-3xl p-5 sm:p-7 border border-slate-200/90 shadow-xs space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5 border-b border-slate-100">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-2xl bg-[#E8F5ED] border border-[#CBE7D5] text-[#0A4D33] flex items-center justify-center shrink-0">
            <MapPin className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-base font-black text-slate-900 leading-tight">
              Office Geofencing &amp; Wi-Fi Lock
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Set the allowed GPS zone and office Wi-Fi IP addresses for employee clock-in.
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
            {fence.enabled ? `GPS Active · ${safeRadius}m` : 'GPS Off'}
          </span>
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-bold ${
              fence.ipCheckEnabled
                ? 'bg-[#E8F5ED] text-[#166534] border-[#BCE2C9]'
                : 'bg-slate-50 text-slate-500 border-slate-200'
            }`}
          >
            <Wifi className="w-3 h-3" />
            {fence.ipCheckEnabled ? `Wi-Fi Lock · ${activeIpCount} IP${activeIpCount === 1 ? '' : 's'}` : 'Wi-Fi Off'}
          </span>
        </div>
      </div>

      {/* Interactive Map Section */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <p className="text-xs text-slate-600">
            Click anywhere on the map to drop the office pin. The green circle marks the allowed punch zone.
          </p>
          <button
            type="button"
            disabled={locating}
            onClick={useCurrentLocation}
            className="inline-flex items-center gap-1.5 px-3.5 h-9 rounded-xl border border-[#CBE7D5] bg-[#F4FAF6] hover:bg-[#E8F5ED] text-xs font-bold text-[#0A4D33] transition disabled:opacity-50 cursor-pointer shrink-0"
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
        {/* Card A: GPS Coordinates & Radius */}
        <div className="rounded-2xl border border-slate-200/90 bg-[#FAFCFB] p-4 sm:p-5 space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-200/70">
            <ShieldCheck className="w-4 h-4 text-[#166534]" />
            <h4 className="text-xs font-black uppercase tracking-wider text-slate-800">GPS Zone Rules</h4>
          </div>

          <ToggleSwitch
            checked={fence.enabled}
            onChange={(enabled) => setFence({ ...fence, enabled })}
            label="Require GPS Geofence for punch"
            description="Employees can clock in/out only while inside the green office radius."
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <label className="block space-y-1">
              <span className="text-[11px] font-bold text-slate-600">Latitude</span>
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
              <span className="text-[11px] font-bold text-slate-600">Longitude</span>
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
              <span className="text-[11px] font-bold text-slate-600">Allowed Radius (meters)</span>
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
        </div>

        {/* Card B: Office Wi-Fi IP Verification */}
        <div className="rounded-2xl border border-slate-200/90 bg-[#FAFCFB] p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200/70 flex-wrap">
            <div className="flex items-center gap-2">
              <Wifi className="w-4 h-4 text-[#166534]" />
              <h4 className="text-xs font-black uppercase tracking-wider text-slate-800">Office Wi-Fi IP Lock</h4>
            </div>
            {currentDetectedIp && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#E8F5ED] border border-[#CBE7D5] text-[10.5px] font-mono font-bold text-[#0A4D33]">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                Your IP: {currentDetectedIp}
              </span>
            )}
          </div>

          <div className="space-y-3.5">
            <ToggleSwitch
              checked={Boolean(fence.ipCheckEnabled)}
              onChange={(ipCheckEnabled) => {
                if (ipCheckEnabled && activeIpCount === 0) {
                  if (currentDetectedIp && currentDetectedIp !== '127.0.0.1' && currentDetectedIp !== '::1') {
                    setFence({ ...fence, ipCheckEnabled, allowedIpAddresses: [currentDetectedIp] });
                    return;
                  }
                  setFence({ ...fence, ipCheckEnabled });
                  void detectForSlot(0);
                  return;
                }
                setFence({ ...fence, ipCheckEnabled });
              }}
              label="Verify attendance via Office Wi-Fi IP"
              description="Blocks mobile data and remote networks outside your listed office IPs."
            />

            <div className="pt-3 border-t border-slate-200/60">
              <ToggleSwitch
                checked={fence.autoSyncIp !== false}
                onChange={(autoSyncIp) => setFence({ ...fence, autoSyncIp })}
                label="Auto-sync daily dynamic IP"
                description="Updates your IP automatically when Admin or Face Kiosk connects from office."
              />
            </div>
          </div>

          <div className="space-y-3 pt-1">
            {([0, 1] as const).map((slot) => {
              const value = slot === 0 ? wifi1 : wifi2;
              const isDetecting = detectingSlot === slot;
              return (
                <div key={slot} className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-600 block">
                    Office Wi-Fi {slot + 1} IP
                  </label>
                  <div className="flex items-center gap-1.5">
                    <div className="relative flex-1 min-w-0">
                      <Wifi className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                      <input
                        type="text"
                        value={value}
                        onChange={(e) => updateIpSlot(slot, e.target.value)}
                        placeholder={slot === 0 ? 'e.g., 103.21.45.10' : 'e.g., 49.36.12.25'}
                        className="w-full h-10 pl-8 pr-8 rounded-xl border border-slate-200 bg-white text-xs font-mono font-semibold text-slate-800 placeholder:text-slate-400 placeholder:font-sans focus:outline-none focus:border-[#166534] focus:ring-2 focus:ring-[#166534]/15 transition"
                      />
                      {value && (
                        <button
                          type="button"
                          onClick={() => updateIpSlot(slot, '')}
                          aria-label={`Clear Wi-Fi ${slot + 1} IP`}
                          className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={isDetecting}
                      onClick={() => void detectForSlot(slot)}
                      className="inline-flex items-center gap-1.5 px-3 h-10 rounded-xl border border-[#CBE7D5] bg-white hover:bg-[#E8F5ED] text-[11px] font-bold text-[#0A4D33] transition disabled:opacity-50 cursor-pointer shrink-0"
                    >
                      {isDetecting ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3.5 h-3.5" />
                      )}
                      <span>Detect {slot + 1}</span>
                    </button>
                  </div>
                </div>
              );
            })}

            {extraIps.length > 0 && (
              <div className="space-y-1.5">
                <span className="text-[11px] font-bold text-slate-600 block">Additional Allowed IPs</span>
                <div className="flex flex-wrap gap-1.5">
                  {extraIps.map((ip, idx) => (
                    <span
                      key={`${ip}-${idx}`}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-mono font-semibold text-slate-700"
                    >
                      <span>{ip}</span>
                      <button
                        type="button"
                        onClick={() => removeExtraIp(idx)}
                        aria-label={`Remove ${ip}`}
                        className="text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="flex items-start gap-2 rounded-xl bg-[#F4FAF6] border border-[#DCECE2] px-3 py-2.5 text-[11px] text-slate-600 leading-relaxed">
            <Info className="w-3.5 h-3.5 text-[#166534] shrink-0 mt-0.5" />
            <span>
              Connect to each Wi-Fi and click <strong>Detect</strong>, then click <strong>Save Settings</strong>.
              Wildcards (<code className="px-1 py-0.5 rounded bg-white border border-[#DCECE2] text-[10px]">103.21.45.*</code>) and CIDR (
              <code className="px-1 py-0.5 rounded bg-white border border-[#DCECE2] text-[10px]">103.21.45.0/24</code>) are supported.
            </span>
          </div>
        </div>
      </div>

      {/* Footer Save Bar */}
      <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 pt-4 border-t border-slate-100">
        <div className="min-w-0">
          {notice && (
            <div
              className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${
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
    </div>
  );
}
