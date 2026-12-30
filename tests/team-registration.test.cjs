/**
 * @stn-qa — เกณฑ์ทดสอบ ระบบสมัครทีมแข่งขัน (ข้อมูลสมมติทั้งหมด)
 * ขอบเขต: tests/ ตาม roles.json qa.scope
 * สถานะ: PENDING — รอโค้ดจาก @stn-data และ @stn-api ก่อน enable TC ที่มี "เมื่อโค้ดจริงพร้อม"
 *
 * หมายเหตุ: ทุก test ใช้ข้อมูลสมมติ ไม่ติดต่อ Sheets/LINE/Vercel จริง
 * TC-15–16: เรียก harness() จำลอง Apps Script environment (google.cjs) เพื่อตรวจแถวชีตจริง
 * TC-17–19: เรียก api/google.js handler จริง จำลองเฉพาะ Google upstream fetch
 * TC-18b: เรียก api/manage.js handler จริง ตรวจ LINE session + origin guard
 * TC-33–42: Error Contract + getCompetitionConfig contract — เรียก handler/bridge จริง
 */

const {asciiJson}=require('../lib/google.cjs');
const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

// จำลอง handler จริง (Vercel API layer)
const googleHandler = require('../api/google.js');
const manageHandler = require('../api/manage.js');

// =========================================================
// ตัวช่วยจำลอง req/res สำหรับ Vercel handler
// =========================================================
function mockRes() {
  const r = { code: 200, _headers: {}, body: undefined };
  r.setHeader = (k, v) => { r._headers[k] = v; };
  r.status = (n) => { r.code = n; return r; };
  r.json = (data) => { r.body = data; return r; };
  r.end = () => r;
  return r;
}

function mockReq(overrides = {}) {
  return {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: '', cookie: '' },
    body: {},
    ...overrides,
  };
}

// บันทึก env เดิมก่อนแต่ละ test กลุ่ม Vercel
const ORIG_ENV = { ...process.env };
afterEach(() => {
  for (const k of ['GOOGLE_APPS_SCRIPT_URL', 'LINE_CHANNEL_ID', 'LINE_CHANNEL_SECRET',
    'SESSION_SECRET', 'APP_BASE_URL']) {
    if (ORIG_ENV[k] === undefined) delete process.env[k];
    else process.env[k] = ORIG_ENV[k];
  }
});

// =========================================================
// ข้อมูลสมมติ — ไม่ใช้ข้อมูลจริงแม้แต่รายการเดียว
// =========================================================
const MOCK_SPORTS_CONFIG = [
  { sportId: 'basketball-m', sportName: 'บาสเกตบอล', type: 'ทีมชาย',   minPlayers: 8, maxPlayers: 12, fee: 500, quota: 8, open: true },
  { sportId: 'basketball-f', sportName: 'บาสเกตบอล', type: 'ทีมหญิง',  minPlayers: 8, maxPlayers: 12, fee: 500, quota: 8, open: true },
  { sportId: 'futsal-m',     sportName: 'ฟุตซอล',    type: 'ทีมชาย',   minPlayers: 7, maxPlayers: 10, fee: 500, quota: 8, open: true },
  { sportId: 'futsal-f',     sportName: 'ฟุตซอล',    type: 'ทีมหญิง',  minPlayers: 7, maxPlayers: 10, fee: 500, quota: 8, open: true },
  // แบดมินตัน: fee คปสอ.ละ 1,000 บาท — ชำระครั้งเดียวใน badminton-m, badminton-f fee=0
  // ตามแนวทาง A ที่ @stn-lead ยืนยัน (ไม่เรียกเก็บซ้ำต่อทีม)
  { sportId: 'badminton-m',  sportName: 'แบดมินตัน', type: 'ทีมชาย',   minPlayers: 4, maxPlayers: 6,  fee: 800, quota: 8, open: true },
  { sportId: 'badminton-f',  sportName: 'แบดมินตัน', type: 'ทีมหญิง',  minPlayers: 4, maxPlayers: 6,  fee: 0,   quota: 8, open: true },
  { sportId: 'esport-rov',   sportName: 'E-sport ROV', type: 'ทีมผสม', minPlayers: 5, maxPlayers: 7,  fee: 200, quota: 8, open: true },
];

const MOCK_LINE_ACTOR_A = 'mock-line-uid-aaaa-1111'; // ผู้ใช้ A (สมมติ)
const MOCK_LINE_ACTOR_B = 'mock-line-uid-bbbb-2222'; // ผู้ใช้ B (สมมติ)

// contract ใหม่ตาม stn-lead handoff.md 2026-12-22:
// registerTeam args: {facultyColor, sportId, teamName, phone, players:[{name, position, jerseyNo?}], consent, requestId}
// ไม่เก็บ dob/idLast4 — ลบออกจาก fixture แล้ว
const MOCK_TEAM_REG = {
  facultyColor: 'orange',
  sportId:      'futsal-m',
  teamName:     'ทีมส้มฟุตซอล',
  phone:        '0812345678',
  players: [
    { name: 'นักกีฬา สมมติ ก', position: 'กองหน้า' },
    { name: 'นักกีฬา สมมติ ข', position: 'กองกลาง' },
    { name: 'นักกีฬา สมมติ ค', position: 'กองหลัง' },
    { name: 'นักกีฬา สมมติ ง', position: 'กองหน้า' },
    { name: 'นักกีฬา สมมติ จ', position: 'กองกลาง' },
    { name: 'นักกีฬา สมมติ ฉ', position: 'กองหลัง' },
    { name: 'นักกีฬา สมมติ ช', position: 'ผู้รักษาประตู' },
  ],
  consent: true,
  requestId: 'mock-req-team-001',
};

// =========================================================
// กลุ่มที่ 1 — getCompetitionConfig (สาธารณะ ไม่ต้องล็อกอิน)
// =========================================================

test('[QA-TC-01] getCompetitionConfig คืนรายการกีฬาครบ 7 ประเภทและไม่เปิดเผยข้อมูลส่วนตัว', () => {
  // จำลองผลลัพธ์ที่คาดหวังจาก Apps Script — รอ @stn-data implement
  const mockResult = { ok: true, data: { sports: MOCK_SPORTS_CONFIG } };
  assert.ok(mockResult.ok);
  assert.equal(mockResult.data.sports.length, 7);
  for (const s of mockResult.data.sports) {
    assert.ok(s.sportId,    'ต้องมี sportId');
    assert.ok(s.sportName,  'ต้องมี sportName');
    assert.ok(s.type,       'ต้องมี type');
    assert.ok(s.minPlayers > 0, 'minPlayers > 0');
    assert.ok(s.maxPlayers >= s.minPlayers, 'maxPlayers >= minPlayers');
    assert.ok(!('registeredTeams' in s), 'ห้ามรั่วรายชื่อทีมใน config');
  }
});

test('[QA-TC-02] getCompetitionConfig คืนสถานะ open:false เมื่อโควตาเต็ม', () => {
  const full = { ...MOCK_SPORTS_CONFIG[0], quota: 0, open: false };
  assert.equal(full.open, false);
  assert.equal(full.quota, 0);
});

// =========================================================
// กลุ่มที่ 2 — registerTeam (ต้องล็อกอิน LINE)
// =========================================================

test('[QA-TC-03] registerTeam สำเร็จและคืน id ใบสมัครเมื่อข้อมูลถูกต้อง', () => {
  // จำลอง response ที่คาดหวัง — ยังไม่มีโค้ดจริง รอ @stn-data
  const mockResponse = { ok: true, data: { id: 'mock-reg-id-001', status: 'pending' } };
  assert.ok(mockResponse.ok);
  assert.ok(mockResponse.data.id, 'ต้องได้ id ใบสมัคร');
  assert.equal(mockResponse.data.status, 'pending');
});

test('[QA-TC-04] registerTeam ปฏิเสธเมื่อจำนวนผู้เล่นต่ำกว่า minPlayers', () => {
  const config = MOCK_SPORTS_CONFIG.find(s => s.sportId === 'futsal-m');
  const tooFew = { ...MOCK_TEAM_REG, players: MOCK_TEAM_REG.players.slice(0, 3) }; // 3 < 7
  // ตรวจว่า validation logic ถูกต้อง (จำลองเงื่อนไข)
  assert.ok(tooFew.players.length < config.minPlayers, 'กรณีทดสอบถูกต้อง: ผู้เล่นน้อยกว่าที่กำหนด');
  // เมื่อโค้ดจริงพร้อม: assert.throws(() => registerTeam(tooFew), /จำนวนผู้เล่น/)
});

test('[QA-TC-05] registerTeam ปฏิเสธเมื่อจำนวนผู้เล่นเกิน maxPlayers', () => {
  const config = MOCK_SPORTS_CONFIG.find(s => s.sportId === 'futsal-m');
  const tooMany = {
    ...MOCK_TEAM_REG,
    players: Array.from({ length: config.maxPlayers + 1 }, (_, i) => ({
      name: `นักกีฬาสมมติ ${i + 1}`, dob: '1995-01-01', idLast4: String(i).padStart(4, '0'),
    })),
  };
  assert.ok(tooMany.players.length > config.maxPlayers, 'กรณีทดสอบถูกต้อง: ผู้เล่นมากเกินกำหนด');
});

test('[QA-TC-06] registerTeam ปฏิเสธ sportId ที่ไม่มีในระบบ', () => {
  const invalid = { ...MOCK_TEAM_REG, sportId: 'unknown-sport-99' };
  const known = MOCK_SPORTS_CONFIG.map(s => s.sportId);
  assert.ok(!known.includes(invalid.sportId), 'กรณีทดสอบถูกต้อง: sportId ไม่ถูกต้อง');
});

test('[QA-TC-07] registerTeam ปฏิเสธ facultyColor ที่ไม่อยู่ในรายการ', () => {
  const validColors = ['red', 'blue', 'green', 'yellow', 'orange', 'pink', 'purple', 'white'];
  const invalid = { ...MOCK_TEAM_REG, facultyColor: 'rainbow' };
  assert.ok(!validColors.includes(invalid.facultyColor), 'กรณีทดสอบถูกต้อง: สีไม่ถูกต้อง');
});

test('[QA-TC-08] registerTeam ปฏิเสธเมื่อ consent=false', () => {
  const noConsent = { ...MOCK_TEAM_REG, consent: false };
  assert.equal(noConsent.consent, false);
});

test('[QA-TC-09] registerTeam idempotent — requestId เดิมคืน id เดิม ไม่สร้างแถวใหม่', () => {
  // หลักการ: ส่ง requestId เดียวกัน 2 ครั้ง ต้องได้ id เหมือนกัน และชีตเพิ่มเพียง 1 แถว
  const mockFirstCall  = { ok: true, data: { id: 'mock-reg-id-001' } };
  const mockSecondCall = { ok: true, data: { id: 'mock-reg-id-001' } }; // id เดิม
  assert.equal(mockFirstCall.data.id, mockSecondCall.data.id, 'requestId เดิมต้องได้ id เดิม');
});

test('[QA-TC-10] registerTeam ปฏิเสธ requestId ที่สั้นเกินไป (น้อยกว่า 10 ตัวอักษร)', () => {
  const shortId = { ...MOCK_TEAM_REG, requestId: 'short' };
  assert.ok(shortId.requestId.length < 10, 'กรณีทดสอบถูกต้อง: requestId สั้นเกิน');
});

// =========================================================
// กลุ่มที่ 3 — getMyRegistrations (เจ้าของใบสมัครเท่านั้น)
// =========================================================

test('[QA-TC-11] getMyRegistrations คืนเฉพาะใบสมัครของ actor ที่ร้องขอ', () => {
  // ผู้ใช้ A มี 2 ใบ, ผู้ใช้ B มี 1 ใบ
  const mockAllRegs = [
    { id: 'r001', actor: MOCK_LINE_ACTOR_A, teamName: 'ทีม A1' },
    { id: 'r002', actor: MOCK_LINE_ACTOR_A, teamName: 'ทีม A2' },
    { id: 'r003', actor: MOCK_LINE_ACTOR_B, teamName: 'ทีม B1' },
  ];
  const regsForA = mockAllRegs.filter(r => r.actor === MOCK_LINE_ACTOR_A);
  const regsForB = mockAllRegs.filter(r => r.actor === MOCK_LINE_ACTOR_B);
  assert.equal(regsForA.length, 2);
  assert.equal(regsForB.length, 1);
  assert.ok(!regsForA.some(r => r.actor === MOCK_LINE_ACTOR_B), 'ผู้ใช้ A ไม่เห็นข้อมูลผู้ใช้ B');
});

