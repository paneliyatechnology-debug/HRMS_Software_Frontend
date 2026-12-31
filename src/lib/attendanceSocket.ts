import type { Socket } from 'socket.io-client';

export type TimerSubscribeRequest =
  | { mode: 'self' }
  | { mode: 'detail'; employeeId: string }
  | { mode: 'list'; employeeIds: string[] };

let activeSocket: Socket | null = null;
let nextSubId = 1;
const activeSubs = new Map<number, TimerSubscribeRequest>();

function syncTimerSubscriptionToSocket(): void {
  if (!activeSocket || !activeSocket.connected) return;
  if (activeSubs.size === 0) {
    activeSocket.emit('attendance_timer_unsubscribe', {});
    return;
  }
  const hasSelf = Array.from(activeSubs.values()).some((s) => s.mode === 'self');
  const explicitIds = new Set<string>();
  let detailOnlyId: string | null = null;

  for (const sub of activeSubs.values()) {
    if (sub.mode === 'detail' && sub.employeeId) {
      explicitIds.add(sub.employeeId);
      detailOnlyId = sub.employeeId;
    } else if (sub.mode === 'list') {
      for (const id of sub.employeeIds) {
        if (id) explicitIds.add(id);
      }
    }
  }

  if (explicitIds.size === 0 && hasSelf) {
    activeSocket.emit('attendance_timer_subscribe', { mode: 'self' });
    return;
  }
  if (explicitIds.size === 1 && !hasSelf && detailOnlyId && activeSubs.size === 1) {
    activeSocket.emit('attendance_timer_subscribe', { mode: 'detail', employeeId: detailOnlyId });
    return;
  }
  activeSocket.emit('attendance_timer_subscribe', {
    mode: 'list',
    employeeIds: Array.from(explicitIds),
  });
}

export function bindActiveAttendanceSocket(socket: Socket | null): void {
  activeSocket = socket;
  if (socket && socket.connected && activeSubs.size > 0) {
    syncTimerSubscriptionToSocket();
  }
}

export function isAttendanceSocketConnected(): boolean {
  return Boolean(activeSocket && activeSocket.connected);
}

export function subscribeAttendanceTimer(
  req: 'self' | 'list' | TimerSubscribeRequest,
): () => void {
  const normalized: TimerSubscribeRequest =
    typeof req === 'string'
      ? req === 'list'
        ? { mode: 'list', employeeIds: [] }
        : { mode: 'self' }
      : req;
  const id = nextSubId++;
  activeSubs.set(id, normalized);
  syncTimerSubscriptionToSocket();
  return () => {
    activeSubs.delete(id);
    syncTimerSubscriptionToSocket();
  };
}

export async function emitAttendanceSocket<T = any>(
  event: string,
  payload: Record<string, any> = {},
  timeoutMs = 5000,
): Promise<T> {
  const socket = activeSocket;
  if (!socket || !socket.connected) {
    throw new Error('Attendance socket not connected');
  }

  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error(`Socket timeout for ${event}`));
    }, timeoutMs);

    socket.emit(event, payload, (response: any) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);

      if (!response) {
        reject(new Error(`Empty socket response for ${event}`));
        return;
      }

      if (response.ok === false) {
        const err = new Error(response.message || response.error || `Socket error for ${event}`) as Error & {
          status?: number;
          code?: string;
        };
        if (typeof response.statusCode === 'number') {
          err.status = response.statusCode;
        }
        if (typeof response.code === 'string') {
          err.code = response.code;
        }
        reject(err);
        return;
      }

      resolve(response as T);
    });
  });
}
