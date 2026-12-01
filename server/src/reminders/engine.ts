/**
 * Mesin pengingat: FUNGSI MURNI (tanpa I/O) sehingga mudah diuji.
 * Menentukan notifikasi apa yang relevan untuk satu item berulang pada tanggal tertentu.
 * Lihat docs/03-desain.md §4 untuk penjelasan algoritma.
 */
import { daysBetween } from '../../../shared/dates.ts';
import { formatDate, formatMoney } from '../../../shared/format.ts';
import type { NotificationType, SubscriptionKind, SubscriptionStatus } from '../../../shared/types.ts';

export interface ReminderSubject {
  id: number;
  name: string;
  kind: SubscriptionKind;
  status: SubscriptionStatus;
  nextDueDate: string;
  remindDays: number[];
  autoRenew: boolean;
  autoRecord: boolean;
  isTrial: boolean;
  amount: number;
  currency: string;
}

export type ReminderPlan =
  | { kind: 'auto_record' }
  | { kind: 'upcoming'; daysLeft: number; offset: number; dedupeKey: string }
  | { kind: 'due'; daysLeft: 0; dedupeKey: string }
  | { kind: 'overdue'; daysLeft: number; dedupeKey: string };

/** Item auto-renew + catat otomatis yang sudah jatuh tempo → harus dicatat otomatis. */
export function needsAutoRecord(sub: ReminderSubject, today: string): boolean {
  return sub.status === 'active' && sub.autoRenew && sub.autoRecord && sub.nextDueDate <= today;
}

export function planReminder(sub: ReminderSubject, today: string): ReminderPlan | null {
  if (sub.status !== 'active') return null;
  if (needsAutoRecord(sub, today)) return { kind: 'auto_record' };

  const daysLeft = daysBetween(today, sub.nextDueDate);
  const base = `sub:${sub.id}:${sub.nextDueDate}`;

  if (daysLeft < 0) return { kind: 'overdue', daysLeft, dedupeKey: `${base}:overdue` };
  if (daysLeft === 0) return { kind: 'due', daysLeft: 0, dedupeKey: `${base}:d0` };

  // Tahap paling relevan = offset TERKECIL yang masih ≥ sisa hari.
  // Contoh [7,3,1] & sisa 5 hari → H-7; sisa 2 hari → H-3. Tahap basi tidak dikirim ulang.
  const offsets = [...new Set(sub.remindDays)].filter((o) => o > 0).sort((a, b) => a - b);
  const offset = offsets.find((o) => daysLeft <= o);
  if (offset === undefined) return null;
  return { kind: 'upcoming', daysLeft, offset, dedupeKey: `${base}:d${offset}` };
}

export interface ReminderMessage {
  type: NotificationType;
  title: string;
  message: string;
}

function label(sub: ReminderSubject): string {
  return sub.kind === 'bill' ? `Tagihan ${sub.name}` : sub.name;
}

/** Susun judul & isi notifikasi berbahasa Indonesia. */
export function buildReminderMessage(
  sub: ReminderSubject,
  plan: Exclude<ReminderPlan, { kind: 'auto_record' }>,
): ReminderMessage {
  const price = formatMoney(sub.amount, sub.currency);
  const date = formatDate(sub.nextDueDate, 'long');
  const name = label(sub);

  if (plan.kind === 'upcoming') {
    const when = plan.daysLeft === 1 ? 'besok' : `${plan.daysLeft} hari lagi`;
    if (sub.isTrial) {
      return {
        type: 'upcoming',
        title: `Masa trial ${sub.name} berakhir ${when}`,
        message: `Trial berakhir ${date}. Batalkan sebelum tanggal itu jika tidak ingin ditagih ${price}.`,
      };
    }
    if (!sub.autoRenew) {
      return {
        type: 'upcoming',
        title: `${name} kedaluwarsa ${when}`,
        message: `Perpanjang sebelum ${date} (${price}) agar layanan tidak terputus.`,
      };
    }
    return {
      type: 'upcoming',
      title: `${name} jatuh tempo ${when}`,
      message: `${price} akan ditagih pada ${date}. Pastikan saldo cukup, atau batalkan jika tidak dipakai lagi.`,
    };
  }

  if (plan.kind === 'due') {
    if (sub.isTrial) {
      return {
        type: 'due',
        title: `Masa trial ${sub.name} berakhir hari ini`,
        message: `Batalkan hari ini jika tidak ingin ditagih ${price}.`,
      };
    }
    return {
      type: 'due',
      title: sub.autoRenew ? `${name} jatuh tempo hari ini` : `${name} kedaluwarsa hari ini`,
      message: sub.autoRenew
        ? `${price} ditagih hari ini. Tandai lunas di CaBar setelah dibayar.`
        : `Perpanjang hari ini (${price}) agar layanan tidak terputus.`,
    };
  }

  const late = -plan.daysLeft;
  return {
    type: 'overdue',
    title: sub.autoRenew ? `${name} lewat jatuh tempo` : `${name} sudah kedaluwarsa`,
    message: `Jatuh tempo ${date} (${late} hari lalu) belum ditandai lunas. Tandai lunas jika sudah dibayar, atau batalkan jika tidak diperpanjang.`,
  };
}
