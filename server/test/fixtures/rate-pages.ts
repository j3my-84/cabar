/**
 * Halaman kurs tiruan yang meniru struktur HTML situs aslinya (diringkas).
 * Angka diambil dari kurs 2 Des 2026 agar mudah dicek manual.
 */

type Six = [eRateBuy: string, eRateSell: string, ttBuy: string, ttSell: string, notesBuy: string, notesSell: string];

const BCA_ROWS: Record<string, Six> = {
  USD: ['18.388,00', '18.408,00', '18.165,00', '18.445,00', '18.165,00', '18.445,00'],
  SGD: ['14.210,20', '14.236,66', '13.989,22', '14.316,21', '14.037,00', '14.383,00'],
  EUR: ['19.956,50', '19.996,61', '19.663,61', '20.079,23', '19.691,00', '20.045,00'],
  AUD: ['12.180,21', '12.211,87', '11.941,67', '12.297,28', '11.996,00', '12.231,00'],
  GBP: ['23.926,47', '23.969,06', '23.578,17', '24.065,19', '23.611,00', '24.025,00'],
  JPY: ['114,32', '114,60', '112,39', '115,30', '111,96', '115,70'],
  // Bank Notes MYR memang kosong (0,00) di situs BCA.
  MYR: ['4.416,48', '4.434,06', '4.360,82', '4.466,64', '0,00', '0,00'],
};

export function bcaHtml(): string {
  const types = ['eRate-buy', 'eRate-sell', 'TTCounter-buy', 'TTCounter-sell', 'BankNotes-buy', 'BankNotes-sell'];
  const rows = Object.entries(BCA_ROWS)
    .map(
      ([code, vals]) => `
      <tr class="m-table-body-row" code="${code}">
        <td class="first-column justify-center items-center"><p class="a-body-state"><span>${code}</span></p></td>
        ${vals.map((v, i) => `<td class="rate-column" rate-type="${types[i]}">\n  <p>${v}</p>\n</td>`).join('\n')}
      </tr>`,
    )
    .join('');
  return `<html><body>
    <div class="o-kurs-refresh-header">
      <span>Terakhir diperbarui pada </span>
      <span>02 Desember 2026 11.22</span>
      <span>WIB</span>
    </div>
    <table class="m-table-kurs"><tbody class="m-table-body">${rows}</tbody></table>
  </body></html>`;
}

const MANDIRI_ROWS: Record<string, Six> = {
  AUD: ['12.160,00', '12.188,00', '11.907,00', '12.336,00', '11.907,00', '12.336,00'],
  EUR: ['19.947,00', '19.985,00', '19.633,00', '20.147,00', '19.633,00', '20.147,00'],
  GBP: ['23.911,00', '23.958,00', '23.564,00', '24.139,00', '23.564,00', '24.139,00'],
  JPY: ['114,25', '114,50', '112,28', '115,67', '112,28', '115,67'],
  MYR: ['4.419,00', '4.439,00', '4.235,00', '4.589,00', '4.235,00', '4.589,00'],
  SGD: ['14.205,00', '14.236,00', '13.960,00', '14.365,00', '13.960,00', '14.365,00'],
  USD: ['18.370,00', '18.400,00', '18.170,00', '18.470,00', '18.170,00', '18.470,00'],
};

export function mandiriHtml(): string {
  const rows = Object.entries(MANDIRI_ROWS)
    .map(([code, v]) => `<tr>\n<td >${code}</td>\n${v.map((x, i) => (i % 2 ? `<td ><strong>${x}</strong></td>` : `<td >${x}</td>`)).join('\n')}\n</tr>`)
    .join('\n');
  return `<html><body><table id='_Exchange_Rate_Portlet_display'
    class="table table-kurs">
    <thead><tr>
      <th rowspan="2">Mata Uang</th>
      <th colspan="2"><strong>Special Rate*</strong><br/>02/12/26 - 09:22 WIB</th>
      <th colspan="2"><strong>TT Counter</strong><br/>02/12/26 - 11:16 WIB</th>
      <th colspan="2"><strong>Bank Notes</strong><br/>02/12/26 - 10:12 WIB</th>
    </tr><tr><th>Beli</th><th>Jual</th><th>Beli</th><th>Jual</th><th>Beli</th><th>Jual</th></tr></thead>
    <tbody>${rows}</tbody></table></body></html>`;
}

export function biHtml(): string {
  const data = [
    { mataUang: 'AUD  ', qty: 1, beli: 12162.21, jual: 12286.29 },
    { mataUang: 'EUR  ', qty: 1, beli: 19967.17, jual: 20169.7 },
    { mataUang: 'GBP  ', qty: 1, beli: 23914.49, jual: 24169.63 },
    { mataUang: 'JPY  ', qty: 100, beli: 11453.99, jual: 11570.55 },
    { mataUang: 'MYR  ', qty: 1, beli: 4431, jual: 4479.87 },
    { mataUang: 'SGD  ', qty: 1, beli: 14187.18, jual: 14331.98 },
    { mataUang: 'USD  ', qty: 1, beli: 18300.04, jual: 18483.96 },
  ].map((r) => ({ periode: null, ...r, tengah: 0, ChartPeriod: '\\/Date(-62135596800000)\\/' }));
  return `<html><body>
    <div class="text-left"><span>
      Update Terakhir
      &nbsp;
      2 Desember 2026
    </span></div>
    <script>
      renderHighchart(${JSON.stringify(data)}, 'id');
    </script></body></html>`;
}

export function kemenkeuHtml(): string {
  const rows: Array<[string, string]> = [
    ['Dolar Amerika Serikat (USD)', '18.299,00'],
    ['Dolar Australia (AUD)', '12.142,48'],
    ['Euro (EUR)', '20.036,67'],
    ['Poundsterling Inggris (GBP)', '23.958,88'],
    ['Yen Jepang (JPY)', '11.490,59'],
    ['Ringgit Malaysia (MYR)', '4.442,80'],
    ['Dolar Singapura (SGD)', '14.180,00'],
  ];
  const body = rows
    .map(([name, value], i) => {
      const code = name.slice(-4, -1);
      return `<tr class="table-bordered">
        <td class="hidden-xs text-center">${i + 1}</td>
        <td class="text-left">
          <span class='hidden-xs'>${name}</span>
          <span class='visible-xs-inline'>${code}</span>
        </td>
        <td class="flex text-right curr-change curr-up"><img src="/css/transparent.gif" class="hidden-xs flag" alt="">
          <div class="m-l-5">${value}</div>
        </td>
        <td class="text-right curr-change curr-up">1,00</td>
      </tr>`;
    })
    .join('\n');
  return `<html><body>
    <p><strong>KMK Nomor 58/MK/EF.2/2026</strong></p>
    <p><em>Tanggal berlaku: 02 Desember 2026 - 08 Desember 2026</em></p>
    <table><tbody>${body}</tbody></table>
    <p id="ratio-100">Catatan: untuk JPY, nilai rupiah ditampilkan per 100 yen.</p>
  </body></html>`;
}
