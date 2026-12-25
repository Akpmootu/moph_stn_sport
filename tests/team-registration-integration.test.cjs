/**
 * @stn-qa — Integration tests: ระบบสมัครทีมแข่งขัน ผ่าน harness + doPost จริง
 * ขอบเขต: tests/ ตาม roles.json qa.scope
 * ข้อมูลสมมติทั้งหมด ไม่ติดต่อ Sheets/LINE/Vercel จริง
 *
 * เรียก Apps Script ผ่าน harness().api.doPost และ signed bridge
 * contract: {facultyColor, sportId, teamName, phone, players:[{name,position,jerseyNo?}], consent, requestId}
 * activate: @stn-data implement registerTeam ใน Code.gs แล้ว — ✅ ผ่านแล้ว
 */

const {asciiJson}=require('../lib/google.cjs');
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { harness } = require('./helpers/google.cjs');

// =========================================================
// ตัวช่วย: signed bridge สำหรับ actor-based requests
// =========================================================
const BRIDGE_SECRET = 'test-bridge-secret-at-least-32-characters';

function signedPost(h, method, args, actor) {
  const req = {
    method, args, actor,
    timestamp: Date.now(),
    nonce: crypto.randomBytes(24).toString('hex'),
  };
  const val = asciiJson(req);
  const sig = crypto.createHmac('sha256', BRIDGE_SECRET).update(val).digest('base64');
  return JSON.parse(h.api.doPost({ postData: { contents: JSON.stringify({ payload: val, signature: sig }) } }).value);
}

function publicPost(h, method, args = []) {
  return JSON.parse(h.api.doPost({ postData: { contents: JSON.stringify({ method, args }) } }).value);
}

// ข้อมูลสมมติ — contract ใหม่ (ไม่มี dob/idLast4)
const ACTOR_A = 'mock-actor-integ-aaaa';
const ACTOR_B = 'mock-actor-integ-bbbb';
const ACTOR_MANAGER = 'mock-actor-manager';

const MOCK_SPORT = {
  sportId: 'futsal-m-integ', sportName: 'ฟุตซอล (Integration)', type: 'ทีมชาย',
  minPlayers: 2, maxPlayers: 10, fee: 500, quota: 1, open: true,
};

const BASE_REG = {
  facultyColor: 'orange',
  sportId: 'futsal-m-integ',
  teamName: 'ทีมส้ม Integration',
  phone: '0812345678',
  players: [
    { name: 'นักกีฬา สมมติ ก', position: 'กองหน้า', age: 35 },
    { name: 'นักกีฬา สมมติ ข', position: 'กองหลัง', age: 41 },
  ],
  consent: true,
  requestId: 'integ-req-00001',
};

// =========================================================
// helper: สร้าง harness ใหม่พร้อม config และ manager สมมติ
// =========================================================
function setupHarness() {
  const h = harness();
  h.api.setupGoogleStorage();
  h.props.set('GOOGLE_BRIDGE_SECRET', BRIDGE_SECRET);
  // เพิ่ม config กีฬาสมมติ
  h.as('dh.satun@gmail.com');
  h.api.append_('CompetitionConfig', MOCK_SPORT);
  // เพิ่ม manager สมมติ
  h.api.append_('Users', {
    id: ACTOR_MANAGER, lineName: 'Manager สมมติ', picture: '',
    role: 'manager', status: 'active', created: new Date().toISOString(), updated: '',
  });
  h.as('');
  return h;
}

// =========================================================
// กลุ่ม A — getCompetitionConfig (สาธารณะ ไม่ต้อง signed)
// =========================================================

