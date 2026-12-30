export type CanonicalAttendanceState = 'NOT_STARTED' | 'WORKING' | 'ON_BREAK' | 'CLOCKED_OUT';

export interface CanonicalDurationAnchor {
  state: CanonicalAttendanceState;
  workedBase: number;
  breakBase: number;
  perfMs: number;
  serverTimeMs: number;
  stateVersion: number;
}

export interface CanonicalDurationSnapshot {
  attendanceState?: CanonicalAttendanceState | string | null;
  workedSecondsAtServerTime?: number;
  breakSecondsAtServerTime?: number;
  serverTime?: string | null;
  stateVersion?: number;
}

export function createCanonicalAnchor(
  snapshot: CanonicalDurationSnapshot,
  perfNowMs: number = typeof performance !== 'undefined' ? performance.now() : Date.now(),
): CanonicalDurationAnchor | null {
  if (
    typeof snapshot.workedSecondsAtServerTime !== 'number' ||
    typeof snapshot.breakSecondsAtServerTime !== 'number' ||
    !snapshot.attendanceState
  ) {
    return null;
  }
  const rawState = String(snapshot.attendanceState).toUpperCase();
  const state: CanonicalAttendanceState =
    rawState === 'WORKING' || rawState === 'ON_BREAK' || rawState === 'CLOCKED_OUT'
      ? rawState
      : 'NOT_STARTED';
  const serverTimeMs = snapshot.serverTime ? Date.parse(snapshot.serverTime) : 0;

  return {
    state,
    workedBase: Math.max(0, Math.floor(snapshot.workedSecondsAtServerTime)),
    breakBase: Math.max(0, Math.floor(snapshot.breakSecondsAtServerTime)),
    perfMs: perfNowMs,
    serverTimeMs: Number.isFinite(serverTimeMs) ? serverTimeMs : 0,
    stateVersion: Number(snapshot.stateVersion || 0),
  };
}

export function shouldAcceptCanonicalSnapshot(
  prev: { stateVersion: number; serverTimeMs: number } | undefined,
  nextVersion: number,
  nextServerTimeMs: number,
): boolean {
  if (!prev || nextVersion <= 0) return true;
  if (nextVersion > prev.stateVersion) return true;
  if (nextVersion < prev.stateVersion) return false;
  // Equal stateVersion: accept only if serverTime is strictly newer
  return nextServerTimeMs > prev.serverTimeMs;
}

export function computeLiveDurations(
  anchor: CanonicalDurationAnchor,
  perfNowMs: number = typeof performance !== 'undefined' ? performance.now() : Date.now(),
): {
  workedSeconds: number;
  breakSeconds: number;
  isActive: boolean;
} {
  const elapsed = Math.max(0, Math.floor((perfNowMs - anchor.perfMs) / 1000));
  const workedSeconds = anchor.state === 'WORKING' ? anchor.workedBase + elapsed : anchor.workedBase;
  const breakSeconds = anchor.state === 'ON_BREAK' ? anchor.breakBase + elapsed : anchor.breakBase;
  return {
    workedSeconds,
    breakSeconds,
    isActive: anchor.state === 'WORKING' || anchor.state === 'ON_BREAK',
  };
}

export function computeRowDurationsFromSnapshot(
  snapshot: CanonicalDurationSnapshot,
  serverAdjustedNowMs: number,
): { workedSeconds: number; breakSeconds: number } | null {
  if (
    typeof snapshot.workedSecondsAtServerTime !== 'number' ||
    typeof snapshot.breakSecondsAtServerTime !== 'number'
  ) {
    return null;
  }
  const baseWork = Math.max(0, Math.floor(snapshot.workedSecondsAtServerTime));
  const baseBreak = Math.max(0, Math.floor(snapshot.breakSecondsAtServerTime));
  const srvMs = snapshot.serverTime ? Date.parse(snapshot.serverTime) : NaN;
  const extra = Number.isFinite(srvMs) ? Math.max(0, Math.floor((serverAdjustedNowMs - srvMs) / 1000)) : 0;
  const state = String(snapshot.attendanceState || '').toUpperCase();
  return {
    workedSeconds: state === 'WORKING' ? baseWork + extra : baseWork,
    breakSeconds: state === 'ON_BREAK' ? baseBreak + extra : baseBreak,
  };
}

export function formatDurationHMS(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
