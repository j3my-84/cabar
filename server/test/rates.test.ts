/** Unit test parser halaman kurs (BCA, Mandiri, Bank Indonesia, Kemenkeu). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseBca, parseBi, parseIdDate, parseKemenkeu, parseMandiri } from '../src/services/rate-sources.ts';
import { bcaHtml, biHtml, kemenkeuHtml, mandiriHtml } from './fixtures/rate-pages.ts';

test('parseIdDate memahami nama bulan Indonesia', () => {
  assert.equal(parseIdDate('02 Desember 2026 11.22'), '2026-12-02');
  assert.equal(parseIdDate('2 Agustus 2026'), '2026-08-02');
  assert.equal(parseIdDate('tanpa tanggal'), null);
});

test('BCA: e-Rate, TT Counter, Bank Notes × jual/tengah/beli', () => {
  const sell = parseBca(bcaHtml(), 'eRate', 'sell');
  assert.equal(sell.idr.USD, 18_408);
  assert.equal(sell.idr.JPY, 114.6);
  assert.equal(sell.idr.IDR, 1);
  assert.equal(sell.date, '2026-12-02');
  assert.equal(sell.detail, 'diperbarui 02 Desember 2026 11.22 WIB');

  assert.equal(parseBca(bcaHtml(), 'eRate', 'buy').idr.USD, 18_388);
  assert.equal(parseBca(bcaHtml(), 'eRate', 'mid').idr.USD, 18_398);
  assert.equal(parseBca(bcaHtml(), 'TTCounter', 'sell').idr.USD, 18_445);

  const notes = parseBca(bcaHtml(), 'BankNotes', 'sell');
  assert.equal(notes.idr.MYR, undefined, '0,00 dianggap tidak tersedia');
  assert.equal(notes.idr.EUR, 20_045);
});

test('Mandiri: kolom per jenis kurs dan waktu pembaruannya', () => {
  const special = parseMandiri(mandiriHtml(), 0, 'sell');
  assert.equal(special.idr.USD, 18_400);
  assert.equal(special.detail, 'diperbarui 02/12/26 - 09:22 WIB');
  assert.equal(special.date, '2026-12-02');

  const tt = parseMandiri(mandiriHtml(), 1, 'buy');
  assert.equal(tt.idr.USD, 18_170);
  assert.equal(tt.detail, 'diperbarui 02/12/26 - 11:16 WIB');
  assert.equal(parseMandiri(mandiriHtml(), 2, 'mid').idr.SGD, (13_960 + 14_365) / 2);
});

test('Bank Indonesia: JPY dikutip per 100, tengah = rata-rata jual & beli', () => {
  const mid = parseBi(biHtml(), 'mid');
  assert.equal(mid.idr.USD, (18_300.04 + 18_483.96) / 2);
  assert.ok(Math.abs(mid.idr.JPY - 115.1227) < 1e-9);
  assert.equal(mid.date, '2026-12-02');
  assert.equal(parseBi(biHtml(), 'sell').idr.USD, 18_483.96);
});

test('Kemenkeu: kurs pajak mingguan, JPY per 100', () => {
  const q = parseKemenkeu(kemenkeuHtml());
  assert.equal(q.idr.USD, 18_299);
  assert.equal(q.idr.JPY, 114.9059);
  assert.equal(q.date, '2026-12-02');
  assert.match(q.detail ?? '', /berlaku 02 Desember 2026 – 08 Desember 2026 \(KMK 58\/MK\/EF\.2\/2026\)/);
});

test('tata letak halaman berubah → error yang jelas', () => {
  assert.throws(() => parseBca('<html>maintenance</html>', 'eRate', 'sell'), /format halaman BCA/);
  assert.throws(() => parseMandiri('<html></html>', 0, 'sell'), /format halaman Mandiri/);
  assert.throws(() => parseBi('<html></html>', 'mid'), /format halaman Bank Indonesia/);
  assert.throws(() => parseKemenkeu('<html></html>'), /format halaman Kemenkeu/);
});
