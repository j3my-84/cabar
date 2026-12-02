import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addInterval,
  addMonths,
  daysBetween,
  hourInTimeZone,
  isIsoDate,
  monthRange,
  shiftMonth,
  suggestNextDueDate,
  todayInTimeZone,
} from '../../shared/dates.ts';
import { monthlyEquivalent, parseMoneyInput, parseRateInput, roundRate, convertToBase } from '../../shared/money.ts';

test('isIsoDate menolak tanggal yang tidak ada', () => {
  assert.equal(isIsoDate('2026-02-28'), true);
  assert.equal(isIsoDate('2026-02-29'), false);
  assert.equal(isIsoDate('2028-02-29'), true);
  assert.equal(isIsoDate('2026-13-01'), false);
  assert.equal(isIsoDate('2026-1-01'), false);
});

test('daysBetween menghitung selisih hari kalender', () => {
  assert.equal(daysBetween('2026-12-01', '2026-12-04'), 3);
  assert.equal(daysBetween('2026-12-04', '2026-12-01'), -3);
  assert.equal(daysBetween('2026-12-31', '2027-01-01'), 1);
  assert.equal(daysBetween('2028-02-28', '2028-03-01'), 2); // kabisat
});

test('addMonths memotong ke akhir bulan', () => {
  assert.equal(addMonths('2026-01-31', 1), '2026-02-28');
  assert.equal(addMonths('2028-01-31', 1), '2028-02-29');
  assert.equal(addMonths('2026-11-15', 2), '2027-01-15');
  assert.equal(addMonths('2026-01-15', -2), '2025-11-15');
});

test('anchor day mengembalikan tanggal asli setelah bulan pendek', () => {
  let d = '2026-01-31';
  const seq: string[] = [];
  for (let i = 0; i < 4; i++) {
    d = addInterval(d, 'month', 1, 31);
    seq.push(d);
  }
  assert.deepEqual(seq, ['2026-02-28', '2026-03-31', '2026-04-30', '2026-05-31']);
});

test('siklus tahunan dengan anchor 29 Feb', () => {
  let d = '2024-02-29';
  const seq: string[] = [];
  for (let i = 0; i < 4; i++) {
    d = addInterval(d, 'year', 1, 29);
    seq.push(d);
  }
  assert.deepEqual(seq, ['2025-02-28', '2026-02-28', '2027-02-28', '2028-02-29']);
});

test('siklus mingguan, harian, dan per 3 bulan', () => {
  assert.equal(addInterval('2026-12-01', 'week', 2), '2026-12-15');
  assert.equal(addInterval('2026-12-30', 'day', 3), '2027-01-02');
  assert.equal(addInterval('2026-12-15', 'month', 3, 15), '2027-03-15');
});

test('suggestNextDueDate', () => {
  // Mulai di masa depan → tagihan pertama = tanggal mulai.
  assert.equal(suggestNextDueDate('2026-12-10', 'month', 1, '2026-12-01'), '2026-12-10');
  // Mulai hari ini → siklus berikutnya.
  assert.equal(suggestNextDueDate('2026-12-01', 'month', 1, '2026-12-01'), '2027-01-01');
  // Mulai lampau → kelipatan pertama setelah hari ini.
  assert.equal(suggestNextDueDate('2026-01-31', 'month', 1, '2026-12-01'), '2026-12-31');
  assert.equal(suggestNextDueDate('2025-03-15', 'year', 1, '2026-12-01'), '2027-03-15');
});

test('todayInTimeZone & hourInTimeZone memakai zona waktu pengguna', () => {
  const now = new Date('2026-12-01T18:30:00Z'); // 02-Des 01:30 WIB
  assert.equal(todayInTimeZone('Asia/Jakarta', now), '2026-12-02');
  assert.equal(todayInTimeZone('UTC', now), '2026-12-01');
  assert.equal(hourInTimeZone('Asia/Jakarta', now), 1);
  assert.equal(hourInTimeZone('Asia/Jayapura', now), 3);
});

test('monthRange & shiftMonth', () => {
  assert.deepEqual(monthRange('2028-02'), { from: '2028-02-01', to: '2028-02-29' });
  assert.equal(shiftMonth('2026-01', -1), '2025-12');
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
});

test('parseMoneyInput memahami format Indonesia & internasional', () => {
  assert.equal(parseMoneyInput('150000'), 15_000_000);
  assert.equal(parseMoneyInput('150.000'), 15_000_000);
  assert.equal(parseMoneyInput('Rp 1.500.000'), 150_000_000);
  assert.equal(parseMoneyInput('1.500.000,50'), 150_000_050);
  assert.equal(parseMoneyInput('19,99'), 1_999);
  assert.equal(parseMoneyInput('19.99'), 1_999);
  assert.equal(parseMoneyInput(''), null);
  assert.equal(parseMoneyInput('abc'), null);
});

test('normalisasi biaya bulanan & konversi kurs', () => {
  assert.equal(monthlyEquivalent(1_200_000, 'year', 1), 100_000);
  assert.equal(monthlyEquivalent(300_000, 'month', 3), 100_000);
  assert.equal(convertToBase(2_000, 'USD', 'IDR', { USD: 16_500 }), 33_000_000); // $20 → Rp 330.000
  assert.equal(convertToBase(500, 'IDR', 'IDR', {}), 500);
  assert.equal(convertToBase(2_000, 'USD', 'IDR', { USD: 18_360.75 }), 36_721_500); // $20 → Rp 367.215
});

test('parser & pembulatan kurs', () => {
  assert.equal(parseRateInput('18.360,75'), 18_360.75);
  assert.equal(parseRateInput('18360.75'), 18_360.75);
  assert.equal(parseRateInput('18.360'), 18_360);
  assert.equal(parseRateInput('114,85'), 114.85);
  assert.equal(parseRateInput('0,0000545'), 0.0000545);
  assert.equal(parseRateInput('0.0000545'), 0.0000545);
  assert.equal(parseRateInput('1.234.567'), 1_234_567);
  assert.equal(parseRateInput(''), null);
  assert.equal(parseRateInput('0'), null);
  assert.equal(roundRate(18_360.7531), 18_360.75);
  assert.equal(roundRate(1 / 18_360.75), 0.000054464);
});
