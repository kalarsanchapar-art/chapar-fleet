import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectionFingerprint, normalizeCandidate, normalizePlate } from './vehicle-import.mjs';

test('normalizePlate converts Persian digits and keeps the four canonical plate segments', () => {
  assert.deepEqual(normalizePlate({ left: '۷۲', letter: 'س', right: '۵۷۷', region: '۳۰' }), {
    left: '72',
    letter: 'س',
    right: '577',
    region: '30',
  });
});

test('normalizePlate rejects incomplete or malformed plates', () => {
  assert.equal(normalizePlate({ left: '', letter: '', right: '۵۷۷', region: '۳۰' }), null);
  assert.equal(normalizePlate({ left: '۷۲', letter: '12', right: '۵۷۷', region: '۳۰' }), null);
});

test('normalizeCandidate reports invalid inspection fields instead of silently accepting them', () => {
  const candidate = normalizeCandidate({
    rowNumber: 12,
    plate: { left: '۷۲', letter: 'س', right: '۵۷۷', region: '۳۰' },
    vehicle: { driverName: 'علی رضایی', ownerName: 'چاپار', cameraAsset: 'CAM-12' },
    inspection: {
      inspectedAt: '2024-01-01T08:00:00.000Z',
      camera: 'unknown',
      gps: 'na',
      fireExtinguisher: 'ok',
      lights: 'ok',
      shift: 'X',
      recordingStart: '2023-12-31',
      recordingEnd: '2024-01-01',
    },
  }, 0);

  assert.equal(candidate.rowNumber, 12);
  assert.deepEqual(candidate.plate, { left: '72', letter: 'س', right: '577', region: '30' });
  assert.ok(candidate.inspectionErrors.some((error) => error.includes('شیفت')));
  assert.ok(candidate.inspectionErrors.some((error) => error.includes('وضعیت دوربین')));
});

test('inspection fingerprints include vehicle, timestamp, statuses, shift and recording range', () => {
  const base = {
    inspectedAt: '2024-01-01T08:00:00.000Z',
    shift: 'A',
    camera: 'ok',
    fireExtinguisher: 'faulty',
    lights: 'ok',
    recordingStart: '2023-12-31',
    recordingEnd: '2024-01-01',
  };
  assert.equal(inspectionFingerprint('vehicle-1', base), inspectionFingerprint('vehicle-1', { ...base }));
  assert.notEqual(inspectionFingerprint('vehicle-1', base), inspectionFingerprint('vehicle-2', base));
});
