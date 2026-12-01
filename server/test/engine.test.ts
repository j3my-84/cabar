import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildReminderMessage, needsAutoRecord, planReminder } from '../src/reminders/engine.ts';
import type { ReminderSubject } from '../src/reminders/engine.ts';
import { computeDisplayStatus } from '../src/services/subscriptions.ts';

const TODAY = '2026-12-01';

function sub(overrides: Partial<ReminderSubject> = {}): ReminderSubject {
  return {
    id: 7,
    name: 'Netflix',
    kind: 'subscription',
    status: 'active',
    nextDueDate: '2026-12-11',
    remindDays: [7, 3, 1],
    autoRenew: true,
    autoRecord: false,
    isTrial: false,
    amount: 18_600_000,
    currency: 'IDR',
    ...overrides,
  };
}

const due = (days: number) => {
  const d = new Date(Date.UTC(2026, 11, 1 + days));
  return d.toISOString().slice(0, 10);
};

test('belum masuk jendela pengingat → tidak ada notifikasi', () => {
  assert.equal(planReminder(sub({ nextDueDate: due(10) }), TODAY), null);
  assert.equal(planReminder(sub({ nextDueDate: due(8) }), TODAY), null);
});

test('memilih offset terkecil yang ≥ sisa hari', () => {
  const cases: Array<[days: number, offset: number]> = [
    [7, 7],
    [5, 7],
    [4, 7],
    [3, 3],
    [2, 3],
    [1, 1],
  ];
  for (const [days, offset] of cases) {
    const plan = planReminder(sub({ nextDueDate: due(days) }), TODAY);
    assert.ok(plan && plan.kind === 'upcoming', `sisa ${days} hari harus upcoming`);
    assert.equal(plan.offset, offset, `sisa ${days} hari → H-${offset}`);
    assert.equal(plan.dedupeKey, `sub:7:${due(days)}:d${offset}`);
  }
});

test('hari-H dan terlambat', () => {
  const today = planReminder(sub({ nextDueDate: TODAY }), TODAY);
  assert.deepEqual(today, { kind: 'due', daysLeft: 0, dedupeKey: `sub:7:${TODAY}:d0` });

  const late = planReminder(sub({ nextDueDate: due(-3) }), TODAY);
  assert.ok(late && late.kind === 'overdue');
  assert.equal(late.daysLeft, -3);
  assert.equal(late.dedupeKey, `sub:7:${due(-3)}:overdue`);
});

test('item dijeda/dibatalkan tidak diingatkan', () => {
  assert.equal(planReminder(sub({ status: 'paused', nextDueDate: due(1) }), TODAY), null);
  assert.equal(planReminder(sub({ status: 'cancelled', nextDueDate: due(-1) }), TODAY), null);
});

test('auto-renew + catat otomatis yang jatuh tempo → auto_record', () => {
  const s = sub({ autoRecord: true, nextDueDate: TODAY });
  assert.equal(needsAutoRecord(s, TODAY), true);
  assert.deepEqual(planReminder(s, TODAY), { kind: 'auto_record' });
  // Belum jatuh tempo → pengingat biasa.
  assert.equal(planReminder(sub({ autoRecord: true, nextDueDate: due(3) }), TODAY)?.kind, 'upcoming');
  // autoRecord tanpa autoRenew tidak berlaku.
  assert.equal(needsAutoRecord(sub({ autoRecord: true, autoRenew: false, nextDueDate: TODAY }), TODAY), false);
});

test('pesan menyesuaikan trial, kedaluwarsa, dan tagihan', () => {
  const trial = sub({ isTrial: true, nextDueDate: due(3) });
  const trialMsg = buildReminderMessage(trial, planReminder(trial, TODAY) as never);
  assert.match(trialMsg.title, /trial Netflix berakhir 3 hari lagi/);
  assert.match(trialMsg.message, /Batalkan/);

  const domain = sub({ name: 'Domain saya.id', autoRenew: false, nextDueDate: due(1) });
  const domainMsg = buildReminderMessage(domain, planReminder(domain, TODAY) as never);
  assert.equal(domainMsg.title, 'Domain saya.id kedaluwarsa besok');

  const bill = sub({ name: 'Listrik', kind: 'bill', nextDueDate: due(-2) });
  const billMsg = buildReminderMessage(bill, planReminder(bill, TODAY) as never);
  assert.equal(billMsg.type, 'overdue');
  assert.equal(billMsg.title, 'Tagihan Listrik lewat jatuh tempo');
  assert.match(billMsg.message, /2 hari lalu/);
});

test('computeDisplayStatus', () => {
  assert.equal(computeDisplayStatus('active', 10, [7, 3, 1]), 'active');
  assert.equal(computeDisplayStatus('active', 7, [7, 3, 1]), 'due_soon');
  assert.equal(computeDisplayStatus('active', 0, [7, 3, 1]), 'due_today');
  assert.equal(computeDisplayStatus('active', -1, [7, 3, 1]), 'overdue');
  assert.equal(computeDisplayStatus('active', 20, [30]), 'due_soon');
  assert.equal(computeDisplayStatus('paused', -5, [7]), 'paused');
  assert.equal(computeDisplayStatus('cancelled', 2, [7]), 'cancelled');
});
