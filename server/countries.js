'use strict';
// ISO-3166 alpha-2 country -> ISO-4217 currency (the countries we expect most visitors from).
const map = {
  SS: 'SSP', KE: 'KES', UG: 'UGX', TZ: 'TZS', ET: 'ETB', SD: 'SDG', EG: 'EGP', SA: 'SAR', AE: 'AED', QA: 'QAR',
  KW: 'KWD', BH: 'BHD', OM: 'OMR', JO: 'JOD', LB: 'LBP', IQ: 'IQD', TR: 'TRY', US: 'USD', CA: 'CAD', GB: 'GBP',
  AU: 'AUD', NZ: 'NZD', CH: 'CHF', SE: 'SEK', NO: 'NOK', DK: 'DKK', PL: 'PLN', IN: 'INR', PK: 'PKR', BD: 'BDT',
  CN: 'CNY', JP: 'JPY', KR: 'KRW', SG: 'SGD', MY: 'MYR', ID: 'IDR', PH: 'PHP', TH: 'THB', ZA: 'ZAR', NG: 'NGN',
  GH: 'GHS', RW: 'RWF', BI: 'BIF', CD: 'CDF', SO: 'SOS', DJ: 'DJF', ER: 'ERN', ZM: 'ZMW', ZW: 'ZWL', MZ: 'MZN',
  AO: 'AOA', BR: 'BRL', MX: 'MXN', AR: 'ARS', CL: 'CLP', CO: 'COP', RU: 'RUB', UA: 'UAH', YE: 'YER', SY: 'SYP',
  LY: 'LYD', MA: 'MAD', DZ: 'DZD', TN: 'TND',
};
for (const c of 'DE FR IT ES NL BE AT IE PT FI GR LU SK SI EE LV LT CY MT HR'.split(' ')) map[c] = 'EUR';
module.exports = { currencyFor: (cc) => map[String(cc || '').toUpperCase()] || null };