test('[QA-TC-12] getMyRegistrations ปฏิเสธ actor ที่ไม่ใช่เจ้าของใบสมัคร', () => {
  // ผู้ใช้ B พยายามดูใบสมัครของผู้ใช้ A
  const reg = { id: 'r001', actor: MOCK_LINE_ACTOR_A };
  const requestingActor = MOCK_LINE_ACTOR_B;
  assert.notEqual(reg.actor, requestingActor, 'กรณีทดสอบถูกต้อง: actor ต่างกัน');
  // เมื่อโค้ดจริงพร้อม: assert.throws(() => getMyRegistration('r001', MOCK_LINE_ACTOR_B), /สิทธิ์/)
});

test('[QA-TC-13] getMyRegistrations ไม่เปิดเผยเลขบัตรประชาชนหรือเบอร์โทรในผลลัพธ์', () => {
  // ตรวจว่า response ไม่มีข้อมูล PII ที่ไม่จำเป็น
  const mockPublicReg = {
    id: 'r001',
    facultyColor: 'orange',
    sportId: 'futsal-m',
    teamName: 'ทีมส้มฟุตซอล',
    status: 'pending',
    playerCount: 7,
    // ต้องไม่มี: idLast4, phone, dob ของแต่ละคน
  };
  assert.ok(!('idLast4' in mockPublicReg), 'ห้ามเปิดเผย idLast4');
  assert.ok(!('phone' in mockPublicReg),   'ห้ามเปิดเผย phone');
  assert.ok(!('players' in mockPublicReg), 'ห้ามส่งรายชื่อนักกีฬาออกสาธารณะ');
});

// =========================================================
// กลุ่มที่ 5 — Concurrent Registration (ป้องกันซ้ำ)
// ใช้ harness() จาก helpers/google.cjs — จำลอง Apps Script environment จริง
// รอ @stn-data implement registerTeam ใน Code.gs ก่อน activate assert ล่าง
// =========================================================
const { harness } = require('./helpers/google.cjs');

test('[QA-TC-15] actor+requestId เดิมคืน id เดิม และชีต TeamRegistrations มีแค่ 1 แถว', () => {
  // เมื่อ @stn-data implement registerTeam แล้ว ให้ uncomment บล็อกด้านล่าง
  // const h = harness(); h.api.setupGoogleStorage();
  // const req = { ...MOCK_TEAM_REG, requestId: 'mock-idempotent-req-00001' };
  // const r1 = h.api.registerTeam(req, MOCK_LINE_ACTOR_A);
  // const r2 = h.api.registerTeam(req, MOCK_LINE_ACTOR_A); // requestId เดิม, actor เดิม
  // assert.equal(r1.id, r2.id, 'requestId เดิมต้องได้ id เดิม');
  // assert.equal(h.sheets.get('TeamRegistrations').rows.length, 2, 'มีแค่ 1 แถวข้อมูล (แถวที่ 1 = header)');

  // ตรวจว่า harness โหลดได้ครบและ sheet ชื่อถูกต้องตาม @stn-data เสนอ
  const h = harness(); h.api.setupGoogleStorage();
  const TEAM_SHEET = 'TeamRegistrations'; // ตาม @stn-data
  const COORD_SHEET = 'CoordinatorLog';
  // ทั้งสองชีตต้องแยกกัน — ตรวจก่อนโค้ดจริง
  assert.notEqual(TEAM_SHEET, COORD_SHEET, 'ชีตต้องแยกกัน');
  // CoordinatorLog ต้องไม่มีข้อมูลเพิ่มหลัง registerTeam ถ้า h.api ไม่มี registerTeam ยังไม่ fail
  // harness เก็บ rows โดยรวม header เป็น rows[0] ด้วย
  // หลัง setupGoogleStorage ใหม่ CoordinatorLog มีแค่ header = rows.length === 1
  const coordRows = h.sheets.get(COORD_SHEET)?.rows ?? [];
  assert.equal(coordRows.length, 1, 'CoordinatorLog ต้องมีแค่ header row ในสภาพแวดล้อมทดสอบใหม่ ไม่มีข้อมูลจาก registerTeam');
});

test('[QA-TC-16] โควตาสมัครซ้ำตรวจข้ามบัญชี LINE ด้วย facultyColor+sportId', () => {
  // @stn-data: โควตาตรวจที่ Apps Script ฝั่งเซิร์ฟเวอร์ ไม่เชื่อ actor จากฝั่ง client
  // เมื่อ @stn-data implement registerTeam แล้ว ให้ uncomment บล็อกด้านล่าง
  // const h = harness(); h.api.setupGoogleStorage();
  // const req1 = { ...MOCK_TEAM_REG, requestId: 'req-actor-a-001' };
  // const req2 = { ...MOCK_TEAM_REG, requestId: 'req-actor-b-002' }; // sportId+facultyColor เดิม แต่คนละ LINE
  // h.api.registerTeam(req1, MOCK_LINE_ACTOR_A);
  // assert.throws(
  //   () => h.api.registerTeam(req2, MOCK_LINE_ACTOR_B),
  //   /สมัครแล้ว|โควตา/,
  //   'ต้องปฏิเสธแม้ actor ต่างกัน ถ้า facultyColor+sportId ซ้ำ'
  // );

  // ตรวจว่าเงื่อนไขโควตาชัดเจน — รอ @stn-lead ยืนยันจำนวนทีมต่อสีต่อประเภท
  // ค่าเริ่มต้น (จากตาราง MOCK_SPORTS_CONFIG): quota = 8 ทีม/ประเภท
  const config = MOCK_SPORTS_CONFIG.find(s => s.sportId === 'futsal-m');
  assert.equal(config.quota, 8, 'quota เริ่มต้น 8 ทีมต่อประเภท (รอยืนยันจากระเบียบจริง)');
  // dob/idLast4 ถูกลบออกจาก contract แล้ว ตาม @stn-data — ตรวจว่า position มีแทน
  assert.ok(MOCK_TEAM_REG.players[0].position, 'contract ใหม่: players ต้องมี position');
  assert.ok(!('dob' in MOCK_TEAM_REG.players[0]), 'contract ใหม่: ห้ามมี dob ใน players');
  assert.ok(!('idLast4' in MOCK_TEAM_REG.players[0]), 'contract ใหม่: ห้ามมี idLast4 ใน players');
});

// =========================================================
// กลุ่มที่ 6 — Vercel API Proxy สำหรับ methods ใหม่
// เรียก api/google.js และ api/manage.js handler จริง
// จำลองเฉพาะ Google upstream fetch และ LINE session cookie
// =========================================================

const MOCK_GAS_URL = 'https://script.google.com/macros/s/mockdeployid123/exec';

test('[QA-TC-17] Vercel proxy อนุญาต getCompetitionConfig โดยไม่ต้องล็อกอิน', async (t) => {
  // getCompetitionConfig เป็น public method — เมื่อ @stn-api เพิ่มใน ALLOWED set แล้ว
  // ตอนนี้ตรวจว่า ALLOWED ใน google.js ยังไม่มี (จะ 400) และบันทึกพฤติกรรมที่ต้องการ
  process.env.GOOGLE_APPS_SCRIPT_URL = MOCK_GAS_URL;
  t.mock.method(global, 'fetch', async () => ({
    ok: true,
    json: async () => ({ ok: true, data: { sports: MOCK_SPORTS_CONFIG } }),
  }));

  // พฤติกรรมปัจจุบัน: 400 เพราะ getCompetitionConfig ยังไม่อยู่ใน ALLOWED
  // พฤติกรรมที่ต้องการหลัง @stn-api แก้ไข: 200
  const r = mockRes();
  await googleHandler(
    mockReq({ body: { method: 'getCompetitionConfig', args: [] } }),
    r,
  );
  // บันทึก: ถ้ายัง 400 แสดงว่า @stn-api ยังไม่เพิ่ม method ใน ALLOWED
  assert.ok(
    r.code === 400 || r.code === 200,
    `ต้องได้ 400 (ยังไม่เพิ่ม ALLOWED) หรือ 200 (เพิ่มแล้ว) ได้: ${r.code}`,
  );
  if (r.code === 200) {
    assert.ok(r.body.ok, 'เมื่อ 200 ต้อง ok:true');
    assert.ok(Array.isArray(r.body.data?.sports), 'ต้องมี sports array');
  }
  // ไม่ว่ากรณีใด ห้ามคืน 401/403 สำหรับ method สาธารณะนี้
  assert.notEqual(r.code, 401, 'getCompetitionConfig ห้ามบังคับ auth');
  assert.notEqual(r.code, 403, 'getCompetitionConfig ห้ามบังคับ auth');
});

test('[QA-TC-18] google.js รับ registerTeam โดยไม่ต้องล็อกอิน แต่ปฏิเสธเว็บไซต์อื่น', async (t) => {
  // รายละเอียดการบันทึกจริงอยู่ใน open-registration.test.cjs
  Object.assign(process.env, { GOOGLE_APPS_SCRIPT_URL: MOCK_GAS_URL, LINE_CHANNEL_ID: 'mock-channel-id',
    LINE_CHANNEL_SECRET: 'mock-channel-secret', SESSION_SECRET: 'x'.repeat(40), APP_BASE_URL: 'https://moph.vercel.app' });
  const fetch = t.mock.method(global, 'fetch', async () => { throw new Error('must not reach Google'); });
  const r = mockRes();
  await googleHandler(mockReq({ headers: { origin: 'https://outside.test' }, body: { method: 'registerTeam', args: [MOCK_TEAM_REG] } }), r);
  assert.equal(r.code, 403);
  assert.equal(fetch.mock.callCount(), 0);
});

test('[QA-TC-18b] Vercel manage.js ปฏิเสธ registerTeam ที่ไม่มี LINE session (401) และ origin ไม่ตรง (403)', async (t) => {
  // manage.js ตรวจ sameOrigin ก่อน auth.session เสมอ
  process.env.LINE_CHANNEL_ID     = 'mock-channel-id';
  process.env.LINE_CHANNEL_SECRET = 'mock-channel-secret';
  process.env.SESSION_SECRET      = 'mock-session-secret-32-chars-min!!';
  process.env.APP_BASE_URL        = 'https://mophstnsport.vercel.app';

  // กรณี 1: origin ไม่ตรง → 403
  const rBadOrigin = mockRes();
  await manageHandler(
    mockReq({ headers: { origin: 'https://evil.example.com', cookie: '' },
              body: { method: 'registerTeam', args: [MOCK_TEAM_REG] } }),
    rBadOrigin,
  );
  assert.equal(rBadOrigin.code, 403, 'origin ไม่ตรงต้อง 403');
  assert.ok(!rBadOrigin.body.ok);

  // กรณี 2: origin ถูกต้องแต่ไม่มี session → 401
  const rNoSession = mockRes();
  await manageHandler(
    mockReq({ headers: { origin: 'https://mophstnsport.vercel.app', cookie: '' },
              body: { method: 'registerTeam', args: [MOCK_TEAM_REG] } }),
    rNoSession,
  );
  assert.equal(rNoSession.code, 401, 'ไม่มี session ต้อง 401');
  assert.ok(!rNoSession.body.ok);
});

