import { http } from '../lib/api';
import { getApiBaseUrl } from '../lib/config';
import { getCookie } from '../lib/cookies';

export interface AiReportAttachment {
  id: string;
  fileName: string;
  fileType: 'pdf' | 'xlsx';
  fileSize: number;
  downloadUrl: string;
  expiresAt: string;
}

export interface AiMessage {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
  status: 'streaming' | 'completed' | 'error' | 'cancelled';
  attachments?: AiReportAttachment[];
  createdAt: string;
  toolActivity?: string | null;
}

export interface AiConversation {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}

export interface AiSuggestion {
  label: string;
  prompt: string;
  icon: string;
}

export interface AiHealth {
  enabled: boolean;
  online: boolean;
  provider: string;
  model: string;
  modelAvailable: boolean;
  planAllowed: boolean;
  planMessage?: string | null;
  error?: string;
}

function getBearerToken(): string | null {
  if (typeof window === 'undefined') return null;
  return (
    getCookie('hrms_auth_token') ||
    getCookie('bearerToken') ||
    getCookie('accessToken') ||
    getCookie('token') ||
    (typeof localStorage !== 'undefined'
      ? localStorage.getItem('hrms_auth_token') ||
        localStorage.getItem('bearerToken') ||
        localStorage.getItem('accessToken')
      : null)
  );
}

export const aiService = {
  async getHealth(): Promise<AiHealth> {
    const res = await http.get('/ai/health');
    return res.data;
  },

  async getSuggestions(): Promise<AiSuggestion[]> {
    const res = await http.get('/ai/suggestions');
    return Array.isArray(res.data?.items) ? res.data.items : [];
  },

  async listConversations(): Promise<AiConversation[]> {
    const res = await http.get('/ai/conversations');
    return Array.isArray(res.data?.data) ? res.data.data : [];
  },

  async getConversation(id: string): Promise<{ conversation: AiConversation; messages: AiMessage[] }> {
    const res = await http.get(`/ai/conversations/${id}`);
    return res.data;
  },

  async createConversation(title?: string): Promise<AiConversation> {
    const res = await http.post('/ai/conversations', { title });
    return res.data;
  },

  async renameConversation(id: string, title: string) {
    const res = await http.patch(`/ai/conversations/${id}`, { title });
    return res.data;
  },

  async deleteConversation(id: string) {
    const res = await http.delete(`/ai/conversations/${id}`);
    return res.data;
  },

  async cancelStream(conversationId?: string) {
    const res = await http.post('/ai/chat/cancel', { conversationId });
    return res.data;
  },

  async downloadReport(att: AiReportAttachment) {
    const path = att.downloadUrl.replace(/^\/api/, '');
    const res = await http.get(path, { responseType: 'blob' });
    const url = window.URL.createObjectURL(res.data);
    const a = document.createElement('a');
    a.href = url;
    a.download = att.fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
  },

  async streamChat(
    payload: { conversationId?: string; message: string },
    handlers: {
      signal?: AbortSignal;
      onMeta?: (meta: { conversationId: string; userMessageId: string; assistantMessageId: string }) => void;
      onTool?: (toolName: string) => void;
      onToken?: (token: string) => void;
      onAttachment?: (att: AiReportAttachment) => void;
      onDone?: (data: any) => void;
      onError?: (message: string) => void;
    },
  ) {
    const base = getApiBaseUrl().replace(/\/+$/, '');
    const token = getBearerToken();

    try {
      const res = await fetch(`${base}/ai/chat/stream`, {
        method: 'POST',
        credentials: 'include',
        signal: handlers.signal,
        headers: {
          'content-type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(payload),
      });

      if (!res.ok || !res.body) {
        let msg = `AI request failed (${res.status})`;
        try {
          const err = await res.json();
          if (err?.message) msg = Array.isArray(err.message) ? err.message.join(' ') : String(err.message);
        } catch {
          // ignore
        }
        throw new Error(msg);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let currentEvent = 'message';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const rawLine of lines) {
          const line = rawLine.trimEnd();
          if (!line) {
            currentEvent = 'message';
            continue;
          }
          if (line.startsWith('event:')) {
            currentEvent = line.slice(6).trim();
          } else if (line.startsWith('data:')) {
            const jsonStr = line.slice(5).trim();
            try {
              const parsed = JSON.parse(jsonStr);
              if (currentEvent === 'meta') handlers.onMeta?.(parsed);
              else if (currentEvent === 'tool') handlers.onTool?.(String(parsed?.toolName || ''));
              else if (currentEvent === 'token') handlers.onToken?.(String(parsed?.token || ''));
              else if (currentEvent === 'attachment') handlers.onAttachment?.(parsed);
              else if (currentEvent === 'done') handlers.onDone?.(parsed);
              else if (currentEvent === 'error') handlers.onError?.(String(parsed?.message || 'AI error'));
            } catch {
              // ignore malformed SSE chunk
            }
          }
        }
      }
    } catch (streamErr: any) {
      if (streamErr?.name === 'AbortError') throw streamErr;
      // Fallback to standard JSON POST /ai/chat if SSE proxy drops connection (e.g. Next.js rewrite timeout)
      const fallback = await http.post('/ai/chat', payload, {
        signal: handlers.signal,
        timeout: 120000,
      });
      const data = fallback.data;
      if (data?.conversationId) {
        handlers.onMeta?.({
          conversationId: data.conversationId,
          userMessageId: data.userMessage?.id || '',
          assistantMessageId: data.assistantMessage?.id || '',
        });
      }
      if (Array.isArray(data?.attachments)) {
        for (const att of data.attachments) handlers.onAttachment?.(att);
      }
      if (data?.assistantMessage?.content) {
        handlers.onToken?.(data.assistantMessage.content);
      }
      handlers.onDone?.(data);
    }
  },
};
