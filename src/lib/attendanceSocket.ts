import type { Socket } from 'socket.io-client';

let activeSocket: Socket | null = null;
let desiredTimerMode: 'self' | 'list' | null = null;

export function bindActiveAttendanceSocket(socket: Socket | null): void {
  activeSocket = socket;
  if (socket && socket.connected && desiredTimerMode) {
    socket.emit('attendance_timer_subscribe', { mode: desiredTimerMode });
  }
}

export function isAttendanceSocketConnected(): boolean {
  return Boolean(activeSocket && activeSocket.connected);
}

export function subscribeAttendanceTimer(mode: 'self' | 'list'): () => void {
  desiredTimerMode = mode;
  if (activeSocket && activeSocket.connected) {
    activeSocket.emit('attendance_timer_subscribe', { mode });
  }
  return () => {
    if (desiredTimerMode === mode) {
      desiredTimerMode = null;
    }
    if (activeSocket && activeSocket.connected) {
      activeSocket.emit('attendance_timer_unsubscribe', { mode });
    }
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