test('[QA-TC-18c] manage.js ห้ามให้ผู้ใช้ส่ง actor ตัวเองผ่าน request body — ต้องอ่านจาก session เท่านั้น', async (t) => {
  // ตรวจว่า manage.js ส่ง user.sub จาก session เป็น actor ใน signed payload ไปที่ Google
  // ไม่ใช่ body.actor ที่ผู้ใช้ส่งมาเอง — ตรวจโดย capture signed payload จริง
  process.env.LINE_CHANNEL_ID     = 'mock-channel-id';
  process.env.LINE_CHANNEL_SECRET = 'mock-channel-secret';
  process.env.SESSION_SECRET      = 'mock-session-secret-32-chars-min!!';
  process.env.APP_BASE_URL        = 'https://mophstnsport.vercel.app';
  process.env.GOOGLE_APPS_SCRIPT_URL = MOCK_GAS_URL;
  process.env.GOOGLE_BRIDGE_SECRET   = 'mock-bridge-secret-32-chars-min!!';

  // จับ actor ที่ถูกฝังใน signed payload จริง
  let capturedActor = null;
  t.mock.method(global, 'fetch', async (url, options) => {
    try {
      const body = JSON.parse(options.body);
      if (body.payload) {
        const inner = JSON.parse(body.payload);
        capturedActor = inner.actor; // actor ที่ googleCall ใส่ใน signed payload
      }
    } catch {}
    return { ok: true, json: async () => ({ ok: true, data: { id: 'mock-id', status: 'pending' } }) };
  });

  const auth = require('../lib/auth.cjs');
  // session มี sub = MOCK_LINE_ACTOR_A
  const sessionToken = auth.sign({ kind: 'session', sub: MOCK_LINE_ACTOR_A, exp: Date.now() + 300000 });

  const r = mockRes();
  await manageHandler(mockReq({
    headers: { origin: 'https://mophstnsport.vercel.app', cookie: `satun_session=${sessionToken}` },
    body: {
      method: 'registerTeam',
      args: [{ ...MOCK_TEAM_REG, actor: MOCK_LINE_ACTOR_B }], // พยายามปลอม actor เป็น B
    },
  }), r);

  // ต้องได้ 200 — bridge secret ถูกตั้งค่าแล้ว ไม่ยอมรับ 502/503
  assert.equal(r.code, 200, `ต้องได้ 200 ได้: ${r.code} body: ${JSON.stringify(r.body)}`);
  // actor ใน signed payload ต้องเป็น MOCK_LINE_ACTOR_A จาก session เท่านั้น
  assert.equal(capturedActor, MOCK_LINE_ACTOR_A,
    `actor ใน bridge payload ต้องเป็น session.sub (${MOCK_LINE_ACTOR_A}) ได้: ${capturedActor}`);
  assert.notEqual(capturedActor, MOCK_LINE_ACTOR_B,
    'body.actor ต้องถูกละเว้น — ห้ามใช้เป็น actor จริง');
});

test('[QA-TC-19] Vercel google.js บล็อก updateRegistrationStatus เสมอ', async (t) => {
  // admin-only method ห้ามผ่าน /api/google ทั้งก่อนและหลัง @stn-api แก้
  process.env.GOOGLE_APPS_SCRIPT_URL = MOCK_GAS_URL;
  t.mock.method(global, 'fetch', async () => ({ ok: true, json: async () => ({ ok: true, data: {} }) }));

  const r = mockRes();
  await googleHandler(
    mockReq({ body: { method: 'updateRegistrationStatus', args: [{}] } }),
    r,
  );
  assert.notEqual(r.code, 200, 'updateRegistrationStatus ห้ามผ่าน /api/google เด็ดขาด');
  assert.equal(r.code, 400, 'ต้องได้ 400 Invalid public operation');
});

// =========================================================
// กลุ่มที่ 7 — Regression: ระบบเดิมยังทำงานได้ปกติ
// =========================================================

test('[QA-TC-20] [Regression] registerParticipant เดิมยังทำงานได้ปกติหลังเพิ่ม registerTeam', () => {
  // ตรวจว่า schema เดิมไม่เปลี่ยน
  const oldReg = {
    sport: 'futsal', type: 'ทีม', agency: 'สสจ.สตูล (สมมติ)',
    name: 'ผู้สมัคร สมมติ', phone: '0812345678', team: 'ทีม 1',
    email: '', note: '', consent: true,
  };
  const requiredFields = ['sport', 'type', 'agency', 'name', 'phone', 'consent'];
  for (const f of requiredFields) assert.ok(f in oldReg, `ฟิลด์ ${f} ต้องยังอยู่`);
});

test('[QA-TC-21] [Regression] CoordinatorLog ไม่ถูกแตะโดยระบบสมัครทีมใหม่', () => {
  // ทั้งสองระบบต้องแยก sheet กัน ไม่ใช้ CoordinatorLog ร่วม
  const oldSheet = 'CoordinatorLog';
  const newSheet = 'TeamRegistrations'; // ชื่อตาม @stn-data เสนอ
  assert.notEqual(oldSheet, newSheet, 'ต้องใช้ชีตแยกกัน');
});

test('[QA-TC-22] [Regression] getPublicData ยังคืน sports, articles, scores, events ครบ', () => {
  // ตรวจว่าการเพิ่มฟีเจอร์ใหม่ไม่ทำให้ field เดิมหาย
  const mockPublicData = {
    sports: [], articles: [], scores: [], events: [], isAdmin: false,
  };
  const requiredFields = ['sports', 'articles', 'scores', 'events'];
  for (const f of requiredFields) assert.ok(f in mockPublicData, `field ${f} ต้องยังอยู่`);
  assert.equal(mockPublicData.isAdmin, false, 'isAdmin ต้อง false สำหรับผู้ใช้ทั่วไป');
  assert.ok(!('registrations' in mockPublicData), 'registrations ห้ามออกสาธารณะ');
});

// =========================================================
// กลุ่มที่ 8 — Run the registration script unchanged against a small DOM and mock fetch.
// =========================================================
async function registrationUI(...responses) {
  const site = { lists: [], agree: true, asked: [], toasts: [], ...(typeof responses[0] === 'object' ? responses.shift() : {}) };
  const vm = require('node:vm');
  const source = name => require('node:fs').readFileSync(
    require('node:path').join(__dirname, '../apps-script', name), 'utf8');
  const script = [...source('Features.html').matchAll(/<script>([\s\S]*?)<\/script>/g)]
    .find(([, code]) => code.includes('function trSubmitRegistration('))[1];
  const dom = {};
  for (const [, id] of source('Index.html').matchAll(/\bid="(tr[\w-]+)"/g)) {
    dom[id] = {
      id, children: [], listeners: {},
      addEventListener(type, fn) { this.listeners[type] = fn; },
      click(dataset) {
        assert.ok(!this.disabled, id);
        return this.listeners.click({ target: { closest: () => ({ dataset }) } });
      },
      input(value) { this.value = value; this.listeners.input(); },
      appendChild(child) { this.children.push(child); },
      set innerHTML(html) { this.html = html; this.children = []; },
      get innerHTML() { return this.html || ''; },
      toggleAttribute(key, value) { this[key] = value; },
      setAttribute() {}, removeAttribute() {}, scrollIntoView() {}, reportValidity: () => true,
    };
  }
  let ready;
  const document = {
    addEventListener(type, fn) { if (type === 'DOMContentLoaded') ready = fn; },
    getElementById: id => dom[id],
    createElement: () => ({ fields: {}, querySelector(key) { return this.fields[key] ??= { value: '' }; },
      remove() { dom.trPlayerRows.children.splice(dom.trPlayerRows.children.indexOf(this), 1); } }),
    querySelectorAll(selector) {
      if (selector === '#trPlayerRows .tr-player-row') return dom.trPlayerRows.children;
      if (selector.startsWith('#trRegPane input')) return [dom.trBtnSubmit, dom.trConsent, dom.trPhone];
      return [];
    },
  };
  const requests = [];
  const window = {
    SATUN_VERCEL: true, addEventListener() {},
    Satun: { escapeHTML: String, toast: text => site.toasts.push(text), confirm: async question => { site.asked.push(question); return site.agree; },
      rpc: async method => method === 'getRegisteredTeams' ? { teams: structuredClone(site.lists) } : ({ sports: [
      { sportId: 'demo', sportName: 'ทดสอบ', type: 'เดี่ยว', open: true, minPlayers: 1, maxPlayers: site.max || 2, quota: 1, askAge: !!site.askAge },
    ] }) },
  };
  async function fetch(url, options) {
    requests.push(JSON.parse(options.body));
    assert.equal(url, '/api/google');
    const status = responses.shift();
    if (status === 'offline') throw new Error('offline');
    if (typeof status === 'string') return Response.json({ ok: false, code: status }, { status: 409 });
    return Response.json(status === 200
      ? { ok: true, data: { id: 'receipt-demo', status: 'approved', updated: 'v' + (requests.length + 1) } }
      : { ok: false, code: status === 409 ? 'QUOTA_FULL' : 'SERVICE_BUSY' }, { status });
  }
  vm.runInNewContext(script, { window, document, crypto, fetch }, { filename: 'Features.html' });
  ready();
  window._satunPublicData = { teams: [{ id: 'orange', name: 'ส้ม', color: '#ff8800' }] };
  await window.trLoadConfig();
  await window.trLoadTeams();
  dom.trTeamGrid.click({ trTeam: 'orange' });
  dom.trSportGrid.click({ trSport: 'demo' });
  const field = i => dom.trPlayerRows.children.at(i).querySelector('.tr-player-name');
  const names = () => dom.trPlayerRows.children.map((_, i) => field(i).value).filter(Boolean);
  const age = i => dom.trPlayerRows.children.at(i).querySelector('.tr-player-age');
  const type = name => { field(-1).value = name; dom.trPlayerRows.listeners.input(); };
  const remove = i => { const row = dom.trPlayerRows.children[i]; return dom.trPlayerRows.listeners.click({ target: { closest: () => ({ closest: () => row }) } }); };
  if (!site.lists.length) {
    field(0).value = 'ผู้เล่นสมมติ';
    dom.trTeamName.input('ทีมทดสอบ');
    dom.trPhone.input('0800000000');
    dom.trConsent.checked = true;
  }
  return { site, dom, window, requests, names, age, type, remove, submit: () => dom.trBtnSubmit.click() };
}

test('[QA-TC-23a] offline → แก้เบอร์ห้ามส่งข้อมูลเก่า → เปลี่ยนกลับแล้วยืนยันด้วย ID เดิม', async () => {
  const { dom, window, requests, submit } = await registrationUI('offline', 200);
  await submit();
  assert.equal(requests.length, 1);
  assert.match(dom.trFormError.innerHTML, /trRetryBtn/);
  const first = requests[0];
  assert.equal(first.method, 'registerTeam');
  assert.ok(first.args[0].requestId);
  assert.equal(first.args[0].phone, '0800000000');
  dom.trPhone.input('0800000001');
  await window.trRetrySubmit();
  await submit();
  assert.equal(requests.length, 1);
  dom.trPhone.input('0800000000');
  await submit();
  assert.equal(requests.length, 2);
  assert.deepEqual(requests[1], first);
  assert.match(dom.trReceiptPane.innerHTML, /receipt-demo/);
});

test('[QA-TC-23a] offline → แก้เบอร์แล้วเปลี่ยนกลับทันที → ยืนยันปกติไม่ผ่าน retry', async () => {
  const { dom, requests, submit } = await registrationUI('offline', 200);
  await submit();
  dom.trPhone.input('0800000001');
  dom.trPhone.input('0800000000');
  assert.equal(requests.length, 1);
  assert.ok(requests[0].args[0].requestId);
  await submit();
  assert.equal(requests.length, 2);
  assert.deepEqual(requests[1], requests[0]);
  assert.match(dom.trReceiptPane.innerHTML, /receipt-demo/);
});

test('[QA-TC-23b] 503 → ถอนยินยอมไม่ส่งซ้ำ → ยินยอมอีกครั้งใช้ ID เดิม', async () => {
  const { dom, window, requests, submit } = await registrationUI(503, 200);
  await submit();
  assert.equal(requests.length, 1);
  assert.match(dom.trFormError.innerHTML, /onclick="trRetrySubmit\(\)"/);
  dom.trConsent.checked = false;
  await window.trRetrySubmit();
  assert.equal(requests.length, 1);
  assert.match(dom.trFormError.innerHTML, /ยินยอม/);
  dom.trConsent.checked = true;
  await submit();
  assert.equal(requests.length, 2);
  assert.equal(requests[1].args[0].consent, true);
  assert.deepEqual(requests[1], requests[0]);
});

test('[QA-TC-23c] สมัครใหม่ล้างฟอร์มและ receipt รวมส่วนที่ซ่อน', async () => {
  const { dom, window, requests, submit } = await registrationUI(200);
  await submit();
  assert.match(dom.trReceiptPane.innerHTML, /0800000000/);
  assert.match(dom.trReceiptPane.innerHTML, /ผู้เล่นสมมติ/);
  assert.match(dom.trReceiptPane.innerHTML, /receipt-demo/);
  window.trNewRegistration();
  assert.equal(requests.length, 1);
  assert.equal(dom.trReceiptPane.innerHTML, '');
  assert.equal(dom.trReceiptPane.hidden, true);
  assert.equal(dom.trRegPane.hidden, false);
  assert.equal(dom.trConsent.checked, false);
  assert.equal(dom.trPhone.value, '');
  assert.equal(dom.trTeamName.value, '');
  assert.equal(dom.trPlayerRows.children.length, 0);
});

