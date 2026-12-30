# Manage All Content Implementation Plan

**Goal:** managers and the owner edit the programme and everything the site shows from the staff dashboard.
**Spec:** `docs/superpowers/specs/2026-12-30-manage-all-content-design.md` — ทำในเซสชันเดียวแบบ test-first

## Interfaces

Sheet `SiteContent`: `key,value,updated,actor`. Sections: `venues`, `fees`, `teams`, `entry`, `calendar`, `welcome`, `texts`, `images`, `rules:<sportId>`.

Apps Script (`apps-script/Content.gs` ใหม่): `siteContent_() → {section:value}`, `saveContent({section,value|null,updated}) → {updated}`,
`uploadFile({file:{mimeType,base64,name}}) → {id}`, `getSiteFile(id) → {mimeType,name,base64}`, `teams_()`, `unitRate_(sportId)`,
`saveEvents({events})`, `deleteEvents({keys})`, `restoreEvents({keys})`, `deleteNews({id})`, `restoreNews({id})`, `addSport`, `deleteSport({id})`, `saveCompetition`, `deleteCompetition({sportId})`.
Public: `getPublicData().content`, `getSiteContent`, `getSiteFile`. HTTP: `GET /api/content`, `GET /api/file?id=`.
Page: `window.Satun.content/defaults/picture/art`; dashboard: `window.SatunPanes[id].draw(context)`.

## Tasks

- [ ] 1. Programme backend: bulk save, soft delete, restore — `tests/manage-events.test.cjs`
- [ ] 2. Content store, validation, conflicts, files — `tests/site-content.test.cjs`
- [ ] 3. Fees, teams, entry settings, sports, news deletion — same files
- [ ] 4. Vercel routes — `tests/vercel-content.test.cjs`
- [ ] 5. Public page draws from content, escapes it — `tests/page-content.test.cjs`
- [ ] 6. Dashboard panes — `tests/manage-panes.test.cjs`, browser run `tests/manage-browser.cjs`
- [ ] 7. README, VERCEL-SETUP

## Review Focus

- Sheet `Events` ว่าง (ใช้ SEED): บันทึกคู่เดียวต้องไม่ทำให้คู่อื่นหายจากเว็บ
- ลบทุกคู่แล้ว เว็บต้องไม่กลับไปแสดงวันแบบเก่า
- `<script>` ในข้อความ สถานที่ หรือกติกา ต้องแสดงเป็นตัวหนังสือ
- ชีต/แท็บยังไม่มีหรือ JSON ในช่องพัง ต้องใช้ค่าเริ่มต้น ไม่ใช่เว็บล่ม
- หน้าเว็บใหม่กับ Apps Script รุ่นเดิม ต้องแสดงเหมือนเดิม
