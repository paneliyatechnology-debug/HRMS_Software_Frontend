import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeLiveDurations,
  computeRowDurationsFromSnapshot,
  createCanonicalAnchor,
  formatDurationHMS,
  shouldAcceptCanonicalSnapshot,
} from './attendanceTimer';

test('Admin and Employee display identical durations for workedSecondsAtServerTime=18280, breakSecondsAtServerTime=20 and after +60s', () => {
  const serverTime = '2026-12-30T09:09:00.000Z';
  const snapshot = {
    attendanceState: 'WORKING',
    workedSecondsAtServerTime: 18280,
    breakSecondsAtServerTime: 20,
    serverTime,
    stateVersion: 5,
  };

  const t0Perf = 10000;
  const anchor = createCanonicalAnchor(snapshot, t0Perf);
  assert.ok(anchor);

  // Initial display (0s elapsed)
  const empInitial = computeLiveDurations(anchor, t0Perf);
  const admInitial = computeRowDurationsFromSnapshot(snapshot, Date.parse(serverTime));
  assert.ok(admInitial);
  assert.equal(formatDurationHMS(empInitial.workedSeconds), '05:04:40');
  assert.equal(formatDurationHMS(empInitial.breakSeconds), '00:00:20');
  assert.equal(admInitial.workedSeconds, empInitial.workedSeconds);
  assert.equal(admInitial.breakSeconds, empInitial.breakSeconds);

  // After 60 seconds in WORKING state
  const empAfter60 = computeLiveDurations(anchor, t0Perf + 60_000);
  const admAfter60 = computeRowDurationsFromSnapshot(snapshot, Date.parse(serverTime) + 60_000);
  assert.ok(admAfter60);
  assert.equal(formatDurationHMS(empAfter60.workedSeconds), '05:05:40');
  assert.equal(formatDurationHMS(empAfter60.breakSeconds), '00:00:20');
  assert.equal(admAfter60.workedSeconds, empAfter60.workedSeconds);
  assert.equal(admAfter60.breakSeconds, empAfter60.breakSeconds);
});

test('ON_BREAK freezes working duration and increments break; CLOCKED_OUT freezes both', () => {
  const breakAnchor = createCanonicalAnchor(
    {
      attendanceState: 'ON_BREAK',
      workedSecondsAtServerTime: 14340,
      breakSecondsAtServerTime: 10,
      serverTime: '2026-12-30T08:03:10.000Z',
      stateVersion: 2,
    },
    5000,
  )!;
  const onBreak = computeLiveDurations(breakAnchor, 5000 + 35_000);
  assert.equal(onBreak.workedSeconds, 14340);
  assert.equal(onBreak.breakSeconds, 45);

  const outAnchor = createCanonicalAnchor(
    {
      attendanceState: 'CLOCKED_OUT',
      workedSecondsAtServerTime: 32400,
      breakSecondsAtServerTime: 1800,
      serverTime: '2026-12-30T13:30:00.000Z',
      stateVersion: 4,
    },
    5000,
  )!;
  const clockedOut = computeLiveDurations(outAnchor, 5000 + 120_000);
  assert.equal(clockedOut.workedSeconds, 32400);
  assert.equal(clockedOut.breakSeconds, 1800);
});

test('Equal stateVersion snapshots with newer serverTime are accepted; older ones are rejected', () => {
  const prev = { stateVersion: 5, serverTimeMs: 1_700_000_000_000 };
  assert.equal(shouldAcceptCanonicalSnapshot(prev, 5, 1_700_000_010_000), true);
  assert.equal(shouldAcceptCanonicalSnapshot(prev, 5, 1_700_000_000_000), false);
  assert.equal(shouldAcceptCanonicalSnapshot(prev, 4, 1_700_000_050_000), false);
  assert.equal(shouldAcceptCanonicalSnapshot(prev, 6, 1_700_000_001_000), true);
});