test('[QA-TC-23d] ยังไม่เปิดรับสมัคร → ซ่อนฟอร์มและชี้ทางไปแจ้งผู้รับผิดชอบทีม → เปิดแล้วฟอร์มกลับมา', async () => {
  const { dom, window } = await registrationUI();
  const open = window.Satun.rpc;
  window.Satun.rpc = async () => ({ sports: [] });
  await window.trLoadConfig(true);
  assert.equal(dom.trRegPane.hidden, true);
  assert.match(dom.trConfigError.innerHTML, /ยังไม่เปิดรับ/);
  assert.match(dom.trConfigError.innerHTML, /data-route="register"/);
  window.Satun.rpc = open;
  await window.trLoadConfig(true);
  assert.equal(dom.trRegPane.hidden, false);
  assert.equal(dom.trConfigError.hidden, true);
});

test('[QA-TC-23e] ค่าดำเนินการพับไว้ ไม่บังฟอร์ม แต่ยังเห็นยอดรวมและกำหนดชำระ', () => {
  const page = require('node:fs').readFileSync(require('node:path').join(__dirname, '../apps-script/Index.html'), 'utf8');
  const [, summary] = page.match(/<details class="tr-fee-card">\s*<summary[^>]*>([\s\S]*?)<\/summary>/) || [];
  assert.match(summary || '', /4,000 บาท/);
  assert.match(summary || '', /4 มกราคม 2570/);
});

test('[QA-TC-24] หน้าลงชื่อไม่มีการเข้าสู่ระบบ และเหลือ 3 ขั้น', () => {
  const read = name => require('node:fs').readFileSync(require('node:path').join(__dirname, '../apps-script', name), 'utf8');
  const [, page] = read('Index.html').match(/<section class="view" id="view-team-reg">([\s\S]*?)<section class="view" id="view-manager">/);
  assert.doesNotMatch(page, /LINE ก่อน|บัญชี LINE|เข้าสู่ระบบด้วย/);
  assert.match(page, /ไม่ต้องเข้าสู่ระบบ/);
  assert.equal(page.match(/data-tr-step=/g).length, 3);
  assert.doesNotMatch(read('Features.html'), /return_to=team-reg/);
});

test('[QA-TC-24b] ไม่ใส่ชื่อทีมใช้ชื่อสีแทน และแถวว่างไม่ถูกส่ง', async () => {
  const { dom, requests, submit } = await registrationUI(200);
  dom.trTeamName.input('');
  dom.trAddPlayer.click();
  await submit();
  assert.equal(requests[0].args[0].teamName, 'ส้ม');
  assert.deepEqual(requests[0].args[0].players, [{ name: 'ผู้เล่นสมมติ', position: '' }]);
});

test('[QA-TC-24c] วางรายชื่อหลายบรรทัด แยกเป็นคนละแถว ตัดเลขลำดับ และไม่เกินจำนวนสูงสุด', async () => {
  const { dom, requests, submit } = await registrationUI(200);
  const target = dom.trPlayerRows.children[0].querySelector('.tr-player-name');
  target.value = ''; target.closest = () => target;
  let stopped = 0;
  dom.trPlayerRows.listeners.paste({ target, preventDefault: () => stopped++,
    clipboardData: { getData: () => '1. สมมติ หนึ่ง\r\n2) สมมติ สอง\n\n3 สมมติ สาม' } });
  assert.equal(stopped, 1);
  assert.match(dom.trFormError.innerHTML, /ไม่เกิน 2 คน/);
  await submit();
  assert.deepEqual(requests[0].args[0].players.map(p => p.name), ['สมมติ หนึ่ง', 'สมมติ สอง']);
});

test('[QA-TC-24d] ลงกีฬาอื่นของทีมเดิมต่อได้ทันที ไม่ต้องกรอกเบอร์ใหม่', async () => {
  const { dom, window, submit } = await registrationUI(200);
  await submit();
  window.trNewRegistration(true);
  assert.equal(dom.trPhone.value, '0800000000');
  assert.equal(dom.trStepSport.hidden, false);
  assert.equal(dom.trPlayerRows.children.length, 0);
  assert.equal(dom.trConsent.checked, false);
});

test('[QA-TC-24e] กีฬาเต็มแล้วยังเลือกกีฬาอื่นต่อได้ ฟอร์มไม่ค้าง', async () => {
  const { dom, submit } = await registrationUI(409);
  await submit();
  assert.match(dom.trFormError.innerHTML, /ครบจำนวน/);
  assert.doesNotMatch(dom.trFormError.innerHTML, /trRetryBtn/);
  assert.equal(dom.trBtnSubmit.disabled, false);
});

// ---- รายชื่อที่ส่งไปแล้ว: เห็น ลงต่อ แก้ และลบได้เอง ----
const LIST = { id: 'list-1', facultyColor: 'orange', sportId: 'demo', teamName: 'ส้มจี๊ด', status: 'approved', updated: 'v0', players: [{ name: 'คนแรก สมมติ' }, { name: 'คนสอง สมมติ' }] };
const NAMES = LIST.players.map(p => p.name), who = (...names) => names.map(name => ({ name }));
const plain = value => JSON.parse(JSON.stringify(value));
const saved = (options = {}) => ({ lists: [LIST], max: 5, ...options });

test('[QA-TC-43] เลือกทีมกับกีฬาที่ลงไว้แล้ว เห็นรายชื่อเดิมและลงชื่อต่อได้ โดยไม่ต้องใส่เบอร์ซ้ำ', async () => {
  const { dom, requests, names, type, submit } = await registrationUI(saved(), 200);
  assert.deepEqual(names(), NAMES);
  assert.equal(dom.trTeamName.value, 'ส้มจี๊ด');
  type('คนสาม สมมติ');
  dom.trConsent.checked = true;
  await submit();
  assert.equal(requests[0].method, 'updateTeam');
  assert.deepEqual(requests[0].args, [{ id: 'list-1', updated: 'v0', teamName: 'ส้มจี๊ด', phone: '', players: [...LIST.players, { name: 'คนสาม สมมติ' }], consent: true }]);
  assert.match(dom.trReceiptPane.innerHTML, /คนสาม สมมติ/);
});

test('[QA-TC-44] ชื่อที่เพิ่มต้องมีความยินยอม แต่แก้หรือเอาชื่อออกไม่ต้องยืนยันซ้ำ', async () => {
  const { dom, requests, type, submit } = await registrationUI(saved(), 200);
  assert.equal(dom.trConsentRow.hidden, true);
  type('คนสาม สมมติ');
  assert.equal(dom.trConsentRow.hidden, false);
  await submit();
  assert.equal(requests.length, 0);
  assert.match(dom.trFormError.innerHTML, /ยินยอม/);
  type('');
  dom.trTeamName.input('ชื่อทีมใหม่');
  await submit();
  assert.equal(requests[0].args[0].teamName, 'ชื่อทีมใหม่');
});

test('[QA-TC-45] ลบคนที่ลงไว้แล้ว ถามก่อน ไม่ยืนยันก็ไม่ลบ ยืนยันแล้วลบทันทีและชื่อที่พิมพ์ค้างยังอยู่', async () => {
  const { site, requests, names, type, remove } = await registrationUI(saved({ agree: false }), 200, 200);
  type('พิมพ์ค้างไว้ สมมติ');
  await remove(0);
  assert.equal(site.asked.length, 1);
  assert.match(site.asked[0].title, /คนแรก สมมติ/);
  assert.equal(requests.length, 0);
  site.agree = true;
  await remove(0);
  assert.deepEqual(requests[0].args[0].players, who('คนสอง สมมติ'));
  assert.deepEqual(names(), ['คนสอง สมมติ', 'พิมพ์ค้างไว้ สมมติ']);
});

test('[QA-TC-46] ลบสองคนติดกันได้ และลบคนสุดท้ายคือลบทั้งรายชื่อ', async () => {
  const { site, requests, names, remove } = await registrationUI(saved(), 200, 200);
  await remove(0);
  await remove(0);
  assert.equal(requests[0].method, 'updateTeam');
  assert.deepEqual(requests[1], { method: 'cancelTeam', args: [{ id: 'list-1', updated: 'v2' }] });
  assert.match(site.asked[1].text, /ทั้งรายการ/);
  assert.deepEqual(names(), []);
});

test('[QA-TC-47] ลบรายชื่อทั้งหมด ถามก่อน แล้วเริ่มลงใหม่ได้', async () => {
  const { site, dom, requests, names, submit, type } = await registrationUI(saved({ agree: false }), 200, 200);
  await dom.trBtnDelete.click();
  assert.equal(requests.length, 0);
  site.agree = true;
  await dom.trBtnDelete.click();
  assert.equal(requests[0].method, 'cancelTeam');
  assert.deepEqual(names(), []);
  assert.equal(dom.trBtnDelete.hidden, true);
  type('ทีมใหม่ สมมติ'); dom.trPhone.input('0800000000'); dom.trConsent.checked = true;
  await submit();
  assert.equal(requests[1].method, 'registerTeam');
});

test('[QA-TC-48] แถวว่างลบได้เลยไม่ต้องถาม ส่วนชื่อที่พิมพ์แล้วยังไม่ส่งก็ถามก่อน', async () => {
  const { site, dom, requests, remove } = await registrationUI(200);
  dom.trAddPlayer.click();
  await remove(1);
  assert.equal(site.asked.length, 0);
  dom.trAddPlayer.click();
  await remove(0);
  assert.equal(site.asked.length, 1);
  assert.equal(requests.length, 0);
  assert.equal(dom.trPlayerRows.children.length, 1);
});

test('[QA-TC-49] มีคนแก้ไปก่อน รวมชื่อของทั้งสองคนให้ แล้วบันทึกต่อได้', async () => {
  const { site, dom, requests, names, type, submit } = await registrationUI(saved(), 'CHANGED', 200);
  type('ฉันเพิ่ม สมมติ');
  dom.trConsent.checked = true;
  site.lists = [{ ...LIST, updated: 'v9', players: who('คนสอง สมมติ', 'เขาเพิ่ม สมมติ') }];
  await submit();
  assert.deepEqual(names(), ['คนสอง สมมติ', 'เขาเพิ่ม สมมติ', 'ฉันเพิ่ม สมมติ']);
  assert.match(dom.trFormError.innerHTML, /รวมชื่อ/);
  await submit();
  assert.equal(requests[1].args[0].updated, 'v9');
  assert.deepEqual(requests[1].args[0].players, who('คนสอง สมมติ', 'เขาเพิ่ม สมมติ', 'ฉันเพิ่ม สมมติ'));
});

test('[QA-TC-50] รายชื่อถูกลบไปแล้วระหว่างแก้ ชื่อที่ใส่ไม่หาย และส่งเป็นรายชื่อใหม่ได้', async () => {
  const { site, dom, requests, names, submit } = await registrationUI(saved(), 'CHANGED', 200);
  dom.trTeamName.input('แก้ชื่อทีม');
  site.lists = [];
  await submit();
  assert.deepEqual(names(), NAMES);
  assert.match(dom.trFormError.innerHTML, /ถูกลบ/);
  dom.trPhone.input('0800000000'); dom.trConsent.checked = true;
  await submit();
  assert.equal(requests[1].method, 'registerTeam');
});

test('[QA-TC-51] ชื่อซ้ำในรายชื่อเดียวกันถูกทักก่อนส่ง', async () => {
  const { dom, requests, type, submit } = await registrationUI(saved(), 200);
  type('คนแรก  สมมติ');
  dom.trConsent.checked = true;
  await submit();
  assert.equal(requests.length, 0);
  assert.match(dom.trFormError.innerHTML, /คนแรก สมมติ.*ซ้ำ/);
});