test('[INTEG-01] getCompetitionConfig คืน sports array พร้อม field ครบ', () => {
  const h = setupHarness();
  const r = publicPost(h, 'getCompetitionConfig');
  assert.ok(r.ok, `ต้อง ok:true ได้: ${JSON.stringify(r)}`);
  assert.ok(Array.isArray(r.data.sports), 'ต้องมี sports array');
  const s = r.data.sports.find(x => x.sportId === 'futsal-m-integ');
  assert.ok(s, 'ต้องพบ sport ที่เพิ่มไป');
  for (const f of ['sportId','sportName','type','minPlayers','maxPlayers','fee','quota','open']) {
    assert.ok(f in s, `sport ต้องมี field: ${f}`);
  }
  assert.ok(!('registeredCount' in s), 'ห้ามมี registeredCount');
  assert.ok(!('remaining' in s), 'ห้ามมี remaining');
});

test('[INTEG-02] getCompetitionConfig ส่ง sportId ซ้ำในชีตต้องได้ 503', () => {
  const h = setupHarness();
  // เพิ่ม sport ซ้ำ sportId เดิม
  h.as('dh.satun@gmail.com');
  h.api.append_('CompetitionConfig', { ...MOCK_SPORT });
  h.as('');
  const r = publicPost(h, 'getCompetitionConfig');
  assert.equal(r.ok, false, 'sportId ซ้ำต้องได้ ok:false');
  assert.ok(r.code === 'INVALID_CONFIG' || r.error, 'ต้องมีข้อความแจ้ง');
});

// =========================================================
// กลุ่ม B — registerTeam (signed, actor บังคับ)
// =========================================================

test('[INTEG-03] registerTeam สำเร็จ คืน id และลงทะเบียนทันทีโดยไม่ต้องรออนุมัติ', () => {
  const h = setupHarness();
  const r = signedPost(h, 'registerTeam', [BASE_REG], ACTOR_A);
  assert.equal(r.ok, true, `ต้อง ok:true ได้: ${JSON.stringify(r)}`);
  assert.ok(r.data.id, 'ต้องได้ id');
  assert.equal(r.data.status, 'approved');
});

test('[INTEG-04] registerTeam idempotent — requestId เดิม+ข้อมูลเดิม คืน id เดิม ไม่สร้างแถวใหม่', () => {
  const h = setupHarness();
  const r1 = signedPost(h, 'registerTeam', [BASE_REG], ACTOR_A);
  const r2 = signedPost(h, 'registerTeam', [BASE_REG], ACTOR_A);
  assert.equal(r1.data.id, r2.data.id, 'requestId เดิมต้องได้ id เดิม');
  // TeamRegistrations: 1 header + 1 ข้อมูล = 2
  assert.equal(h.sheets.get('TeamRegistrations').rows.length, 2,
    'ต้องมีแค่ 1 แถวข้อมูล ไม่สร้างซ้ำ');
});

test('[INTEG-05] registerTeam requestId เดิม+ข้อมูลต่าง คืน INVALID_INPUT (ห้ามบันทึกทับ)', () => {
  const h = setupHarness();
  signedPost(h, 'registerTeam', [BASE_REG], ACTOR_A);
  const tampered = { ...BASE_REG, teamName: 'ทีมแก้ไข' }; // requestId เดิม แต่ teamName ต่าง
  const r = signedPost(h, 'registerTeam', [tampered], ACTOR_A);
  assert.equal(r.ok, false);
  assert.ok(
    r.code === 'REQUEST_ID_CONFLICT' || r.code === 'INVALID_INPUT',
    `ต้องได้ REQUEST_ID_CONFLICT หรือ INVALID_INPUT ได้: ${r.code}`,
  );
});

test('[INTEG-06] registerTeam ปฏิเสธ requestId สั้นเกิน', () => {
  const h = setupHarness();
  const r = signedPost(h, 'registerTeam', [{ ...BASE_REG, requestId: 'short' }], ACTOR_A);
  assert.equal(r.ok, false);
  assert.equal(r.code, 'INVALID_INPUT');
});

test('[INTEG-07] registerTeam ปฏิเสธ consent=false', () => {
  const h = setupHarness();
  const r = signedPost(h, 'registerTeam', [{ ...BASE_REG, consent: false, requestId: 'integ-req-no-consent-01' }], ACTOR_A);
  assert.equal(r.ok, false);
  assert.equal(r.code, 'INVALID_INPUT');
});

