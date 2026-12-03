import test from 'node:test';
import assert from 'node:assert/strict';
import { createImportPlan, inspectionFingerprint, normalizeCandidate, normalizePlate } from './vehicle-import.mjs';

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



test('strict import normalizes start and end recording times and flags missing timestamps', () => {
  const base = {
    rowNumber: 7,
    candidateId: 'Sheet1:7:row',
    plate: { left: '72', letter: 'س', right: '577', region: '30' },
    inspection: {
      inspectedAt: '2024-01-01T08:00:00.000Z',
      camera: 'na', gps: 'na', fireExtinguisher: 'ok', lights: 'ok', shift: 'B',
      recordingStart: '2023-12-31', recordingStartTime: '08:15',
      recordingEnd: '2024-01-01', recordingEndTime: '16:45:30',
    },
  };
  const valid = normalizeCandidate(base, 0, { requireRecordingTimes: true });
  assert.equal(valid.inspection.recordingStartTime, '08:15:00');
  assert.equal(valid.inspection.recordingEndTime, '16:45:30');
  assert.equal(valid.inspectionErrors.length, 0);

  const incomplete = normalizeCandidate({
    ...base,
    inspection: { ...base.inspection, recordingStartTime: '' },
  }, 0, { requireRecordingTimes: true });
  assert.ok(incomplete.inspectionErrors.some((error) => error.includes('ساعت شروع و پایان ضبط')));
});

test('existing-only import never creates unknown vehicles and uses database driver details', () => {
  const actor = { id: 'admin-1', fullName: 'مدیر' };
  const candidate = normalizeCandidate({
    candidateId: 'Inspections:12:row',
    rowNumber: 12,
    plate: { left: '81', letter: 'ع', right: '262', region: '36' },
    vehicle: { driverName: 'راننده فایل', cameraAsset: 'FILE-CAM' },
  }, 0);
  const unknownPlan = createImportPlan([candidate], [], [], new Map(), actor, { existingVehiclesOnly: true });
  assert.equal(unknownPlan.vehicleCreates.length, 0);
  assert.equal(unknownPlan.rows[0].vehicleAction, 'unknown');
  assert.equal(unknownPlan.summary.unknownPlates, 1);

  const dbVehicle = {
    id: 'vehicle-1', plate_left: '81', plate_letter: 'ع', plate_right: '262', plate_region: '36',
    driver_name: 'راننده دیتابیس', owner_name: 'چاپار', camera_asset: 'DB-CAM', gps_asset: 'DB-GPS',
    active: 1, notes: '', archived_at: null,
  };
  const matchedPlan = createImportPlan([candidate], [dbVehicle], [], new Map(), actor, { existingVehiclesOnly: true });
  assert.equal(matchedPlan.vehicleCreates.length, 0);
  assert.equal(matchedPlan.rows[0].vehicleAction, 'existing');
  assert.equal(matchedPlan.rows[0].driverName, 'راننده دیتابیس');
  assert.equal(matchedPlan.rows[0].cameraAsset, 'DB-CAM');
  assert.equal(matchedPlan.rows[0].gpsAsset, 'DB-GPS');
});

test('inspection fingerprints distinguish recording time changes', () => {
  const base = {
    inspectedAt: '2024-01-01T08:00:00.000Z', shift: 'A', camera: 'ok', fireExtinguisher: 'ok', lights: 'ok',
    recordingStart: '2023-12-31', recordingStartTime: '08:00:00',
    recordingEnd: '2024-01-01', recordingEndTime: '16:00:00',
  };
  assert.notEqual(inspectionFingerprint('vehicle-1', base), inspectionFingerprint('vehicle-1', { ...base, recordingStartTime: '08:01:00' }));
});



test('inspection fingerprints distinguish the imported result', () => {
  const base = {
    inspectedAt: '2024-01-01T08:00:00.000Z', shift: 'A', camera: 'na', gps: 'na',
    fireExtinguisher: 'na', lights: 'na', result: 'passed',
    recordingStart: '2023-12-31', recordingStartTime: '00:00:00',
    recordingEnd: '2024-01-01', recordingEndTime: '23:59:59',
  };
  assert.notEqual(inspectionFingerprint('vehicle-1', base), inspectionFingerprint('vehicle-1', { ...base, result: 'failed' }));
});



test('new vehicle imports default owner to driver but still require camera asset number', () => {
  const actor = { id: 'admin-1', fullName: 'مدیر' };
  const base = {
    rowNumber: 4,
    plate: { left: '36', letter: 'ع', right: '262', region: '81' },
    vehicle: { driverName: 'مهدی دهقانی' },
  };
  const missingAsset = createImportPlan(
    [normalizeCandidate(base, 0)], [], [], new Map(), actor,
  );
  assert.equal(missingAsset.vehicleCreates.length, 0);
  assert.equal(missingAsset.rows[0].vehicleAction, 'blocked');
  assert.ok(missingAsset.rows[0].errors.some((error) => error.includes('شماره اموال دوربین')));

  const withAsset = createImportPlan(
    [normalizeCandidate({ ...base, vehicle: { ...base.vehicle, cameraAsset: 'CAM-81-262' } }, 0)],
    [], [], new Map(), actor,
  );
  assert.equal(withAsset.vehicleCreates.length, 1);
  assert.equal(withAsset.vehicleCreates[0].values.ownerName, 'مهدی دهقانی');
  assert.ok(withAsset.rows[0].warnings.some((warning) => warning.includes('نام راننده به‌عنوان مالک')));
});

test('inspection import preserves the source result when all equipment checks are unknown', () => {
  const actor = { id: 'admin-1', fullName: 'مدیر' };
  const candidate = normalizeCandidate({
    rowNumber: 5,
    plate: { left: '36', letter: 'ع', right: '262', region: '81' },
    vehicle: { driverName: 'مهدی دهقانی', cameraAsset: 'CAM-81-262' },
    inspection: {
      inspectedAt: '2024-11-21T08:30:00.000Z',
      camera: 'na', gps: 'na', fireExtinguisher: 'na', lights: 'na', result: 'failed', shift: 'B',
      recordingStart: '2024-10-27', recordingStartTime: '00:00:00',
      recordingEnd: '2024-11-21', recordingEndTime: '23:59:59',
    },
  }, 0);
  const plan = createImportPlan([candidate], [], [], new Map(), actor);
  assert.equal(plan.inspections.length, 1);
  assert.equal(plan.inspections[0].result, 'failed');
});
