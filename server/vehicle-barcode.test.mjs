import assert from 'node:assert/strict';
import test from 'node:test';
import {
  barcodePdf,
  barcodeSvg,
  code128Bars,
  generateBarcodeToken,
  isBarcodeCodeShape,
  normalizeBarcodeCode,
} from './vehicle-barcode.mjs';

test('every vehicle gets a unique, non-guessable barcode token', () => {
  const tokens = new Set();
  for (let index = 0; index < 2000; index += 1) {
    const token = generateBarcodeToken();
    assert.match(token, /^CHP[0-9A-F]{16}$/);
    assert.ok(isBarcodeCodeShape(token), `token shape rejected: ${token}`);
    tokens.add(token);
  }
  assert.equal(tokens.size, 2000, 'duplicate barcode tokens were generated');
});

test('scanned or typed codes are normalised before lookup', () => {
  assert.equal(normalizeBarcodeCode(' chp-1a2b 3c4d5e6f7a8b '), 'CHP1A2B3C4D5E6F7A8B');
  assert.equal(normalizeBarcodeCode('CHP۱۲۳۴۵۶۷۸۹۰ABCDEF'), 'CHP1234567890ABCDEF');
  assert.ok(isBarcodeCodeShape('chp1a2b3c4d5e6f7a8b'));
  assert.ok(!isBarcodeCodeShape('12 ب 345'));
  assert.ok(!isBarcodeCodeShape('CHP12'));
});

test('code 128 encoding produces a scannable pattern', () => {
  const code = 'CHP1A2B3C4D5E6F7A8B';
  const { bars, modules } = code128Bars(code);
  /* شروع + ۱۹ نویسه + جمع کنترلی = ۲۱ الگوی ۱۱ ماژولی، سپس الگوی توقف ۱۳ ماژولی */
  assert.equal(modules, 24 + 11 * (code.length + 2) + 13);
  assert.equal(bars.length, 3 * (code.length + 2) + 4);
  assert.equal(bars[0].x, 12);
  for (const bar of bars) {
    assert.ok(bar.width >= 1 && bar.width <= 4, `unexpected bar width: ${bar.width}`);
  }
});

test('barcode image and printable label are produced from the token only', () => {
  const token = 'CHP0A1B2C3D4E5F6A7B';
  const svg = barcodeSvg(token, { plateText: '۱۲ ب ۳۴۵ — ایران ۱۱' });
  assert.match(svg, /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg"/);
  assert.ok(svg.includes(token), 'barcode image is missing the code text');
  assert.ok(svg.includes('۱۲ ب ۳۴۵ — ایران ۱۱'), 'barcode image is missing the plate label');

  const pdf = barcodePdf(token);
  assert.equal(pdf.subarray(0, 8).toString('latin1'), '%PDF-1.4');
  assert.ok(pdf.toString('latin1').trimEnd().endsWith('%%EOF'));
  assert.ok(pdf.toString('latin1').includes(token), 'PDF label is missing the code text');
});

test('invalid codes are rejected instead of encoding garbage', () => {
  assert.throws(() => code128Bars(''), /شناسه بارکد خالی است/);
  assert.throws(() => code128Bars('چاپار'), /حروف و ارقام لاتین/);
});
