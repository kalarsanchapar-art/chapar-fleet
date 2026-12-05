import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isValidIranianMobile,
  isValidIranianNationalId,
  normalizeIranianMobile,
  validateGuestRegistration,
} from './guest-registration-validation.mjs';

const validRequest = {
  firstName: 'علی',
  lastName: 'رضایی',
  nationalId: '1234567891',
  mobile: '09123456789',
  organization: 'شرکت نمونه',
  visitReason: 'جلسه کاری',
  hostUnit: 'واحد مالی',
  visitDate: '2099-04-20',
  visitTime: '10:30',
  notes: 'نمونه توضیح',
};

test('Iranian national ID checksum accepts valid input and rejects malformed or repeated digits', () => {
  assert.equal(isValidIranianNationalId('۱۲۳۴۵۶۷۸۹۱'), true);
  assert.equal(isValidIranianNationalId('1234567890'), false);
  assert.equal(isValidIranianNationalId('1111111111'), false);
  assert.equal(isValidIranianNationalId('12345'), false);
});

test('Iranian mobile numbers normalize Persian digits and international prefixes', () => {
  assert.equal(isValidIranianMobile('۰۹۱۲۳۴۵۶۷۸۹'), true);
  assert.equal(normalizeIranianMobile('+989123456789'), '09123456789');
  assert.equal(normalizeIranianMobile('00989123456789'), '09123456789');
  assert.equal(isValidIranianMobile('0912345'), false);
});

test('guest registration validation normalizes values and requires all mandatory fields', () => {
  const result = validateGuestRegistration({ ...validRequest, mobile: '+989123456789' });
  assert.equal(result.mobile, '09123456789');
  assert.equal(result.nationalId, '1234567891');
  assert.equal(result.firstName, 'علی');
  assert.throws(() => validateGuestRegistration({ ...validRequest, hostUnit: '' }), /شخص یا واحد/);
  assert.throws(() => validateGuestRegistration({ ...validRequest, nationalId: '1111111111' }), /کد ملی/);
  assert.throws(() => validateGuestRegistration({ ...validRequest, nationalId: 'abc1234567891' }), /کد ملی/);
  assert.throws(() => validateGuestRegistration({ ...validRequest, mobile: '09123456789abc' }), /تلفن همراه/);
});

test('guest registration rejects impossible dates, malformed times and appointments in the past', () => {
  assert.throws(() => validateGuestRegistration({ ...validRequest, visitDate: '2099-02-30' }), /تاریخ/);
  assert.throws(() => validateGuestRegistration({ ...validRequest, visitTime: '24:00' }), /ساعت/);
  assert.throws(() => validateGuestRegistration({ ...validRequest, visitDate: '2020-01-01' }), /گذشته/);
});