test('[INTEG-08] registerTeam ปฏิเสธ sportId ที่ไม่มีใน CompetitionConfig', () => {
  const h = setupHarness();
  const r = signedPost(h, 'registerTeam', [{ ...BASE_REG, sportId: 'unknown-sport-99', requestId: 'integ-req-bad-sport-01' }], ACTOR_A);
  assert.equal(r.ok, false);
  assert.equal(r.code, 'INVALID_INPUT');
});

test('[INTEG-09] registerTeam ปฏิเสธ facultyColor ที่ไม่อยู่ในรายการ', () => {
  const h = setupHarness();
  const r = signedPost(h, 'registerTeam', [{ ...BASE_REG, facultyColor: 'rainbow', requestId: 'integ-req-bad-color-01' }], ACTOR_A);
  assert.equal(r.ok, false);
  assert.equal(r.code, 'INVALID_INPUT');
});

// =========================================================
// กลุ่ม C — Quota Lifecycle
// =========================================================

test('[INTEG-10] โควตาเต็ม: actor B สมัคร orange+futsal-m-integ ซ้ำต้องได้ QUOTA_FULL', () => {
  const h = setupHarness();
  signedPost(h, 'registerTeam', [BASE_REG], ACTOR_A); // A จองโควตา
  const r = signedPost(h, 'registerTeam',
    [{ ...BASE_REG, requestId: 'integ-req-quota-b-001' }], ACTOR_B);
  assert.equal(r.ok, false);
  assert.equal(r.code, 'QUOTA_FULL', `B สมัครซ้ำสีเดิมต้อง QUOTA_FULL ได้: ${r.code}`);
});

test('[INTEG-11] สีเดียวกันต่างประเภทกีฬาไม่กินโควตากัน: orange+futsal-m-integ เต็ม แต่ orange+futsal-f-integ ยังสมัครได้', () => {
  // โควตาแยกต่อ (facultyColor + sportId) — futsal-m และ futsal-f ต้องนับโควตาแยกกัน
  // ทดสอบ: สีส้มสมัคร futsal-m เต็มแล้ว แต่สีส้มยังสมัคร futsal-f (หญิง) ได้
  const h = setupHarness();

  // เพิ่ม sport ประเภทที่สองลงใน CompetitionConfig (futsal-f สำหรับทีมหญิง)
  h.as('dh.satun@gmail.com');
  h.api.append_('CompetitionConfig', {
    sportId: 'futsal-f-integ', sportName: 'ฟุตซอล (Integration)', type: 'ทีมหญิง',
    minPlayers: 2, maxPlayers: 10, fee: 500, quota: 1, open: true,
  });
  h.as('');

  // ขั้น 1: orange+futsal-m สมัครสำเร็จ (จองโควตา)
  const r1 = signedPost(h, 'registerTeam', [BASE_REG], ACTOR_A);
  assert.equal(r1.ok, true, `orange+futsal-m ต้องสมัครได้ ได้: ${JSON.stringify(r1)}`);

  // ขั้น 2: orange+futsal-m ครั้งที่สอง (QUOTA_FULL)
  const r2 = signedPost(h, 'registerTeam',
    [{ ...BASE_REG, requestId: 'integ11-orange-futsal-m-002' }], ACTOR_B);
  assert.equal(r2.ok, false, 'orange+futsal-m ครั้งที่สองต้อง fail');
  assert.equal(r2.code, 'QUOTA_FULL', `ต้อง QUOTA_FULL ได้: ${r2.code}`);

  // ขั้น 3: orange+futsal-f (สีเดียวกัน แต่ต่างประเภท) ต้องสมัครได้
  const r3 = signedPost(h, 'registerTeam', [{
    ...BASE_REG,
    sportId: 'futsal-f-integ',      // ต่างประเภท — หญิง
    teamName: 'ทีมส้มหญิง Integration',
    requestId: 'integ11-orange-futsal-f-001',
  }], ACTOR_A);
  assert.equal(r3.ok, true,
    `orange+futsal-f (ต่างประเภท) ต้องสมัครได้แม้ futsal-m เต็มแล้ว ได้: ${JSON.stringify(r3)}`);
});

