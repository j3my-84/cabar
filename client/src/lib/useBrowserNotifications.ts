import { useEffect, useState } from 'react';
import type { AppNotification } from '../../../shared/types.ts';

const SHOWN_KEY = 'cabar:shown-notifications';
const FRESH_MS = 24 * 60 * 60 * 1000;

export const browserNotificationsSupported = () => typeof window !== 'undefined' && 'Notification' in window;

function readShown(): Set<number> {
  try {
    return new Set(JSON.parse(localStorage.getItem(SHOWN_KEY) ?? '[]') as number[]);
  } catch {
    return new Set();
  }
}

function writeShown(ids: Set<number>) {
  try {
    localStorage.setItem(SHOWN_KEY, JSON.stringify([...ids].slice(-500)));
  } catch {
    /* storage penuh/diblokir: abaikan */
  }
}

/**
 * Tampilkan notifikasi sistem (browser) untuk notifikasi CaBar baru yang belum dibaca.
 * Setiap notifikasi hanya ditampilkan sekali (dicatat di localStorage).
 */
export function useBrowserNotifications(items: AppNotification[] | undefined): void {
  useEffect(() => {
    if (!items || !browserNotificationsSupported() || Notification.permission !== 'granted') return;
    const shown = readShown();
    const cutoff = Date.now() - FRESH_MS;
    const fresh = items.filter((n) => !n.readAt && !shown.has(n.id) && Date.parse(n.createdAt) >= cutoff);
    for (const n of fresh.slice(0, 5)) {
      try {
        new Notification(n.title, { body: n.message, tag: `cabar-${n.id}`, icon: '/favicon.svg' });
      } catch {
        /* beberapa browser mobile hanya mengizinkan lewat service worker */
      }
    }
    for (const n of items) shown.add(n.id);
    writeShown(shown);
  }, [items]);
}

export function useNotificationPermission() {
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    browserNotificationsSupported() ? Notification.permission : 'unsupported',
  );
  const request = async () => {
    if (!browserNotificationsSupported()) return;
    const result = await Notification.requestPermission();
    setPermission(result);
    if (result === 'granted') {
      new Notification('Notifikasi CaBar aktif', { body: 'Anda akan diingatkan sebelum langganan jatuh tempo.', icon: '/favicon.svg' });
    }
  };
  return { permission, request };
}