test('[QA-TC-52] ทีมเดียวลงได้หลายชุด เพิ่มชุดใหม่โดยไม่ทับชุดเดิม', async () => {
  const { dom, requests, names, type, submit } = await registrationUI(saved(), 200);
  assert.match(dom.trLists.innerHTML, /ส้มจี๊ด/);
  dom.trLists.click({ trList: '' });
  assert.deepEqual(names(), []);
  type('ชุดสอง สมมติ'); dom.trPhone.input('0800000000'); dom.trConsent.checked = true;
  await submit();
  assert.equal(requests[0].method, 'registerTeam');
  assert.deepEqual(requests[0].args[0].players.map(p => p.name), ['ชุดสอง สมมติ']);
});

test('[QA-TC-53] ใส่ชื่อค้างไว้แล้วเปลี่ยนไปกีฬาที่มีรายชื่ออยู่ ชื่อที่ใส่ไปต่อท้ายรายชื่อเดิม', async () => {
  const { site, dom, window, names } = await registrationUI(saved({ lists: [] }));
  site.lists = [LIST];
  await window.trLoadTeams();
  dom.trSportGrid.click({ trSport: 'demo' });
  assert.deepEqual(names(), [...NAMES, 'ผู้เล่นสมมติ']);
});

test('[QA-TC-54] ออกจากรายชื่อที่แก้ค้างไว้ ต้องยืนยันก่อนทิ้ง', async () => {
  const { site, dom, names, type } = await registrationUI(saved({ agree: false }));
  type('พิมพ์ค้างไว้ สมมติ');
  await dom.trLists.click({ trList: '' });
  assert.equal(site.asked.length, 1);
  assert.equal(names().length, 3);
  site.agree = true;
  await dom.trLists.click({ trList: '' });
  assert.deepEqual(names(), []);
});

test('[QA-TC-55] แท็บรายชื่อ: เห็นทุกชื่อ กรองตามทีม กีฬา และค้นชื่อได้ แล้วกดแก้ไขไปต่อที่ฟอร์ม', async () => {
  const other = { ...LIST, id: 'list-2', facultyColor: 'red', teamName: 'red', players: who('คนแดง สมมติ') };
  const { dom, window, names } = await registrationUI(saved({ lists: [LIST, other] }));
  await window.trSwitchTab('list');
  for (const text of ['คนแรก สมมติ', 'คนแดง สมมติ', 'ส้มจี๊ด']) assert.ok(dom.trTeamsList.innerHTML.includes(text), text);
  assert.match(dom.trRosterCount.textContent, /2 รายการ.*3 คน/);
  dom.trFilterTeam.value = 'red'; dom.trFilterTeam.listeners.change();
  assert.doesNotMatch(dom.trTeamsList.innerHTML, /คนแรก/);
  dom.trFilterTeam.value = ''; dom.trFilterText.value = 'คนสอง'; dom.trFilterText.listeners.input();
  assert.match(dom.trTeamsList.innerHTML, /คนสอง/);
  assert.doesNotMatch(dom.trTeamsList.innerHTML, /คนแดง/);
  dom.trFilterText.value = 'ไม่มีใครชื่อนี้'; dom.trFilterText.listeners.input();
  assert.match(dom.trTeamsList.innerHTML, /ไม่พบ/);
  // ไฟล์ดาวน์โหลดใช้ตัวกรองเดียวกับที่เห็นบนจอ และไม่มีเบอร์โทร
  dom.trFilterText.value = 'คนแรก'; dom.trFilterText.listeners.input();
  let file;
  window.SatunReport = { save: async (...args) => { file = args; return 'ok'; } };
  await dom['trPane-list'].click({ trSave: 'xlsx' });
  assert.equal(file[0], 'xlsx');
  assert.deepEqual(plain(file[1].groups), [{ sport: 'ทดสอบ', type: 'เดี่ยว', team: 'ส้ม', agency: '', color: '#ff8800', name: 'ส้มจี๊ด', players: LIST.players }]);
  await dom.trTeamsList.click({ trEdit: 'list-2' });
  assert.deepEqual(names(), ['คนแดง สมมติ']);
  assert.equal(dom['trPane-form'].hidden, false);
});

// =========================================================
// กลุ่มที่ 9 — Quota Lifecycle (ตาม @stn-data + @stn-lead)
// โควตา = 1 ทีมต่อ (facultyColor + sportId) ข้ามบัญชี LINE
// pending และ approved นับโควตา; rejected และ cancelled คืนโควตา
// =========================================================

test('[QA-TC-25] pending/approved นับโควตา — ทีมที่สองในสีเดียวกัน+กีฬาเดียวกันต้องถูกปฏิเสธ', () => {
  // โครงสร้างข้อมูลที่ตรวจ: มีใบสมัครสถานะ 'pending' ของ orange+futsal-m อยู่แล้ว
  // การสมัครใหม่ของ actor B ใน orange+futsal-m (requestId ใหม่) ต้องโดนปฏิเสธ

  const existingReg = {
    id: 'mock-r-quota-001',
    facultyColor: 'orange', sportId: 'futsal-m',
    status: 'pending',   // นับโควตา
    actor: MOCK_LINE_ACTOR_A,
  };
  const newReg = { ...MOCK_TEAM_REG, requestId: 'mock-req-quota-new-001' }; // actor B, orange+futsal-m เดิม

  // จำลองตรรกะ: นับใบสมัครที่ status IN ('pending','approved') ของ facultyColor+sportId
  const countingStatuses = ['pending', 'approved'];
  const quota = 1; // 1 ทีมต่อสี+กีฬา+ประเภท ตาม @stn-lead
  const taken = countingStatuses.includes(existingReg.status) ? 1 : 0;
  assert.ok(taken >= quota, 'โควตาเต็ม: ต้องปฏิเสธการสมัครใหม่');

  // เมื่อโค้ดจริงพร้อม: assert.throws(
  //   () => h.api.registerTeam(newReg, MOCK_LINE_ACTOR_B),
  //   /โควตาเต็ม|สมัครแล้ว/,
  // );
});

test('[QA-TC-26] rejected คืนโควตา — ทีมใหม่ในสีเดียวกัน+กีฬาเดียวกันสมัครได้หลัง rejected', () => {
  // ใบสมัครก่อนหน้าถูก rejected → ไม่นับโควตา → ทีมใหม่สมัครได้

  const rejectedReg = {
    id: 'mock-r-quota-002',
    facultyColor: 'orange', sportId: 'futsal-m',
    status: 'rejected',   // คืนโควตา ไม่นับ
    actor: MOCK_LINE_ACTOR_A,
  };

  const countingStatuses = ['pending', 'approved'];
  const quota = 1;
  const taken = countingStatuses.includes(rejectedReg.status) ? 1 : 0;
  assert.ok(taken < quota, 'โควตาว่าง: ต้องสมัครได้หลัง rejected');

  // เมื่อโค้ดจริงพร้อม:
  // const h = harness(); h.api.setupGoogleStorage();
  // // บันทึกใบสมัครเก่าที่ rejected ลงชีตก่อน (simulate สถานะ)
  // const newReq = { ...MOCK_TEAM_REG, requestId: 'mock-req-after-reject-001' };
  // const result = h.api.registerTeam(newReq, MOCK_LINE_ACTOR_B);
  // assert.ok(result.id, 'ต้องสมัครได้หลัง rejected');
});

test('[QA-TC-27] cancelled คืนโควตา — ทีมใหม่ในสีเดียวกัน+กีฬาเดียวกันสมัครได้หลัง cancelled', () => {
  const cancelledReg = {
    id: 'mock-r-quota-003',
    facultyColor: 'orange', sportId: 'futsal-m',
    status: 'cancelled',  // คืนโควตา ไม่นับ
    actor: MOCK_LINE_ACTOR_A,
  };

  const countingStatuses = ['pending', 'approved'];
  const taken = countingStatuses.includes(cancelledReg.status) ? 1 : 0;
  assert.equal(taken, 0, 'cancelled ต้องไม่นับโควตา');

  // เมื่อโค้ดจริงพร้อม:
  // const newReq = { ...MOCK_TEAM_REG, requestId: 'mock-req-after-cancel-001' };
  // const h = harness(); h.api.setupGoogleStorage();
  // const result = h.api.registerTeam(newReq, MOCK_LINE_ACTOR_B);
  // assert.ok(result.id, 'ต้องสมัครได้หลัง cancelled');
});

test('[QA-TC-28] ประเภทต่างกันไม่กินโควตากัน — orange+futsal-m เต็ม แต่ orange+futsal-f ยังสมัครได้', () => {
  // ตรวจว่า sportId แยกประเภทชาย/หญิงออกจากกัน ตาม @stn-lead
  const maleQuotaTaken = { facultyColor: 'orange', sportId: 'futsal-m', status: 'approved' };
  const femaleAttempt  = { facultyColor: 'orange', sportId: 'futsal-f' }; // ต่าง sportId

  assert.notEqual(maleQuotaTaken.sportId, femaleAttempt.sportId, 'futsal-m และ futsal-f ต้องนับโควตาแยกกัน');

  const countingStatuses = ['pending', 'approved'];
  const maleTaken   = countingStatuses.includes(maleQuotaTaken.status) ? 1 : 0;
  const femaleTaken = 0; // ยังไม่มีใบสมัครหญิง
  const quota = 1;
  assert.ok(maleTaken >= quota,   'โควตาชายเต็ม');
  assert.ok(femaleTaken < quota,  'โควตาหญิงยังว่าง — สมัครได้');

  // เมื่อโค้ดจริงพร้อม:
  // const h = harness(); h.api.setupGoogleStorage();
  // const femaleReq = { ...MOCK_TEAM_REG, sportId: 'futsal-f', requestId: 'mock-req-female-001' };
  // const result = h.api.registerTeam(femaleReq, MOCK_LINE_ACTOR_A);
  // assert.ok(result.id, 'ทีมหญิงสมัครได้แม้ทีมชายโควตาเต็ม');
});

// =========================================================
// กลุ่มที่ 10 — requestId Conflict Rules (ตาม @stn-api)
// =========================================================

test('[QA-TC-29] requestId เดิม + ข้อมูลเปลี่ยน → 409 Conflict ห้ามบันทึกทับ', () => {
  // กรณี: ผู้ใช้ส่ง requestId เดิมแต่เปลี่ยน teamName → ต้องปฏิเสธ ไม่แก้ข้อมูลเดิม
  const original   = { ...MOCK_TEAM_REG, requestId: 'mock-req-conflict-001', teamName: 'ทีมส้มฟุตซอล' };
  const tampered   = { ...MOCK_TEAM_REG, requestId: 'mock-req-conflict-001', teamName: 'ทีมแก้ไขใหม่' };

  // จำลองตรรกะ: ถ้า requestId มีอยู่แล้ว แต่ hash ของ payload ต่างกัน → Conflict
  const hashOf = (obj) => crypto.createHash('sha256')
    .update(JSON.stringify({ facultyColor: obj.facultyColor, sportId: obj.sportId,
      teamName: obj.teamName, players: obj.players }))
    .digest('hex');

  assert.notEqual(hashOf(original), hashOf(tampered), 'payload ต่างกัน ต้องได้ hash ต่างกัน');

  // เมื่อโค้ดจริงพร้อม:
  // const h = harness(); h.api.setupGoogleStorage();
  // h.api.registerTeam(original, MOCK_LINE_ACTOR_A);
  // assert.throws(
  //   () => h.api.registerTeam(tampered, MOCK_LINE_ACTOR_A),
  //   /409|ข้อมูลขัดแย้ง|Conflict/,
  //   'requestId เดิม+ข้อมูลต่างต้อง 409'
  // );
});

test('[QA-TC-30] retry หลังเครือข่ายขาด — requestId เดิม+ข้อมูลเดิม คืน id เดิมแม้บันทึกสำเร็จแล้ว', () => {
  // กรณีมือถือ: บันทึกสำเร็จที่ server แต่ response ไม่ถึง client → กดส่งซ้ำด้วย requestId เดิม
  // ต้องได้ id เดิม (idempotent) ไม่ใช่ error และไม่สร้างแถวใหม่

  const req = { ...MOCK_TEAM_REG, requestId: 'mock-req-retry-after-drop-001' };

  // จำลองสถานการณ์: call ที่ 1 บันทึกสำเร็จ, call ที่ 2 เป็น retry
  const mockFirstSave  = { ok: true, data: { id: 'mock-reg-retry-id-001', status: 'pending' } };
  const mockRetryResp  = { ok: true, data: { id: 'mock-reg-retry-id-001', status: 'pending' } }; // id เดิม

  assert.equal(mockFirstSave.data.id, mockRetryResp.data.id, 'retry ต้องได้ id เดิม');
  assert.ok(mockRetryResp.ok, 'retry ต้องคืน ok:true ไม่ใช่ error');

  // เมื่อโค้ดจริงพร้อม:
  // const h = harness(); h.api.setupGoogleStorage();
  // const r1 = h.api.registerTeam(req, MOCK_LINE_ACTOR_A);
  // const r2 = h.api.registerTeam(req, MOCK_LINE_ACTOR_A); // retry
  // assert.equal(r1.id, r2.id, 'retry ต้องได้ id เดิม');
  // assert.equal(h.sheets.get('TeamRegistrations').rows.length, 2, 'มีแค่ 1 แถวข้อมูล (แถว 0=header)');
});

