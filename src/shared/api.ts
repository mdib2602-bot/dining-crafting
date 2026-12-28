import type { StaffRole } from './types';

const STAFF_TOKEN_KEY = 'dinecraft.staff.token';

function tokenStorageKey(role?: StaffRole): string {
  return role ? `${STAFF_TOKEN_KEY}.${role}` : STAFF_TOKEN_KEY;
}

export function getStoredStaffToken(role?: StaffRole): string {
  const key = tokenStorageKey(role);
  try {
    const saved = localStorage.getItem(key);
    if (saved) return saved;
    if (role) {
      const legacyLocal = localStorage.getItem(STAFF_TOKEN_KEY);
      if (legacyLocal) return legacyLocal;
    }
    return sessionStorage.getItem(key) ?? sessionStorage.getItem(STAFF_TOKEN_KEY) ?? '';
  } catch {
    return '';
  }
}

export function setStoredStaffToken(token: string, role?: StaffRole) {
  const key = tokenStorageKey(role);
  try {
    if (token) {
      localStorage.setItem(key, token);
      sessionStorage.removeItem(STAFF_TOKEN_KEY);
    } else {
      localStorage.removeItem(key);
      sessionStorage.removeItem(key);
      if (role) {
        sessionStorage.removeItem(STAFF_TOKEN_KEY);
      }
    }
  } catch {
    /* ignore storage quota / privacy mode errors */
  }
}

export class ApiError extends Error {
  status: number;
  data?: Record<string, unknown>;
  constructor(status: number, message: string, data?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

export async function apiFetch<T>(
  path: string,
  options?: { method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; body?: unknown; token?: string }
): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (options?.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  const response = await fetch(path, {
    method: options?.method ?? (options?.body !== undefined ? 'POST' : 'GET'),
    headers,
    cache: 'no-store',
    body: options?.body !== undefined ? JSON.stringify(options.body) : undefined
  });

  if (!response.ok) {
    let message = `Request failed (${response.status}).`;
    let errorData: Record<string, unknown> | undefined;
    try {
      const text = await response.text();
      if (text) {
        try {
          const data = JSON.parse(text);
          if (data && typeof data === 'object') {
            errorData = data as Record<string, unknown>;
          }
          if (typeof data?.error === 'string' && data.error) {
            message = data.error;
          }
        } catch {
          if (text.length < 160 && !text.trimStart().startsWith('<')) {
            message = text;
          }
        }
      }
    } catch {
      /* ignore unreadable error bodies */
    }
    throw new ApiError(response.status, message, errorData);
  }

  if (response.status === 204 || response.status === 205) {
    return undefined as T;
  }

  const text = await response.text();
  if (!text.trim()) {
    return undefined as T;
  }

  const contentType = response.headers.get('content-type') ?? '';
  if (contentType.includes('application/json') || text.trimStart().startsWith('{') || text.trimStart().startsWith('[')) {
    return JSON.parse(text) as T;
  }

  return undefined as T;
}
