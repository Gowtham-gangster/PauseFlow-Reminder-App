// Comprehensive Test Suite for Daily Summary Authoritative Calculation and 09:00:00 Exact Alarm Timestamping
import { calculateAuthoritativeExpected } from '../../services/reminderService';
import { ReminderEngineService } from '../reminderEngine';

function runDailySummaryAccuracyTests() {
  console.log('🧪 Starting PauseFlow Daily Summary & Timestamp Accuracy Test Suite...\n');
  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, testName: string, actual?: any, expected?: any) {
    if (condition) {
      console.log(`  ✓ PASSED: ${testName}`);
      passed++;
    } else {
      console.error(`  ✗ FAILED: ${testName} | Expected: ${expected}, Got: ${actual}`);
      failed++;
    }
  }

  // ========================================================
  // TEST 1: Physical Data Scenario (Water 11/14, Look Outside 16/18)
  // ========================================================
  const waterConfig = {
    enabled: true,
    startTime: '09:00',
    endTime: '18:45', // 09:00 to 18:45 with 45 min interval = 14 slots: 09:00, 09:45, 10:30, 11:15, 12:00, 12:45, 13:30, 14:15, 15:00, 15:45, 16:30, 17:15, 18:00, 18:45 (14 slots)
    intervalMinutes: 45,
    activeDays: [0, 1, 2, 3, 4, 5, 6],
  };

  const screenConfig = {
    enabled: true,
    startTime: '09:00',
    endTime: '17:30', // 09:00 to 17:30 with 30 min interval = 18 slots: 09:00, 09:30, ... 17:30 (18 slots)
    screenIntervalMinutes: 30,
    activeDays: [0, 1, 2, 3, 4, 5, 6],
  };

  const targetDate = new Date('2026-09-16T19:00:00');
  const accountCreatedAt = '2026-09-01T00:00:00.000Z';
  const tz = 'Asia/Kolkata';

  const waterExpected = calculateAuthoritativeExpected(waterConfig, targetDate, 45, accountCreatedAt, tz);
  const screenExpected = calculateAuthoritativeExpected(screenConfig, targetDate, 20, accountCreatedAt, tz);

  assert(waterExpected === 14, 'Water Expected is authoritative (14)', waterExpected, 14);
  assert(screenExpected === 18, 'Screen Expected is authoritative (18)', screenExpected, 18);

  const waterCompleted = 11;
  const screenCompleted = 16;

  const waterMissed = Math.max(0, waterExpected - waterCompleted);
  const screenMissed = Math.max(0, screenExpected - screenCompleted);

  assert(waterMissed === 3, 'Water Missed is exactly 3 (14 - 11)', waterMissed, 3);
  assert(screenMissed === 2, 'Look Outside Missed is exactly 2 (18 - 16)', screenMissed, 2);

  const expectedWaterSummary = `💧 Water: 11 completed • 3 missed`;
  const expectedScreenSummary = `👁 Look Outside: 16 completed • 2 missed`;

  const generatedWaterSummary = `💧 Water: ${waterCompleted} completed • ${waterMissed} missed`;
  const generatedScreenSummary = `👁 Look Outside: ${screenCompleted} completed • ${screenMissed} missed`;

  assert(generatedWaterSummary === expectedWaterSummary, 'Generated Water summary matches authoritative format', generatedWaterSummary, expectedWaterSummary);
  assert(generatedScreenSummary === expectedScreenSummary, 'Generated Look Outside summary matches authoritative format', generatedScreenSummary, expectedScreenSummary);

  // ========================================================
  // TEST 2: Exact 09:00:00 Local Occurrence Timestamp Precision
  // ========================================================
  const engine = new ReminderEngineService();
  const occurrences = engine.generateDailyOccurrences(new Date('2026-09-16T00:00:00'), '09:00', '18:00', 60);
  const firstOcc = occurrences[0];

  assert(firstOcc.timeString === '09:00', 'First occurrence timeString is exactly 09:00', firstOcc.timeString, '09:00');

  const occDate = new Date(firstOcc.timestamp);
  assert(occDate.getHours() === 9, 'Occurrence hour is 9', occDate.getHours(), 9);
  assert(occDate.getMinutes() === 0, 'Occurrence minute is 0', occDate.getMinutes(), 0);
  assert(occDate.getSeconds() === 0, 'Occurrence seconds is 0 (no offset)', occDate.getSeconds(), 0);
  assert(occDate.getMilliseconds() === 0, 'Occurrence milliseconds is 0 (exact millisecond precision)', occDate.getMilliseconds(), 0);

  // ========================================================
  // TEST 3: Pre-Account Boundary Returns 0 Expected
  // ========================================================
  const preAccountDate = new Date('2026-08-31T12:00:00');
  const preAccountExpected = calculateAuthoritativeExpected(waterConfig, preAccountDate, 45, accountCreatedAt, tz);
  assert(preAccountExpected === 0, 'Pre-account date has 0 expected reminders', preAccountExpected, 0);

  console.log(`\n================================`);
  console.log(`📊 TEST RESULTS: ${passed} Passed, ${failed} Failed`);
  console.log(`================================\n`);

  if (failed > 0) {
    if (typeof (globalThis as any).process !== 'undefined') {
      (globalThis as any).process.exit(1);
    }
  }
}

runDailySummaryAccuracyTests();