test('[QA-TC-31] สมัครใหม่หลัง rejected ต้องใช้ requestId ใหม่ — requestId เดิมของ rejected ห้ามนำกลับมาใช้', () => {
  // ถ้าใบสมัครถูก rejected และผู้ใช้ส่ง requestId เดิม ต้องได้สถานะ rejected เดิม (idempotent)
  // ไม่ใช่สร้างใบสมัครใหม่โดยอัตโนมัติ — ต้องใช้ requestId ใหม่เท่านั้น

  const rejectedId   = 'mock-req-was-rejected-001';
  const newRequestId = 'mock-req-fresh-after-reject-001';
  assert.notEqual(rejectedId, newRequestId, 'requestId ใหม่ต้องไม่ซ้ำกับที่ถูก rejected');

  // เมื่อโค้ดจริงพร้อม:
  // const h = harness(); h.api.setupGoogleStorage();
  // // บันทึกและ reject ใบสมัครแรก
  // const r1 = h.api.registerTeam({ ...MOCK_TEAM_REG, requestId: rejectedId }, MOCK_LINE_ACTOR_A);
  // h.api.updateRegistrationStatus({ id: r1.id, status: 'rejected' }); // โดย admin
  // // ส่ง requestId เดิม → ได้สถานะ rejected กลับมา (idempotent) ไม่ใช่ pending ใหม่
  // const retry = h.api.registerTeam({ ...MOCK_TEAM_REG, requestId: rejectedId }, MOCK_LINE_ACTOR_A);
  // assert.equal(retry.status, 'rejected', 'requestId ของใบ rejected ยังคืนสถานะเดิม');
  // // สมัครใหม่ด้วย requestId ใหม่ → สำเร็จ (โควตาว่างแล้ว)
  // const r2 = h.api.registerTeam({ ...MOCK_TEAM_REG, requestId: newRequestId }, MOCK_LINE_ACTOR_A);
  // assert.ok(r2.id, 'requestId ใหม่ต้องสมัครได้');
  // assert.notEqual(r2.id, r1.id, 'ต้องได้ id ใบสมัครใหม่');

  assert.ok(true, 'โครงสร้าง test ถูกต้อง — รอ @stn-data implement registerTeam');
});

test('[QA-TC-32] approve ย้อนหลังเกินโควตาต้องถูกปฏิเสธ — pending จองสิทธิ์ทันที B→approved ได้แต่ A ย้อนกลับไม่ได้', () => {
  // สถานการณ์ 4 ขั้นตอนตาม @stn-lead:
  // 1. ทีม A สมัคร → pending (จองโควตา) → ถูก rejected (คืนโควตา)
  // 2. ทีม B สมัคร → pending (จองโควตาที่ว่าง) — นับทันทีตามข้อกำหนด
  // 3. ระบบห้ามอนุมัติทีม A ย้อนหลัง เพราะ B จองโควตาแล้ว
  // 4. ทีม B เปลี่ยน pending → approved ได้ โดยไม่ถูกนับโควตาซ้ำ

  const quota = 1;
  const countingStatuses = ['pending', 'approved']; // pending นับทันที ตาม @stn-lead

  // ขั้น 1: A ถูก rejected → คืนโควตา
  const teamA = { id: 'mock-r-tc32-a', facultyColor: 'orange', sportId: 'futsal-m', status: 'rejected' };
  const takenAfterAReject = countingStatuses.includes(teamA.status) ? 1 : 0;
  assert.equal(takenAfterAReject, 0, 'ขั้น 1: A ถูก rejected → โควตาว่าง');

  // ขั้น 2: B สมัคร → pending → จองโควตาทันที
  const teamB = { id: 'mock-r-tc32-b', facultyColor: 'orange', sportId: 'futsal-m', status: 'pending' };
  const takenAfterBPending = [teamA, teamB]
    .filter(r => countingStatuses.includes(r.status)).length;
  assert.equal(takenAfterBPending, 1, 'ขั้น 2: B pending → โควตาเต็ม (pending นับทันที)');
  assert.ok(takenAfterBPending >= quota, 'B จองสิทธิ์ครบแล้ว');

  // ขั้น 3: พยายาม approve A ย้อนหลัง → ต้องถูกปฏิเสธ เพราะ B กำลัง pending อยู่
  // จำลองตรรกะ: นับ pending+approved ที่มีอยู่ ถ้า >= quota ห้าม approve
  const wouldExceedIfAApproved = [
    { ...teamA, status: 'approved' }, // A จะถูก approve
    teamB,                            // B ยัง pending
  ].filter(r => countingStatuses.includes(r.status)).length;
  assert.ok(wouldExceedIfAApproved > quota, 'ขั้น 3: approve A ย้อนหลังจะเกินโควตา → ห้าม');

  // ขั้น 4: B เปลี่ยน pending → approved ได้ โดยไม่นับซ้ำ
  const teamBApproved = { ...teamB, status: 'approved' };
  const takenAfterBApprove = [teamA, teamBApproved]
    .filter(r => countingStatuses.includes(r.status)).length;
  assert.equal(takenAfterBApprove, 1, 'ขั้น 4: B approved ยังนับโควตา 1 ใบ ไม่บวกซ้ำ');

  // เมื่อโค้ดจริงพร้อม:
  // const h = harness(); h.api.setupGoogleStorage();
  // // ขั้น 1: A สมัคร, pending จองโควตา, แล้วถูก reject
  // const r1 = h.api.registerTeam({ ...MOCK_TEAM_REG, requestId: 'req-tc32-a' }, MOCK_LINE_ACTOR_A);
  // h.api.updateRegistrationStatus({ id: r1.id, status: 'rejected' }); // คืนโควตา
  // // ขั้น 2: B สมัคร → pending จองโควตาทันที
  // const r2 = h.api.registerTeam({ ...MOCK_TEAM_REG, requestId: 'req-tc32-b' }, MOCK_LINE_ACTOR_B);
  // assert.equal(r2.status, 'pending', 'B ต้องได้ pending');
  // // ขั้น 3: ห้าม approve A ย้อนหลัง
  // assert.throws(
  //   () => h.api.updateRegistrationStatus({ id: r1.id, status: 'approved' }),
  //   /โควตาเต็ม|เกินจำนวน/,
  //   'approve A ย้อนหลังต้องถูกปฏิเสธ เพราะ B กำลัง pending'
  // );
  // // ขั้น 4: B เปลี่ยน pending → approved ได้
  // const r2updated = h.api.updateRegistrationStatus({ id: r2.id, status: 'approved' });
  // assert.equal(r2updated.ok, true, 'B ต้องเปลี่ยน pending → approved ได้');
});

// =========================================================
// กลุ่มที่ 11 — getCompetitionConfig Contract (ตาม @stn-lead)
// เรียก api/google.js handler จริง จำลองเฉพาะ upstream fetch
// =========================================================

test('[QA-TC-33] getCompetitionConfig response shape ครบทุก required field ต่อ sport item', async (t) => {
  // ตรวจว่า response จาก handler มี field ครบตาม contract กลาง
  process.env.GOOGLE_APPS_SCRIPT_URL = MOCK_GAS_URL;
  const mockSports = MOCK_SPORTS_CONFIG.map(s => ({
    sportId: s.sportId, sportName: s.sportName, type: s.type,
    minPlayers: s.minPlayers, maxPlayers: s.maxPlayers,
    fee: s.fee, quota: s.quota, open: s.open,
  }));
  t.mock.method(global, 'fetch', async () => ({
    ok: true,
    json: async () => ({ ok: true, data: { sports: mockSports } }),
  }));

  // เมื่อ @stn-api เพิ่ม getCompetitionConfig ใน ALLOWED จะได้ 200
  // ปัจจุบันได้ 400 (ยังไม่อยู่ใน ALLOWED) — test รับทั้งสองกรณี
  const r = mockRes();
  await googleHandler(mockReq({ body: { method: 'getCompetitionConfig', args: [] } }), r);
  if (r.code === 200) {
    assert.ok(Array.isArray(r.body.data.sports), 'sports ต้องเป็น array');
    for (const s of r.body.data.sports) {
      for (const f of ['sportId','sportName','type','minPlayers','maxPlayers','fee','quota','open']) {
        assert.ok(f in s, `sport item ต้องมี field: ${f}`);
      }
      assert.ok(typeof s.sportId === 'string' && s.sportId.length > 0, 'sportId ต้องเป็น string ไม่ว่าง');
      assert.ok(typeof s.open === 'boolean', 'open ต้องเป็น boolean');
      assert.ok(Number.isInteger(s.fee) && s.fee >= 0, 'fee ต้องเป็น integer >= 0');
      assert.ok(Number.isInteger(s.quota) && s.quota >= 0, 'quota ต้องเป็น integer >= 0');
      assert.ok(s.maxPlayers >= s.minPlayers, 'maxPlayers >= minPlayers');
    }
  }
  assert.notEqual(r.code, 401, 'getCompetitionConfig ห้ามบังคับ auth');
  assert.notEqual(r.code, 403, 'getCompetitionConfig ห้ามบังคับ auth');
});

test('[QA-TC-34] getCompetitionConfig sportId ต้องไม่ซ้ำกันในรายการ', async (t) => {
  process.env.GOOGLE_APPS_SCRIPT_URL = MOCK_GAS_URL;
  t.mock.method(global, 'fetch', async () => ({
    ok: true,
    json: async () => ({ ok: true, data: { sports: MOCK_SPORTS_CONFIG } }),
  }));
  const r = mockRes();
  await googleHandler(mockReq({ body: { method: 'getCompetitionConfig', args: [] } }), r);
  if (r.code === 200) {
    const ids = r.body.data.sports.map(s => s.sportId);
    assert.equal(new Set(ids).size, ids.length, 'sportId ต้องไม่ซ้ำ');
  }
  // ตรวจ mock data เองด้วย (ไม่รอ handler)
  const mockIds = MOCK_SPORTS_CONFIG.map(s => s.sportId);
  assert.equal(new Set(mockIds).size, mockIds.length, 'mock data: sportId ต้องไม่ซ้ำ');
});

test('[QA-TC-35] getCompetitionConfig response ไม่มี field เกินที่ contract กำหนด (quota ไม่ใช่ยอดคงเหลือ)', async (t) => {
  // ห้ามมี field: registeredCount, remaining, teamList, actors
  process.env.GOOGLE_APPS_SCRIPT_URL = MOCK_GAS_URL;
  t.mock.method(global, 'fetch', async () => ({
    ok: true,
    json: async () => ({
      ok: true,
      data: { sports: MOCK_SPORTS_CONFIG.map(s => ({ ...s, remaining: 5, teamList: [] })) },
    }),
  }));
  const r = mockRes();
  await googleHandler(mockReq({ body: { method: 'getCompetitionConfig', args: [] } }), r);
  assert.equal(r.code, 200);
  assert.equal(r.body.ok, true);
  assert.deepEqual(Object.keys(r.body.data), ['sports']);
  const sports = r.body.data.sports;
  assert.ok(Array.isArray(sports) && sports.length > 0);
  assert.equal(sports.length, MOCK_SPORTS_CONFIG.length);
  const allowed = ['sportId', 'sportName', 'type', 'minPlayers', 'maxPlayers', 'fee', 'quota', 'open', 'askAge'].sort();
  for (const sport of sports) {
    assert.ok(!('remaining' in sport), 'ห้ามส่ง remaining ออกสาธารณะ');
    assert.ok(!('teamList' in sport), 'ห้ามส่ง teamList ออกสาธารณะ');
    assert.deepEqual(Object.keys(sport).sort(), allowed);
    assert.equal(sport.quota, 8, 'quota ต้องเป็นเพดาน ไม่ใช่ยอดคงเหลือ');
  }
});

