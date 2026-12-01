/** Klien HTTP tipis di atas fetch. Semua endpoint relatif ke /api. */

export interface ApiErrorDetail {
  path: string;
  message: string;
}

export class ApiError extends Error {
  readonly status: number;
  readonly details?: ApiErrorDetail[];

  constructor(message: string, status: number, details?: ApiErrorDetail[]) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError('Tidak bisa terhubung ke server CaBar. Pastikan server berjalan.', 0);
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    // Sesi habis / belum login → minta AuthGate menampilkan halaman masuk.
    if (res.status === 401 && data?.code === 'auth_required') window.dispatchEvent(new Event(AUTH_REQUIRED_EVENT));
    throw new ApiError(data?.error ?? `Permintaan gagal (HTTP ${res.status})`, res.status, data?.details);
  }
  return data as T;
}

export const AUTH_REQUIRED_EVENT = 'cabar:auth-required';

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body: unknown = {}) => request<T>('POST', path, body),
  put: <T>(path: string, body: unknown) => request<T>('PUT', path, body),
  del: (path: string) => request<void>('DELETE', path),
};

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.details?.length) return err.details.map((d) => d.message).join(' · ');
    return err.message;
  }
  return err instanceof Error ? err.message : String(err);
}

/** Bangun query string, mengabaikan nilai kosong. */
export function qs(params: Record<string, string | number | boolean | null | undefined>): string {
  const sp = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '' || value === false) continue;
    sp.set(key, String(value));
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}
