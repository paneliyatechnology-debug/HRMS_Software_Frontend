import { emitAttendanceSocket, isAttendanceSocketConnected } from './attendanceSocket';

export interface NotificationItem {
  id: string;
  kind: string;
  type?: string;
  title: string;
  message: string;
  module: string;
  isRead?: boolean;
  displayDate?: string;
  displayTime?: string;
  createdAt: string;
}

export interface NotificationListResponse {
  ok: boolean;
  data: NotificationItem[];
  nextCursor: string | null;
  hasMore: boolean;
  unreadCount: number;
}

export function isNotificationSocketConnected(): boolean {
  return isAttendanceSocketConnected();
}

export async function emitNotificationList(params?: {
  cursor?: string | null;
  after?: string | null;
  limit?: number;
  includeRead?: boolean;
}): Promise<NotificationListResponse> {
  return emitAttendanceSocket<NotificationListResponse>('notification_list', {
    ...(params?.cursor ? { cursor: params.cursor } : {}),
    ...(params?.after ? { after: params.after } : {}),
    limit: params?.limit ?? 20,
    includeRead: params?.includeRead ?? true,
  });
}

export async function emitNotificationUnreadCount(): Promise<{ unreadCount: number }> {
  return emitAttendanceSocket<{ unreadCount: number }>('notification_unread_count', {});
}

export async function emitNotificationRead(id: string): Promise<{ id: string; isRead: boolean; unreadCount: number }> {
  return emitAttendanceSocket('notification_read', { id });
}

export async function emitNotificationReadAll(): Promise<{ allRead: boolean; unreadCount: number }> {
  return emitAttendanceSocket('notification_read_all', {});
}

export async function emitNotificationDelete(id: string): Promise<{ id: string; deleted: boolean; unreadCount: number }> {
  return emitAttendanceSocket('notification_delete', { id });
}

export async function emitNotificationClearAll(): Promise<{ clearedAll: boolean; unreadCount: number }> {
  return emitAttendanceSocket('notification_clear_all', {});
}

export async function emitNotificationSettings(settings: {
  soundEnabled?: boolean;
  toastEnabled?: boolean;
}): Promise<{ soundEnabled: boolean; toastEnabled: boolean }> {
  return emitAttendanceSocket('notification_settings', settings);
}
