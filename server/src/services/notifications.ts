import type { DB } from '../db/database.ts';
import { all, one, run } from '../db/database.ts';
import { notFound } from '../http.ts';
import type { AppNotification, NotificationList, NotificationType } from '../../../shared/types.ts';

interface NotificationRow {
  id: number;
  subscription_id: number | null;
  type: NotificationType;
  title: string;
  message: string;
  due_date: string | null;
  dedupe_key: string;
  read_at: string | null;
  delivered_at: string | null;
  delivery_attempts: number;
  created_at: string;
}

function toNotification(r: NotificationRow): AppNotification {
  return {
    id: r.id,
    subscriptionId: r.subscription_id,
    type: r.type,
    title: r.title,
    message: r.message,
    dueDate: r.due_date,
    readAt: r.read_at,
    createdAt: r.created_at,
  };
}

export async function listNotifications(db: DB, opts: { unreadOnly?: boolean; limit?: number } = {}): Promise<NotificationList> {
  const limit = Math.min(Math.max(opts.limit ?? 30, 1), 200);
  const where = opts.unreadOnly ? 'WHERE read_at IS NULL' : '';
  const items = (
    await all<NotificationRow>(db, `SELECT * FROM notifications ${where} ORDER BY created_at DESC, id DESC LIMIT ?`, limit)
  ).map(toNotification);
  const unread = await one<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM notifications WHERE read_at IS NULL');
  return { items, unreadCount: unread?.n ?? 0 };
}

export interface NewNotification {
  subscriptionId: number | null;
  type: NotificationType;
  title: string;
  message: string;
  dueDate: string | null;
  dedupeKey: string;
}

/** Simpan notifikasi bila belum pernah ada (idempoten via dedupe_key UNIQUE). @returns true bila baru. */
export async function insertNotificationIfNew(db: DB, n: NewNotification): Promise<boolean> {
  const res = await run(
    db,
    `INSERT OR IGNORE INTO notifications (subscription_id, type, title, message, due_date, dedupe_key)
     VALUES (?, ?, ?, ?, ?, ?)`,
    n.subscriptionId,
    n.type,
    n.title,
    n.message,
    n.dueDate,
    n.dedupeKey,
  );
  return res.changes > 0;
}

export async function markRead(db: DB, id: number): Promise<void> {
  const res = await run(
    db,
    `UPDATE notifications SET read_at = COALESCE(read_at, strftime('%Y-%m-%dT%H:%M:%fZ','now')) WHERE id = ?`,
    id,
  );
  if (res.changes === 0) throw notFound('Notifikasi');
}

export async function markAllRead(db: DB): Promise<number> {
  return (await run(db, `UPDATE notifications SET read_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE read_at IS NULL`)).changes;
}

export const MAX_DELIVERY_ATTEMPTS = 5;

/** Notifikasi yang belum terkirim ke kanal eksternal (outbox), maksimal 2 hari terakhir. */
export async function pendingDeliveries(db: DB): Promise<AppNotification[]> {
  return (
    await all<NotificationRow>(
      db,
      `SELECT * FROM notifications
       WHERE delivered_at IS NULL AND delivery_attempts < ?
         AND created_at >= strftime('%Y-%m-%dT%H:%M:%fZ','now','-2 days')
       ORDER BY id`,
      MAX_DELIVERY_ATTEMPTS,
    )
  ).map(toNotification);
}

/**
 * "Klaim" satu notifikasi sebelum dikirim. Hanya satu proses yang berhasil (UPDATE bersyarat),
 * sehingga dua instance serverless yang berjalan bersamaan tidak mengirim pesan dobel.
 */
export async function claimDelivery(db: DB, id: number): Promise<boolean> {
  const res = await run(
    db,
    `UPDATE notifications SET delivered_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
     WHERE id = ? AND delivered_at IS NULL`,
    id,
  );
  return res.changes === 1;
}

/** Pengiriman gagal: lepas klaim dan tambah hitungan percobaan (dicoba lagi siklus berikutnya). */
export async function releaseFailedDelivery(db: DB, id: number): Promise<void> {
  await run(db, 'UPDATE notifications SET delivered_at = NULL, delivery_attempts = delivery_attempts + 1 WHERE id = ?', id);
}

/** Hapus notifikasi yang sudah dibaca dan lebih tua dari `days` hari. */
export async function purgeOldNotifications(db: DB, days = 90): Promise<number> {
  return (
    await run(
      db,
      `DELETE FROM notifications WHERE read_at IS NOT NULL
         AND created_at < strftime('%Y-%m-%dT%H:%M:%fZ','now', ?)`,
      `-${days} days`,
    )
  ).changes;
}