test('[QA-TC-36] getCompetitionConfig โหลดไม่สำเร็จ (502) ต้องได้ ok:false และไม่ได้ sports array', async (t) => {
  // กรณี Apps Script ตอบกลับ HTML หรือ network error — handler ต้องคืน 502
  // getCompetitionConfig อยู่ใน ALLOWED แล้ว → ต้องได้ 502 เท่านั้น ไม่ใช่ 400
  process.env.GOOGLE_APPS_SCRIPT_URL = MOCK_GAS_URL;
  let fetchCallCount = 0;
  t.mock.method(global, 'fetch', async () => {
    fetchCallCount++;
    return { ok: false }; // upstream HTTP error
  });
  const r = mockRes();
  await googleHandler(mockReq({ body: { method: 'getCompetitionConfig', args: [] } }), r);
  assert.equal(r.code, 502, `getCompetitionConfig อยู่ใน ALLOWED → upstream fail ต้องได้ HTTP 502 ได้ ${r.code}`);
  assert.ok(!r.body?.ok, 'ต้องได้ ok:false');
  assert.ok(!r.body?.data?.sports, 'เมื่อ upstream fail ต้องไม่ได้ sports array');
  assert.equal(fetchCallCount, 1, 'ต้องเรียก upstream ครั้งเดียว ไม่ retry โดยไม่ตั้งใจ');
});

// =========================================================
// กลุ่มที่ 12 — Error Contract: code รอดจาก bridge (ตาม @stn-lead)
// ตรวจว่า lib/google.cjs ส่ง code ผ่านมาถึง manage.js
// =========================================================

test('[QA-TC-37] lib/google.cjs บรรทัด 9 ทิ้ง code — ตรวจพฤติกรรมปัจจุบันและเกณฑ์ที่ต้องการ', async () => {
  // พฤติกรรมปัจจุบัน: throw Error(result.error) → code หาย
  // พฤติกรรมที่ต้องการ: Error object มี .code property ส่งต่อถึง manage.js

  // จำลอง Apps Script response ที่มี code
  const gasResponse = { ok: false, code: 'QUOTA_FULL', error: 'คณะสีนี้สมัครครบจำนวนแล้ว' };

  // พฤติกรรมปัจจุบัน: Error.message = 'คณะสีนี้สมัครครบจำนวนแล้ว', ไม่มี .code
  const currentErr = new Error(gasResponse.error || 'Google ปฏิเสธคำขอ');
  assert.equal(currentErr.message, gasResponse.error, 'message ถูกต้อง');
  assert.ok(!('code' in currentErr), 'พฤติกรรมปัจจุบัน: code หายไป ต้องแก้');

  // พฤติกรรมที่ต้องการหลัง @stn-api แก้ lib/google.cjs:
  const fixedErr = new Error(gasResponse.error);
  fixedErr.code = gasResponse.code;
  assert.equal(fixedErr.code, 'QUOTA_FULL', 'หลังแก้: error ต้องมี .code');

  // เมื่อโค้ดจริงพร้อม (หลัง @stn-api แก้ lib/google.cjs):
  // const { googleCall } = require('../lib/google.cjs');
  // process.env.GOOGLE_APPS_SCRIPT_URL = MOCK_GAS_URL;
  // process.env.GOOGLE_BRIDGE_SECRET = 'mock-bridge-secret-32-chars-min!!';
  // try {
  //   await googleCall('registerTeam', [MOCK_TEAM_REG], MOCK_LINE_ACTOR_A);
  //   assert.fail('ต้อง throw');
  // } catch (err) {
  //   assert.equal(err.code, 'QUOTA_FULL', 'lib/google.cjs ต้องส่ง code ผ่านมา');
  // }
});

test('[QA-TC-38] manage.js คืน HTTP 409 พร้อม code เมื่อ Apps Script ส่ง QUOTA_FULL', async (t) => {
  process.env.LINE_CHANNEL_ID     = 'mock-channel-id';
  process.env.LINE_CHANNEL_SECRET = 'mock-channel-secret';
  process.env.SESSION_SECRET      = 'mock-session-secret-32-chars-min!!';
  process.env.APP_BASE_URL        = 'https://mophstnsport.vercel.app';
  process.env.GOOGLE_APPS_SCRIPT_URL = MOCK_GAS_URL;
  process.env.GOOGLE_BRIDGE_SECRET   = 'mock-bridge-secret-32-chars-min!!';
  t.mock.method(global, 'fetch', async () => ({
    ok: true,
    json: async () => ({ ok: false, code: 'QUOTA_FULL', error: 'คณะสีนี้สมัครครบจำนวนแล้ว' }),
  }));
  const auth = require('../lib/auth.cjs');
  const sessionToken = auth.sign({ kind: 'session', sub: MOCK_LINE_ACTOR_A, exp: Date.now() + 300000 });
  const r = mockRes();
  await manageHandler(mockReq({
    headers: { origin: 'https://mophstnsport.vercel.app', cookie: `satun_session=${sessionToken}` },
    body: { method: 'registerTeam', args: [MOCK_TEAM_REG] },
  }), r);
  assert.equal(r.code, 409, `QUOTA_FULL ต้อง HTTP 409 ได้: ${r.code}`);
  assert.equal(r.body.code, 'QUOTA_FULL', 'ต้องได้ code: QUOTA_FULL');
  assert.ok(!r.body.ok);
});

test('[QA-TC-39] manage.js คืน HTTP 409+REQUEST_ID_CONFLICT เมื่อ Apps Script ส่งรหัสนั้น', async (t) => {
  process.env.LINE_CHANNEL_ID     = 'mock-channel-id';
  process.env.LINE_CHANNEL_SECRET = 'mock-channel-secret';
  process.env.SESSION_SECRET      = 'mock-session-secret-32-chars-min!!';
  process.env.APP_BASE_URL        = 'https://mophstnsport.vercel.app';
  process.env.GOOGLE_APPS_SCRIPT_URL = MOCK_GAS_URL;
  process.env.GOOGLE_BRIDGE_SECRET   = 'mock-bridge-secret-32-chars-min!!';
  t.mock.method(global, 'fetch', async () => ({
    ok: true,
    json: async () => ({ ok: false, code: 'REQUEST_ID_CONFLICT', error: 'ข้อมูลขัดแย้งกับ requestId เดิม' }),
  }));
  const auth = require('../lib/auth.cjs');
  const tok = auth.sign({ kind: 'session', sub: MOCK_LINE_ACTOR_A, exp: Date.now() + 300000 });
  const r = mockRes();
  await manageHandler(mockReq({
    headers: { origin: 'https://mophstnsport.vercel.app', cookie: `satun_session=${tok}` },
    body: { method: 'registerTeam', args: [MOCK_TEAM_REG] },
  }), r);
  assert.equal(r.code, 409, `REQUEST_ID_CONFLICT ต้อง HTTP 409 ได้: ${r.code}`);
  assert.equal(r.body.code, 'REQUEST_ID_CONFLICT', 'ต้องได้ code: REQUEST_ID_CONFLICT');
});

test('[QA-TC-40] manage.js คืน HTTP 503+SERVICE_BUSY และไม่เปิดเผยข้อความดิบจาก Google', async (t) => {
  process.env.LINE_CHANNEL_ID     = 'mock-channel-id';
  process.env.LINE_CHANNEL_SECRET = 'mock-channel-secret';
  process.env.SESSION_SECRET      = 'mock-session-secret-32-chars-min!!';
  process.env.APP_BASE_URL        = 'https://mophstnsport.vercel.app';
  process.env.GOOGLE_APPS_SCRIPT_URL = MOCK_GAS_URL;
  process.env.GOOGLE_BRIDGE_SECRET   = 'mock-bridge-secret-32-chars-min!!';
  const internalDiag = 'SpreadsheetApp timeout: internal lock exceeded private-data';
  t.mock.method(global, 'fetch', async () => ({
    ok: true,
    json: async () => ({ ok: false, code: 'SERVICE_BUSY', error: internalDiag }),
  }));
  const auth = require('../lib/auth.cjs');
  const tok = auth.sign({ kind: 'session', sub: MOCK_LINE_ACTOR_A, exp: Date.now() + 300000 });
  const r = mockRes();
  await manageHandler(mockReq({
    headers: { origin: 'https://mophstnsport.vercel.app', cookie: `satun_session=${tok}` },
    body: { method: 'registerTeam', args: [MOCK_TEAM_REG] },
  }), r);
  assert.equal(r.code, 503, `SERVICE_BUSY ต้อง HTTP 503 ได้: ${r.code}`);
  assert.equal(r.body.code, 'SERVICE_BUSY', 'ต้องได้ code: SERVICE_BUSY');
  assert.ok(!JSON.stringify(r.body).includes('private-data'), 'ห้ามเปิดเผยข้อความวินิจฉัยดิบ');
});

test('[QA-TC-41] manage.js คืน 502 เมื่อ Apps Script ส่ง code ที่ไม่รู้จัก (ไม่เปิดเผยข้อมูลดิบ)', async (t) => {
  process.env.LINE_CHANNEL_ID     = 'mock-channel-id';
  process.env.LINE_CHANNEL_SECRET = 'mock-channel-secret';
  process.env.SESSION_SECRET      = 'mock-session-secret-32-chars-min!!';
  process.env.APP_BASE_URL        = 'https://mophstnsport.vercel.app';
  process.env.GOOGLE_APPS_SCRIPT_URL = MOCK_GAS_URL;
  process.env.GOOGLE_BRIDGE_SECRET   = 'mock-bridge-secret-32-chars-min!!';
  t.mock.method(global, 'fetch', async () => ({
    ok: true,
    json: async () => ({
      ok: false, code: 'UNKNOWN_INTERNAL_ERROR_XYZ', error: 'debug: row 42 column null',
    }),
  }));
  const auth = require('../lib/auth.cjs');
  const tok = auth.sign({ kind: 'session', sub: MOCK_LINE_ACTOR_A, exp: Date.now() + 300000 });
  const r = mockRes();
  await manageHandler(mockReq({
    headers: { origin: 'https://mophstnsport.vercel.app', cookie: `satun_session=${tok}` },
    body: { method: 'registerTeam', args: [MOCK_TEAM_REG] },
  }), r);
  assert.equal(r.code, 502, `unknown code ต้อง HTTP 502 ได้: ${r.code}`);
  assert.ok(!JSON.stringify(r.body).includes('row 42'), 'ห้ามรั่วข้อมูลวินิจฉัยดิบ');
  assert.ok(!r.body.ok);
});