test('[INTEG-12] rejected คืนโควตา: หลัง A ถูก reject แล้ว B สมัครสีเดิมได้', () => {
  const h = setupHarness();
  const r1 = signedPost(h, 'registerTeam', [BASE_REG], ACTOR_A);
  // manager reject A
  signedPost(h, 'updateRegistrationStatus', [{ id: r1.data.id, status: 'rejected' }], ACTOR_MANAGER);
  // B สมัคร
  const r2 = signedPost(h, 'registerTeam',
    [{ ...BASE_REG, requestId: 'integ-req-after-reject-001' }], ACTOR_B);
  assert.equal(r2.ok, true, `หลัง rejected ต้องสมัครได้ ได้: ${JSON.stringify(r2)}`);
});

test('[INTEG-13] approve A ย้อนหลังต้องถูกปฏิเสธเพราะ B กำลัง pending', () => {
  const h = setupHarness();
  const r1 = signedPost(h, 'registerTeam', [BASE_REG], ACTOR_A);
  signedPost(h, 'updateRegistrationStatus', [{ id: r1.data.id, status: 'rejected' }], ACTOR_MANAGER);
  const r2 = signedPost(h, 'registerTeam',
    [{ ...BASE_REG, requestId: 'integ-req-b-pending-001' }], ACTOR_B);
  assert.equal(r2.ok, true);
  // พยายาม approve A ย้อนหลัง
  const r3 = signedPost(h, 'updateRegistrationStatus',
    [{ id: r1.data.id, status: 'approved' }], ACTOR_MANAGER);
  assert.equal(r3.ok, false,
    `approve A ย้อนหลังต้องถูกปฏิเสธ ได้: ${JSON.stringify(r3)}`);
  assert.ok(
    r3.code === 'QUOTA_FULL' || r3.code === 'FORBIDDEN',
    `ต้องได้ QUOTA_FULL หรือ FORBIDDEN ได้: ${r3.code}`,
  );
});

test('[INTEG-14] B เปลี่ยน pending → approved ได้ โดยไม่นับโควตาซ้ำ', () => {
  const h = setupHarness();
  const r1 = signedPost(h, 'registerTeam', [BASE_REG], ACTOR_A);
  const r2 = signedPost(h, 'updateRegistrationStatus',
    [{ id: r1.data.id, status: 'approved' }], ACTOR_MANAGER);
  assert.equal(r2.ok, true, `approved ต้องสำเร็จ ได้: ${JSON.stringify(r2)}`);
  // approve ซ้ำ (idempotent) ต้องไม่ error
  const r3 = signedPost(h, 'updateRegistrationStatus',
    [{ id: r1.data.id, status: 'approved' }], ACTOR_MANAGER);
  assert.ok(r3.ok || r3.code === 'QUOTA_FULL',
    'approve ซ้ำต้อง ok หรือ QUOTA_FULL ไม่ใช่ crash');
});

// =========================================================
// กลุ่ม D — getMyRegistrations / getRegisteredTeams (PII guard)
// =========================================================

