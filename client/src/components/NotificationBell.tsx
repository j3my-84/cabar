import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { Bell, BellRing, CalendarClock, CircleAlert, CircleCheck, Clock } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { api } from '../lib/api.ts';
import { useApiMutation, useNotifications } from '../lib/queries.ts';
import { useNotificationPermission } from '../lib/useBrowserNotifications.ts';
import { cn } from './ui.tsx';
import type { AppNotification, NotificationType } from '../../../shared/types.ts';

const TYPE_ICON: Record<NotificationType, { icon: LucideIcon; className: string }> = {
  upcoming: { icon: CalendarClock, className: 'text-amber-600 bg-amber-50 dark:bg-amber-400/10 dark:text-amber-300' },
  due: { icon: Clock, className: 'text-orange-600 bg-orange-50 dark:bg-orange-400/10 dark:text-orange-300' },
  overdue: { icon: CircleAlert, className: 'text-red-600 bg-red-50 dark:bg-red-400/10 dark:text-red-300' },
  auto_recorded: { icon: CircleCheck, className: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-400/10 dark:text-emerald-300' },
  system: { icon: Bell, className: 'text-stone-600 bg-stone-100 dark:bg-stone-800 dark:text-stone-300' },
};

function timeAgo(iso: string): string {
  const diff = Date.now() - Date.parse(iso);
  const min = Math.round(diff / 60_000);
  if (min < 1) return 'baru saja';
  if (min < 60) return `${min} mnt lalu`;
  const hr = Math.round(min / 60);
  if (hr < 24) return `${hr} jam lalu`;
  return `${Math.round(hr / 24)} hari lalu`;
}

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const { data } = useNotifications();
  const { permission, request } = useNotificationPermission();
  const unread = data?.unreadCount ?? 0;

  const markAll = useApiMutation(() => api.post('/notifications/read-all'));
  const markOne = useApiMutation((id: number) => api.post(`/notifications/${id}/read`));

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const openNotification = (n: AppNotification) => {
    if (!n.readAt) markOne.mutate(n.id);
    setOpen(false);
    if (n.subscriptionId) navigate(`/langganan?fokus=${n.subscriptionId}`);
  };

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={`Notifikasi${unread ? `, ${unread} belum dibaca` : ''}`}
        aria-expanded={open}
        className="relative rounded-lg p-2 text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800"
      >
        {unread ? <BellRing className="size-5" /> : <Bell className="size-5" />}
        {unread > 0 && (
          <span className="absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed inset-x-3 top-16 z-40 overflow-hidden rounded-xl border border-stone-200 bg-white shadow-xl sm:absolute sm:inset-x-auto sm:top-auto sm:right-0 sm:mt-2 sm:w-96 dark:border-stone-700 dark:bg-stone-900">
          <div className="flex items-center justify-between border-b border-stone-200 px-4 py-3 dark:border-stone-800">
            <h2 className="font-semibold">Notifikasi</h2>
            {unread > 0 && (
              <button
                type="button"
                className="text-xs font-medium text-brand-600 hover:underline dark:text-brand-400"
                onClick={() => markAll.mutate(undefined)}
              >
                Tandai semua dibaca
              </button>
            )}
          </div>

          {permission === 'default' && (
            <button
              type="button"
              onClick={request}
              className="flex w-full items-center gap-2 bg-brand-50 px-4 py-2.5 text-left text-xs text-brand-800 hover:bg-brand-100 dark:bg-brand-400/10 dark:text-brand-200"
            >
              <BellRing className="size-4 shrink-0" /> Aktifkan notifikasi browser agar pengingat muncul walau tab tidak dibuka.
            </button>
          )}

          <ul className="max-h-[60dvh] divide-y divide-stone-100 overflow-y-auto dark:divide-stone-800">
            {!data?.items.length && <li className="px-4 py-10 text-center text-sm text-stone-500">Belum ada notifikasi.</li>}
            {data?.items.map((n) => {
              const meta = TYPE_ICON[n.type] ?? TYPE_ICON.system;
              return (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => openNotification(n)}
                    className={cn(
                      'flex w-full gap-3 px-4 py-3 text-left hover:bg-stone-50 dark:hover:bg-stone-800/60',
                      !n.readAt && 'bg-brand-50/40 dark:bg-brand-400/5',
                    )}
                  >
                    <span className={cn('mt-0.5 h-fit rounded-lg p-1.5', meta.className)}>
                      <meta.icon className="size-4" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-start justify-between gap-2">
                        <span className={cn('text-sm', n.readAt ? 'text-stone-700 dark:text-stone-300' : 'font-semibold text-stone-900 dark:text-white')}>
                          {n.title}
                        </span>
                        {!n.readAt && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-brand-500" aria-label="Belum dibaca" />}
                      </span>
                      <span className="mt-0.5 block text-xs text-stone-500 dark:text-stone-400">{n.message}</span>
                      <span className="mt-1 block text-[11px] text-stone-400">{timeAgo(n.createdAt)}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