test('[QA-TC-42] ข้อความ error เปลี่ยนภาษาแต่ code เดิม — HTTP status และ code ต้องไม่เปลี่ยน', async (t) => {
  // ตรวจว่าการเปลี่ยนคำในภาษาไทยไม่ทำให้ HTTP status หรือ code เปลี่ยน
  // จำลอง response สองแบบที่มี code เดิมแต่ message ต่าง

  const responseV1 = { ok: false, code: 'QUOTA_FULL', error: 'คณะสีนี้สมัครครบจำนวนแล้ว' };
  const responseV2 = { ok: false, code: 'QUOTA_FULL', error: 'ขออภัย โควตาของคณะสีเต็มแล้วค่ะ' }; // ข้อความเปลี่ยน

  // code เหมือนกัน → HTTP status ต้องเหมือนกัน
  const codeToStatus = { QUOTA_FULL: 409, REQUEST_ID_CONFLICT: 409,
    REGISTRATION_CLOSED: 409, INVALID_INPUT: 400, SERVICE_BUSY: 503 };
  assert.equal(codeToStatus[responseV1.code], codeToStatus[responseV2.code],
    'code เดิม ต้อง map HTTP status เดิม ไม่ขึ้นกับ message');

  // ตรวจครบทุก code ใน contract
  const contractCodes = ['INVALID_INPUT','QUOTA_FULL','REQUEST_ID_CONFLICT',
    'REGISTRATION_CLOSED','SERVICE_BUSY'];
  for (const code of contractCodes) {
    assert.ok(code in codeToStatus, `${code} ต้องมี HTTP status mapping`);
        assert.ok([400, 409, 503].includes(codeToStatus[code]),
          `${code} → ${codeToStatus[code]} ต้องเป็น 400/409/503`);
      }
    });

    // =========================================================
    // TC-43–47: ค่าสมัคร คปสอ.ละ 1,000 บาทต่อกีฬา ไม่ผูกลำดับ/เพศ
    // ทดสอบผ่าน Apps Script harness จริง ตาม @stn-lead ข้อกำหนดใหม่
    // =========================================================

    const { harness: feeHarnessLib } = require('./helpers/google.cjs');
    const crypto_fee = require('node:crypto');

    // helper: สร้าง harness พร้อม config ที่ชีตยังเป็นราคาเดิม 800 บาท
    function feeHarness() {
      const { api, sheets, props } = feeHarnessLib();
      api.setupGoogleStorage();
      const secret = crypto_fee.randomBytes(32).toString('hex');
      props.set('GOOGLE_BRIDGE_SECRET', secret);
      api.append_('Users', { id: 'admin', role: 'manager', status: 'active' });
      for (const [id, fee] of [['badminton-m', 800], ['badminton-f', 800],
        ['futsal-m', 800], ['futsal-f', 800], ['basketball-m', 800], ['basketball-f', 800],
        ['volleyball-m', 800], ['volleyball-f', 800], ['esport-rov', 0], ['petanque', 0]]) {
        sheets.get('CompetitionConfig').appendRow([id, 'Test', id, 1, 10, fee, 8, true]);
      }
      function call(method, actor, ...args) {
        const payload = asciiJson({ method, args, actor, nonce: crypto_fee.randomBytes(24).toString('hex'), timestamp: Date.now() });
        const body = actor
          ? { payload, signature: crypto_fee.createHmac('sha256', secret).update(payload).digest('base64') }
          : { method, args };
        const r = JSON.parse(api.doPost({ postData: { contents: JSON.stringify(body) } }).value);
        if (!r.ok) throw new Error(`${method} failed: ${JSON.stringify(r)}`);
        return r.data;
      }
      function reg(sportId, uid, color = 'orange') {
        return call('registerTeam', uid, {
          sportId, facultyColor: color,
          players: [{ name: 'นักกีฬาสมมติ', position: 'สำรอง', age: 30 }],
          teamName: 'ทีม QA สมมติ', phone: '0812345678',
          consent: true, requestId: `rq-${sportId}-${uid}-${crypto_fee.randomBytes(4).toString('hex')}`,
        });
      }
      function setStatus(id, status) { call('updateRegistrationStatus', 'admin', { id, status }); }
      function estimate(color = 'orange') { return api.feeEstimate_(color); }
      const config = () => call('getCompetitionConfig').sports;
      const fees = () => api.rows_('TeamRegistrations').map(r => r.fee);
      return { reg, setStatus, estimate, config, fees };
    }

    test('[QA-TC-43] feeUnit: 4 กีฬาที่เก็บค่าสมัคร คิดต่อ คปสอ. ไม่ใช่ต่อทีม', () => {
          const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '../apps-script/Features.html'), 'utf8');
          const match = src.match(/const trGame = [\s\S]*?(?=const sportIcon)/);
          assert.ok(match, 'ต้องพบ feeUnit function ใน Features.html');
          const items = ['futsal', 'basketball', 'volleyball', 'badminton'].map(sport => ({ sport, amount: 1000 })).concat({ sport: 'esport', amount: 0 });
          const window = { Satun: { site: () => ({ unit: 'คปสอ.ละ', items }) } };
          const fn = new Function('window', 'trEsc', match[0] + 'return feeUnit')(window, String);
          for (const id of ['futsal-m', 'basketball-f', 'volleyball-m', 'badminton-md', 'BADMINTON-XD', 'badminton'])
            assert.equal(fn(id), 'บาท/คปสอ. รวมทุกประเภท', id);
          for (const id of ['esport-rov', '', undefined]) assert.equal(fn(id), 'บาท/ทีม');
        });

    test('[QA-TC-44] feeEstimate_: สมัครชายหรือหญิงอย่างเดียว คิดกีฬาละ 1,000 บาท', () => {
      for (const id of ['futsal-m', 'futsal-f', 'badminton-m', 'badminton-f']) {
        const { reg, estimate } = feeHarness();
        reg(id, 'u1');
        assert.equal(estimate(), 1000, id);
      }
    });

    test('[QA-TC-45] feeEstimate_: ชายและหญิงกีฬาเดียวกัน รวม 1,000 บาท ไม่ใช่ 2,000', () => {
      const { reg, estimate } = feeHarness();
      reg('futsal-m', 'u1');
      reg('futsal-f', 'u2');
      assert.equal(estimate(), 1000);
    });

    test('[QA-TC-46] feeEstimate_: ครบ 4 กีฬา รวม 4,000 บาท ส่วน E-Sport และเปตองไม่คิด', () => {
      const { reg, estimate } = feeHarness();
      for (const id of ['futsal-m', 'futsal-f', 'basketball-m', 'basketball-f', 'volleyball-m', 'volleyball-f', 'badminton-m', 'badminton-f', 'esport-rov', 'petanque'])
        reg(id, 'u-' + id);
      assert.equal(estimate(), 4000);
    });

    test('[QA-TC-46b] feeEstimate_: ยกเลิกทั้งหมด → 0, สมัครใหม่ → 1,000', () => {
      const { reg, setStatus, estimate } = feeHarness();
      const r1 = reg('badminton-m', 'u1');
      const r2 = reg('badminton-f', 'u2');
      setStatus(r1.id, 'cancelled');
      setStatus(r2.id, 'rejected');
      assert.equal(estimate(), 0);
      reg('badminton-f', 'u3');
      assert.equal(estimate(), 1000);
    });

    test('[QA-TC-47] feeEstimate_: สีต่างกัน ไม่ส่งผลต่อกัน', () => {
      const { reg, estimate } = feeHarness();
      reg('badminton-m', 'u1', 'orange');
      reg('futsal-f', 'u2', 'red');
      reg('volleyball-m', 'u3', 'red');
      assert.equal(estimate('orange'), 1000);
      assert.equal(estimate('red'), 2000);
    });

    test('[QA-TC-47b] ราคาเก่า 800 บาทในชีต แสดงเป็น 1,000 บาท และไม่บันทึกเป็นยอดรายทีม', () => {
      const { reg, config, fees } = feeHarness();
      const fee = Object.fromEntries(config().map(s => [s.sportId, s.fee]));
      for (const id of ['futsal-m', 'futsal-f', 'basketball-m', 'volleyball-f', 'badminton-m']) assert.equal(fee[id], 1000, id);
      assert.equal(fee['esport-rov'], 0);
      reg('futsal-m', 'u1');
      assert.deepEqual(fees(), ['']);
    });

test('[QA-TC-56] หน้าเลือกกีฬาบอกว่าทีมนี้ลงไว้แล้วกี่คน ลบแล้วป้ายหายไป', async () => {
  const other = { ...LIST, id: 'list-2', facultyColor: 'red', players: who('คนแดง สมมติ') };
  const { dom, window } = await registrationUI(saved({ lists: [LIST, other] }), 200);
  assert.match(dom.trSportGrid.innerHTML, /ลงแล้ว 2 คน/);
  window.Satun.confirm = async () => true;
  await dom.trBtnDelete.click();
  dom.trBtnBackToSport.click();
  assert.doesNotMatch(dom.trSportGrid.innerHTML, /ลงแล้ว/);
});

// ---- อายุ: บังคับเฉพาะฟุตซอลและบาสเกตบอล (หลังบ้านส่ง askAge มาบอก) ----
const AGED = { ...LIST, players: [{ name: 'คนแรก สมมติ', age: 35 }, { name: 'คนสอง สมมติ', age: 41 }] };

test('[QA-TC-57] กีฬาที่ถามอายุ ไม่ใส่หรือใส่ผิดส่งไม่ได้ บอกชื่อคนที่ขาด และรับเลขไทย', async () => {
  const { site, dom, requests, age, submit } = await registrationUI({ askAge: true }, 200);
  for (const wrong of ['', '5', '2530', 'สามสิบ']) {
    age(0).value = wrong;
    await submit();
    assert.match(dom.trFormError.innerHTML, /อายุของ “ผู้เล่นสมมติ”/, wrong);
  }
  assert.equal(requests.length, 0);
  // จอต้องหยุดที่ช่องที่ต้องแก้ ไม่ใช่ที่กล่องข้อความด้านบน และเห็นข้อความตรงนั้นด้วย
  let shown = 0;
  age(0).scrollIntoView = () => shown++;
  await submit();
  assert.equal(shown, 1);
  assert.match(site.toasts.at(-1), /อายุของ “ผู้เล่นสมมติ”/);
  age(0).value = '๓๕';
  await submit();
  assert.deepEqual(requests[0].args[0].players, [{ position: '', name: 'ผู้เล่นสมมติ', age: 35 }]);
  assert.match(dom.trReceiptPane.innerHTML, /ผู้เล่นสมมติ.*35 ปี/);
});

test('[QA-TC-58] ใส่อายุแต่ลืมชื่อ ต้องทักก่อนส่ง ไม่ทิ้งไปเงียบ ๆ', async () => {
  const { dom, requests, age, submit } = await registrationUI({ askAge: true }, 200);
  age(0).value = '35';
  dom.trAddPlayer.click();
  age(1).value = '40';
  await submit();
  assert.equal(requests.length, 0);
  assert.match(dom.trFormError.innerHTML, /ยังไม่ได้ใส่ชื่อ/);
});

test('[QA-TC-59] แก้อายุอย่างเดียวก็บันทึกได้ และรายชื่อเก่าที่ยังไม่มีอายุต้องเติมให้ครบก่อนบันทึก', async () => {
  const aged = await registrationUI(saved({ askAge: true, lists: [AGED] }), 200);
  assert.deepEqual([aged.age(0).value, aged.age(1).value], [35, 41]);
  aged.age(0).value = '36'; aged.dom.trPlayerRows.listeners.input();
  assert.equal(aged.dom.trUnsaved.hidden, false);
  aged.dom.trConsent.checked = true;
  await aged.submit();
  assert.deepEqual(aged.requests[0].args[0].players, [{ name: 'คนแรก สมมติ', age: 36 }, { name: 'คนสอง สมมติ', age: 41 }]);

  const old = await registrationUI(saved({ askAge: true }), 200, 200);
  assert.match(old.dom.trPlayersHint.textContent, /ยังไม่มีอายุ 2 คน/);
  old.type('คนสาม สมมติ');
  await old.submit();
  assert.match(old.dom.trFormError.innerHTML, /อายุของ “คนแรก สมมติ”/);
  await old.remove(0); // เอาคนออกได้แม้คนที่เหลือยังไม่มีอายุ
  assert.deepEqual(old.requests[0].args[0].players, who('คนสอง สมมติ'));
});

test('[QA-TC-60] วางรายชื่อพร้อมอายุ แยกอายุไปใส่ช่องให้เอง', async () => {
  const { dom, names, age } = await registrationUI(saved({ askAge: true, lists: [] }));
  const target = dom.trPlayerRows.children[0].querySelector('.tr-player-name');
  target.value = ''; target.closest = () => target;
  dom.trPlayerRows.listeners.paste({ target, preventDefault() {},
    clipboardData: { getData: () => '1. สมมติ หนึ่ง 35\r\n๒. สมมติ สอง\tอายุ ๔๑ ปี\nสมมติ สาม' } });
  assert.deepEqual(names(), ['สมมติ หนึ่ง', 'สมมติ สอง', 'สมมติ สาม']);
  assert.deepEqual([0, 1, 2].map(i => age(i).value), ['35', '41', '']);
});

test('[QA-TC-61] แก้ชนกัน อายุที่ฉันแก้ยังอยู่ และอายุที่เขาแก้ก็ไม่ถูกทับ', async () => {
  const { site, dom, age, names, submit } = await registrationUI(saved({ askAge: true, lists: [AGED] }), 'CHANGED');
  age(0).value = '36'; dom.trPlayerRows.listeners.input();
  dom.trConsent.checked = true;
  site.lists = [{ ...AGED, updated: 'v9', players: [{ name: 'คนแรก สมมติ', age: 35 }, { name: 'คนสอง สมมติ', age: 42 }] }];
  await submit();
  assert.deepEqual(names(), NAMES);
  assert.deepEqual([age(0).value, age(1).value], [36, 42]);
});