test('[INTEG-15] getMyRegistrations คืนเฉพาะใบของ actor และไม่เปิดเผย PII', () => {
  const h = setupHarness();
  signedPost(h, 'registerTeam', [BASE_REG], ACTOR_A);
  signedPost(h, 'registerTeam',
    [{ ...BASE_REG, facultyColor: 'red', requestId: 'integ-req-b-own-001' }], ACTOR_B);

  const rA = signedPost(h, 'getMyRegistrations', [], ACTOR_A);
  const rB = signedPost(h, 'getMyRegistrations', [], ACTOR_B);
  assert.equal(rA.ok, true);
  assert.equal(rA.data.teams.length, 1, 'A ต้องเห็นแค่ 1 ใบ');
  assert.equal(rB.data.teams.length, 1, 'B ต้องเห็นแค่ 1 ใบ');
  // ห้ามมี PII
  for (const team of [...rA.data.teams, ...rB.data.teams]) {
    assert.ok(!('players' in team), 'ห้ามส่งรายชื่อนักกีฬา');
    assert.ok(!('phone' in team), 'ห้ามเปิดเผย phone');
    assert.ok(!('actor' in team), 'ห้ามเปิดเผย actor');
  }
  // ต้องมี field สาธารณะ
  assert.ok('teamName' in rA.data.teams[0]);
  assert.ok('facultyColor' in rA.data.teams[0]);
  assert.ok('sportId' in rA.data.teams[0]);
  assert.ok('status' in rA.data.teams[0]);
  assert.ok('id' in rA.data.teams[0], 'getMyRegistrations ต้องมี id');
});

test('[INTEG-16] getRegisteredTeams คืนทุกทีมพร้อมชื่อผู้แข่งขัน แต่ไม่มีเบอร์โทรหรือ actor', () => {
  const h = setupHarness();
  signedPost(h, 'registerTeam', [BASE_REG], ACTOR_A);
  signedPost(h, 'registerTeam',
    [{ ...BASE_REG, facultyColor: 'red', requestId: 'integ-req-public-b-001' }], ACTOR_B);

  const r = publicPost(h, 'getRegisteredTeams');
  assert.equal(r.ok, true);
  assert.ok(Array.isArray(r.data.teams));
  assert.equal(r.data.teams.length, 2, 'ต้องเห็นทั้ง 2 ทีม');
  for (const team of r.data.teams) {
    assert.deepEqual(Object.keys(team).sort(), ['facultyColor', 'id', 'players', 'sportId', 'status', 'teamName', 'updated']);
    assert.ok(team.players.length && team.players.every(p => Object.keys(p).join() === 'name,age'), 'ส่งเฉพาะชื่อกับอายุ');
  }
});

// =========================================================
// กลุ่ม E — Regression: ระบบเดิมยังทำงานได้
// =========================================================

test('[INTEG-17] [Regression] registerParticipant เดิมยังทำงานได้หลังเพิ่ม registerTeam', () => {
  const h = setupHarness();
  h.as('');
  const r = h.api.registerParticipant({
    sport: 'futsal', type: 'ทีม', agency: 'สสจ. (สมมติ)',
    name: 'ผู้สมัคร สมมติ', phone: '0812345678', team: 'ทีม 1',
    email: '', note: '', consent: true,
  });
  assert.ok(r.id, 'registerParticipant ต้องได้ id');
  // ตรวจว่า CoordinatorLog ไม่กระทบ
  const coordRows = h.sheets.get('CoordinatorLog').rows;
  assert.equal(coordRows.length, 1, 'CoordinatorLog ต้องมีแค่ header ไม่มีข้อมูลจาก registerTeam');
});

test('[INTEG-18] [Regression] TeamRegistrations แยกชีตจาก CoordinatorLog และ Registrations', () => {
  const h = setupHarness();
  signedPost(h, 'registerTeam', [BASE_REG], ACTOR_A);
  h.as('');
  h.api.registerParticipant({
    sport: 'futsal', type: 'ทีม', agency: 'สสจ. (สมมติ)',
    name: 'ผู้สมัคร สมมติ', phone: '0812345678', team: 'ทีม 1',
    email: '', note: '', consent: true,
  });
  // TeamRegistrations มี 1 ทีม
  assert.equal(h.sheets.get('TeamRegistrations').rows.length, 2, '1 header + 1 ข้อมูล');
  // Registrations มี 1 ผู้สมัครเดิม
  assert.equal(h.sheets.get('Registrations').rows.length, 2, '1 header + 1 ข้อมูล');
  // CoordinatorLog ยังว่าง
  assert.equal(h.sheets.get('CoordinatorLog').rows.length, 1, 'มีแค่ header');
});
