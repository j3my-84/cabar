import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import type { ZodType } from 'zod';

export class HttpError extends Error {
  readonly status: number;
  readonly details?: unknown;

  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export const notFound = (what: string) => new HttpError(404, `${what} tidak ditemukan`);

/** Validasi data dengan skema Zod; melempar ZodError (ditangani errorHandler → 400). */
export function validate<S extends ZodType>(schema: S, data: unknown): S['_output'] {
  return schema.parse(data);
}

export function parseId(raw: unknown): number {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, 'ID tidak valid');
  return id;
}

export function optionalInt(raw: unknown): number | undefined {
  if (raw === undefined || raw === '') return undefined;
  const n = Number(raw);
  if (!Number.isInteger(n)) throw new HttpError(400, `Parameter angka tidak valid: ${String(raw)}`);
  return n;
}

export function optionalString(raw: unknown): string | undefined {
  return typeof raw === 'string' && raw !== '' ? raw : undefined;
}

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof ZodError) {
    res.status(400).json({
      error: 'Data tidak valid',
      details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    });
    return;
  }
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message, details: err.details });
    return;
  }
  if (err?.type === 'entity.parse.failed') {
    res.status(400).json({ error: 'Body JSON tidak valid' });
    return;
  }
  if (err?.type === 'entity.too.large') {
    res.status(413).json({ error: 'Ukuran data terlalu besar' });
    return;
  }
  console.error('[error]', err);
  res.status(500).json({ error: 'Terjadi kesalahan pada server' });
};
