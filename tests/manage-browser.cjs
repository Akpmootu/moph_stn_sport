// Drives the staff dashboard and the public pages in Chromium against the mocked Google backend.
// Run `npm run build` first, then: node tests/manage-browser.cjs [folder for screenshots]
// PART=1/3, 2/3 or 3/3 runs one share of the steps, each on its own backend, so the shares can run side by side.
const {chromium}=require('playwright');const fs=require('node:fs'),http=require('node:http'),path=require('node:path'),assert=require('node:assert/strict');
const {harness}=require('./helpers/google.cjs');const auth=require('../lib/auth.cjs');
const shots=process.argv[2];
const PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64');
(async()=>{
 const h=harness();h.api.setupGoogleStorage();
 Object.assign(process.env,{GOOGLE_APPS_SCRIPT_URL:'https://script.google.com/macros/s/testdeployment/exec',GOOGLE_BRIDGE_SECRET:'test-bridge-secret-at-least-32-characters',SESSION_SECRET:'session-secret-at-least-32-characters',APP_BASE_URL:'https://mophstnsport.vercel.app',LINE_CHANNEL_ID:'123456',LINE_CHANNEL_SECRET:'test-only'});h.props.set('GOOGLE_BRIDGE_SECRET',process.env.GOOGLE_BRIDGE_SECRET);
 for(const [id,role,status] of [['own','owner','active'],['mgr','manager','active'],['ref','scorer','active'],['wait','scorer','pending'],['off','manager','disabled'],['new','viewer','active']])h.api.append_('Users',{id,lineName:'บัญชี '+id,picture:'',role,status,created:'',updated:''});
 h.as('');
 let fail='',slow='',old=false;
 // What the earlier Google code does not know: commands it refuses, and parts it leaves out of its answers.
 const LATER=new Set(['getSiteContent','saveContent','uploadFile','saveEvents','deleteEvents','restoreEvents','deleteNews','restoreNews','addSport','deleteSport','saveCompetition','deleteCompetition']),refused=[];
 global.fetch=async(url,options)=>{
  const sent=JSON.parse(options.body),{method}=sent.payload?JSON.parse(sent.payload):sent;if(fail===method)throw Error('unavailable');if(slow===method)await new Promise(done=>setTimeout(done,700));
  if(old&&LATER.has(method)){refused.push(method);return {ok:true,json:async()=>({ok:false,error:'Unsupported management operation'})}}
  const result=JSON.parse(h.api.doPost({postData:{contents:options.body}}).value);
  if(old&&result.data){delete result.data.content;delete result.data.contentUpdated;delete result.data.news;delete result.data.competition}
  return {ok:true,json:async()=>result};
 };
 const routes=Object.fromEntries(['google','manage','content','file','auth/session','auth/logout'].map(name=>['/api/'+name,require('../api/'+name)]));
 const TYPE={js:'text/javascript',svg:'image/svg+xml',webp:'image/webp'};
 const server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://x');
  if(routes[url.pathname]){
   const chunks=[];for await(const chunk of req)chunks.push(chunk);if(chunks.length)req.body=JSON.parse(Buffer.concat(chunks));
   if(req.headers.origin)req.headers.origin=process.env.APP_BASE_URL;req.query=Object.fromEntries(url.searchParams);
   res.status=n=>{res.statusCode=n;return res};res.send=body=>res.end(body);res.json=data=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data))};
   return routes[url.pathname](req,res);
  }
  const file=/^\/(assets|icons)\/|\.(js|ico|webmanifest)$/.test(url.pathname)?'public'+url.pathname:'public/index.html';
  if(!fs.existsSync(file)){res.statusCode=404;return res.end()}
  res.setHeader('Content-Type',TYPE[file.split('.').pop()]||'text/html; charset=utf-8');res.end(fs.readFileSync(file));
 });await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+server.address().port,browser=await chromium.launch(),errors=[];
 async function visit(actor,{width=1280,height=860}={}){
  const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:2,serviceWorkers:'block'}),page=await context.newPage();page.setDefaultTimeout(6000);
  page.on('pageerror',e=>errors.push(`${actor}: ${e.message}`));page.on('dialog',d=>d.accept());
  await page.clock.install({time:new Date('2026-12-30T03:00:00Z')});
  if(actor)await context.addCookies([{name:'satun_session',value:auth.sign({kind:'session',sub:actor,exp:Date.now()+36e5}),url:base}]);
  return page;
 }
 const admin=async(page,tab='')=>{await page.goto(base+'/#manager'+(tab?'?tab='+tab:''));await page.waitForSelector('#adminApp .a-shell')};
 const open=async(page,tab)=>{if(await page.locator(`.a-shell > .a-side [data-tab="${tab}"]`).isVisible())await page.click(`.a-shell > .a-side [data-tab="${tab}"]`);else{await page.click('[data-menu]');await page.click(`#adminMenu [data-tab="${tab}"]`)}await page.waitForSelector('#pane-'+tab+':visible')};
 const saved=(page,text)=>page.waitForFunction(t=>document.querySelector('.toast.show, #toast')?.textContent.includes(t),text);
 const fits=page=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);
 const shot=async(page,name,options)=>{if(shots)await page.screenshot({path:path.join(shots,name+'.png'),...options})};
 const event=key=>h.api.rows_('Events').find(e=>e.eventKey===key);
 const [part,parts]=(process.env.PART||'1/1').split('/').map(Number);let steps=0;
 const step=async(name,work)=>{if(steps++%parts!==part-1)return;await work();console.log('ok - '+name)};
 try{
  await step('visitors read every page without signing in, and the staff page asks for LINE',async()=>{
   const page=await visit('');await page.goto(base);await page.waitForFunction(()=>document.querySelectorAll('.sportcard').length>=7);
   await page.waitForSelector('#welcome[open]');assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('[data-pic],[data-same-pic]')].filter(i=>!/^\/?assets\//.test(i.getAttribute('src'))).map(i=>i.outerHTML)),[],'pictures nobody replaced stay as written');await page.keyboard.press('Escape');
   for(const route of ['schedule','results','rules','news','newsletter','register','team-reg','home']){await page.evaluate(r=>{location.hash=r},route);await page.waitForSelector('#view-'+route+':visible');assert.equal(await page.locator('a[href="/api/auth/line"]:visible').count(),0,route)}
   await page.goto(base+'/#manager');await page.waitForSelector('a[href="/api/auth/line"]:visible');assert.equal(await page.locator('.a-shell').count(),0);await page.context().close();
  });
  await step('each account sees only what it may use',async()=>{
   for(const [actor,text] of [['wait',/รอการอนุมัติ/],['off',/ปิดการใช้งาน/],['new',/สมัครเป็นกรรมการ/]]){const page=await visit(actor);await page.goto(base+'/#manager');await page.waitForFunction(()=>!document.querySelector('#adminApp').textContent.includes('กำลังตรวจสอบ')&&document.querySelector('.a-gate'));assert.match(await page.locator('#adminApp').textContent(),text);assert.equal(await page.locator('.a-shell').count(),0);await page.context().close()}
   for(const [actor,count] of [['ref',3],['mgr',14],['own',16]]){const page=await visit(actor);await admin(page);assert.equal(await page.locator('.a-shell > .a-side [data-tab]').count(),count,actor);await page.context().close()}
  });
  const page=await visit('mgr');await admin(page,'events');
  await step('add, copy, edit, move together, delete and restore matches',async()=>{
   await page.waitForSelector('.m-rows li');await shot(page,'events-1280');
   await page.click('[data-ev-new]');const f=name=>page.locator(`#editSheet [name="${name}"]`);
   await f('sport').selectOption('futsal');await f('category').fill('ฟุตซอลหญิง');await f('round').fill('รอบแรก สาย A');await f('sideA').fill('คปสอ.ละงู');await f('sideB').fill('รพ.สตูล');
   assert.equal(await f('no').inputValue(),'33');await f('day').fill('2027-01-06');await f('no').fill('1');
   await page.click('#editSheet [type=submit]');await page.waitForFunction(()=>/มีคู่ที่ 1 อยู่แล้ว/.test(document.querySelector('#editSheet .a-error').textContent));
   assert.equal(await f('sideA').inputValue(),'คปสอ.ละงู');await f('no').fill('99');await shot(page,'event-sheet-1280');
   await page.click('#editSheet [type=submit]');await page.waitForSelector('#editSheet:not([open])',{state:'attached'});
   const made=h.api.rows_('Events').at(-1);assert.equal(made.label,'ฟุตซอลหญิง คู่ที่ 99 (รอบแรก สาย A): คปสอ.ละงู พบ รพ.สตูล');assert.equal(made.startsAt,'2027-01-06T00:00:00+07:00');assert.equal(made.venue,'รอประกาศสถานที่');
   await page.waitForSelector(`[data-ev-edit="${made.eventKey}"]`);await page.click(`[data-ev-edit="${made.eventKey}"]`);await f('time').fill('09:30');await page.click('#editSheet [type=submit]');await page.waitForSelector('#editSheet:not([open])',{state:'attached'});
   assert.equal(event(made.eventKey).startsAt,'2027-01-06T09:30:00+07:00');
   await page.waitForFunction(k=>document.querySelector(`[data-ev-edit="${k}"]`)?.textContent.includes('09.30'),made.eventKey);
   await page.click(`[data-ev-edit="${made.eventKey}"]`);await page.click('[data-copy]');assert.equal(await f('no').inputValue(),'100');await f('no').fill('101');await page.click('#editSheet [type=submit]');await page.waitForSelector('#editSheet:not([open])',{state:'attached'});
   await page.fill('#evFind','คู่ที่ 1');await page.fill('#evFind','');
   const copy=h.api.rows_('Events').at(-1);assert.match(copy.label,/คู่ที่ 101 /);
   for(const key of [made.eventKey,copy.eventKey])await page.check(`[data-pick="${key}"]`);
   await shot(page,'events-selected-1280');await page.click('[data-ev-many]');await f('day').fill('2027-01-07');await f('shift').fill('45');await f('where').selectOption('name');await f('venue').fill('สนามทดลอง');await page.click('#editSheet [type=submit]');await page.waitForSelector('#editSheet:not([open])',{state:'attached'});
   for(const key of [made.eventKey,copy.eventKey]){assert.equal(event(key).startsAt,'2027-01-07T10:15:00+07:00');assert.equal(event(key).venue,'สนามทดลอง')}
   assert.equal(await page.locator('#evCount').textContent(),'เลือก 2 รายการ');await page.click('[data-ev-drop]');await page.getByRole('button',{name:'ลบ',exact:true}).last().click();
   await page.waitForSelector('[data-ev-gone="1"]');assert.equal(event(copy.eventKey).status,'deleted');
   await page.click('[data-ev-gone="1"]');await page.click(`[data-ev-back="${made.eventKey}"]`);await saved(page,'กู้คืนแล้ว');assert.equal(event(made.eventKey).status,'scheduled');
   const visitor=await visit('');await visitor.goto(base+'/#schedule');await visitor.waitForFunction(()=>window.Satun?.events?.length>50);const keys=await visitor.evaluate(()=>window.Satun.events.map(e=>e.key));assert.ok(keys.includes(made.eventKey)&&!keys.includes(copy.eventKey));await visitor.context().close();
  });
  await step('a new place for several matches keeps the court of each',async()=>{
   const page=await visit('mgr');await admin(page,'events');await page.waitForSelector('.m-rows li');
   for(const key of ['badminton-2570-xd1','badminton-2570-xd2'])await page.check(`[data-pick="${key}"]`);
   const move=async(where,name)=>{await page.click('[data-ev-many]');await page.selectOption('#editSheet [name="where"]',where);if(name)await page.fill('#editSheet [name="venue"]',name);await page.click('#editSheet [type=submit]');await page.waitForSelector('#editSheet:not([open])',{state:'attached'});return ['xd1','xd2'].map(k=>event('badminton-2570-'+k).venue)};
   assert.deepEqual(await move('name','โรงยิมทดลอง'),['โรงยิมทดลอง สนามที่ 1','โรงยิมทดลอง สนามที่ 2']);
   for(const key of ['badminton-2570-xd1','badminton-2570-xd2'])if(!await page.isChecked(`[data-pick="${key}"]`))await page.check(`[data-pick="${key}"]`);
   assert.deepEqual(await move('own'),['สนามที่ 1','สนามที่ 2']);await page.context().close();
  });
  await step('typing survives a failed save and Esc asks first',async()=>{
   await open(page,'events');if(await page.locator('[data-ev-gone=""]').count())await page.click('[data-ev-gone=""]');await page.locator('[data-ev-edit]').first().click();const venue=page.locator('#editSheet [name=venue]');await venue.fill('ยังไม่ส่ง');
   fail='saveEvent';await page.click('#editSheet [type=submit]');await page.waitForFunction(()=>document.querySelector('#editSheet .a-error').textContent);assert.equal(await venue.inputValue(),'ยังไม่ส่ง');fail='';
   await page.keyboard.press('Escape');await page.getByRole('button',{name:'แก้ต่อ'}).click();assert.equal(await venue.inputValue(),'ยังไม่ส่ง');await page.keyboard.press('Escape');await page.getByRole('button',{name:'ปิด ไม่บันทึก'}).click();await page.waitForSelector('#editSheet:not([open])',{state:'attached'});
  });
  await step('every other pane opens with its content and saves',async()=>{
   for(const tab of ['colours','entry','news','sports','rules','venues','fees','site']){await open(page,tab);assert.ok((await page.locator('#pane-'+tab).textContent()).length>40,tab);assert.ok(await fits(page),tab);await shot(page,tab+'-1280',{fullPage:true})}
   // Saving a pane nobody changed keeps the site as it was.
   for(const tab of ['colours','entry','rules','venues','fees']){await open(page,tab);const before=await page.evaluate(()=>JSON.stringify([window.Satun.teams,window.Satun.site('venues'),window.Satun.site('fees'),window.Satun.site('rules:futsal'),window.Satun.site('entry')]));await page.locator(`#pane-${tab} .m-editor [type=submit]`).first().click();await saved(page,'บันทึกแล้ว');await page.waitForSelector(`#pane-${tab} [data-original]`);assert.deepEqual(JSON.parse(await page.evaluate(()=>JSON.stringify([window.Satun.teams,window.Satun.site('venues'),window.Satun.site('fees'),window.Satun.site('rules:futsal'),window.Satun.site('entry')]))),JSON.parse(before),tab)}
   await open(page,'fees');await page.locator('#pane-fees [data-f=amount]').first().fill('1200');assert.match(await page.locator('#feeSum').textContent(),/4,200/);await page.locator('#pane-fees .m-editor [type=submit]').click();await saved(page,'บันทึกแล้ว');await page.waitForFunction(()=>document.querySelector('#homeFeeList').textContent.includes('4,200'));
   await page.click('#pane-fees [data-original]');await page.getByRole('button',{name:'คืนค่าเริ่มต้น'}).last().click();await page.waitForFunction(()=>document.querySelector('#homeFeeList').textContent.includes('4,000'));
  });
  await step('texts change, hide and are never run; pictures replace and go back',async()=>{
   await open(page,'site');await page.click('[data-page="home"] summary');await page.fill('[name="home-title"]','<img src=x onerror=window.hacked=1>');await page.fill('[name="home-follow-note"]','');
   await page.locator('[data-section=texts] [type=submit]').click();await saved(page,'บันทึกแล้ว');
   assert.deepEqual(Object.keys(JSON.parse(h.api.rows_('SiteContent').find(r=>r.key==='texts').value)).sort(),['home-follow-note','home-title']);
   assert.equal(await page.locator('[data-page="home"]').getAttribute('open'),'');
   const figure=page.locator('#pane-site [data-picture="logo"]');await figure.locator('input').setInputFiles({name:'logo.png',mimeType:'image/png',buffer:PNG});await saved(page,'เปลี่ยนภาพแล้ว');
   const visitor=await visit('');await visitor.goto(base);await visitor.waitForFunction(()=>document.querySelector('[data-text="home-title"]').textContent.startsWith('<img'));
   assert.equal(await visitor.evaluate(()=>window.hacked),undefined);assert.ok(await visitor.locator('[data-text="home-follow-note"]').isHidden());
   await visitor.waitForFunction(()=>{const i=document.querySelector('[data-pic=logo]');return i.src.includes('/api/file?id=')&&i.naturalWidth===1});await visitor.context().close();
   await figure.locator('[data-picture-original]').click();await saved(page,'กลับไปใช้ภาพเดิม');
   await page.locator('[data-section=texts] [data-original]').click();await page.getByRole('button',{name:'คืนค่าเริ่มต้น'}).last().click();await page.waitForFunction(()=>!document.querySelector('[data-text="home-title"]').textContent.startsWith('<img'));
  });
  await step('two people editing one section: the second is told and keeps the typing',async()=>{
   const other=await visit('own');await admin(other,'venues');await open(page,'venues');
   await page.locator('#pane-venues [data-f=title]').first().fill('คนแรก');await page.locator('#pane-venues [type=submit]').click();await saved(page,'บันทึกแล้ว');
   const field=other.locator('#pane-venues [data-f=title]').first();await field.fill('คนที่สอง');await other.locator('#pane-venues [type=submit]').click();await other.waitForFunction(()=>/มีคนแก้/.test(document.querySelector('#pane-venues .m-save .a-error').textContent));assert.equal(await field.inputValue(),'คนที่สอง');
   assert.match(h.api.rows_('SiteContent').find(r=>r.key==='venues').value,/คนแรก/);await other.context().close();
  });
  await step('unsaved typing stays through the minute refresh and through other menus',async()=>{
   await open(page,'rules');const facts=page.locator('#pane-rules [name=facts]');await facts.fill('ยังพิมพ์ไม่เสร็จ');await page.clock.runFor(65000);await open(page,'news');await open(page,'rules');assert.equal(await facts.inputValue(),'ยังพิมพ์ไม่เสร็จ');
   await page.evaluate(()=>{location.hash='home'});await page.waitForSelector('#view-home:visible');await page.evaluate(()=>{location.hash='manager?tab=rules'});await page.waitForSelector('#pane-rules:visible');await page.waitForTimeout(500);assert.equal(await facts.inputValue(),'ยังพิมพ์ไม่เสร็จ');
   await page.selectOption('#rulesFor','volleyball');await page.getByRole('button',{name:'เปลี่ยน ไม่บันทึก'}).click();await page.waitForFunction(()=>document.querySelector('#pane-rules h2').textContent.includes('วอลเลย์บอล'));
  });
  await step('news, sports and entries can be added, changed and removed',async()=>{
   const close=()=>page.waitForSelector('#editSheet:not([open])',{state:'attached'}),f=name=>page.locator(`#editSheet [name="${name}"]`),submit=()=>page.click('#editSheet [type=submit]');
   await open(page,'news');await page.click('[data-news-new]');await f('title').fill('ข่าวทดลอง');await f('body').fill('รายละเอียด');await f('image').setInputFiles({name:'a.png',mimeType:'image/png',buffer:PNG});await submit();await close();
   const news=h.api.rows_('News').find(n=>n.title==='ข่าวทดลอง');assert.ok(news.imageId);await page.click(`[data-news-edit="${news.id}"]`);await f('title').fill('ข่าวแก้แล้ว');await submit();await close();const now=h.api.rows_('News').find(n=>n.id===news.id);assert.equal(now.title,'ข่าวแก้แล้ว');assert.equal(now.date,news.date);
   await page.waitForFunction(()=>document.querySelector('#pane-news').textContent.includes('ข่าวแก้แล้ว'));await page.click(`[data-news-edit="${news.id}"]`);await page.click('#editSheet [data-drop]');await page.getByRole('button',{name:'ลบ',exact:true}).last().click();await close();await page.waitForSelector('[data-news-gone="1"]');
   await open(page,'sports');await page.click('[data-sport-new]');await f('name').fill('เทเบิลเทนนิส');await f('short').fill('ปิงปอง');await f('icon').fill('🏓');await submit();await close();await page.waitForFunction(()=>document.querySelector('#pane-sports').textContent.includes('เทเบิลเทนนิส'));
   const sport=h.api.rows_('Sports').find(s=>s.name==='เทเบิลเทนนิส');await page.click(`[data-sport-edit="${sport.id}"]`);await shot(page,'sport-sheet-1280');await page.click('#editSheet [data-drop]');await page.getByRole('button',{name:'ลบ',exact:true}).last().click();await close();assert.ok(!h.api.rows_('Sports').some(s=>s.id===sport.id));
   await open(page,'entry');await page.click('[data-entry-new]');await f('type').fill('ชายคู่ทดลอง');await f('minPlayers').fill('5');await f('maxPlayers').fill('2');await submit();await page.waitForFunction(()=>/ไม่น้อยกว่า/.test(document.querySelector('#editSheet .a-error').textContent));await f('maxPlayers').fill('9');await submit();await close();
   assert.ok(h.api.rows_('CompetitionConfig').some(r=>r.type==='ชายคู่ทดลอง'&&r.maxPlayers==='9'));
  });
  await step('a match with a result is not deleted, and the score sheet leads to its editor',async()=>{
   h.as('owner@example.com');h.as('');const key='futsal-2570-1';h.api.append_('Scores',{eventKey:key,teamA:'ก',teamB:'ข',scoreA:'1',scoreB:'0',updated:''});await page.reload();await page.waitForSelector('.a-shell');await open(page,'events');await page.click(`[data-ev-edit="${key}"]`);await page.click('#editSheet [data-drop]');assert.match(await page.locator('#editSheet .a-error').textContent(),/ลบผล/);await page.click('#editSheet [data-close]');
  });
  await step('phone width: nothing overflows, targets are at least 44px',async()=>{
   const phone=await visit('mgr',{width:375,height:780});await admin(phone,'events');await phone.waitForSelector('.m-rows li');
   for(const tab of ['events','colours','entry','news','sports','rules','venues','fees','site']){
    await open(phone,tab);if(tab==='site')await phone.click('[data-page="home"] summary');await phone.waitForTimeout(50);assert.ok(await fits(phone),tab+' overflows');
    const small=await phone.locator(`#pane-${tab}`).evaluate(el=>[...el.querySelectorAll('button,select,summary,input:not([type=checkbox]):not([type=file]),textarea,label:has(>input[type=checkbox])')].filter(x=>x.offsetParent&&x.getBoundingClientRect().height<43.5).map(x=>x.outerHTML.slice(0,120)));assert.deepEqual(small,[],tab);await shot(phone,tab+'-375');
   }
   await open(phone,'events');await phone.locator('[data-ev-edit]').first().click();await phone.waitForTimeout(400);await shot(phone,'event-sheet-375');assert.ok(await phone.locator('#editSheet').evaluate(el=>el.scrollWidth<=el.clientWidth));await phone.click('#editSheet [data-close]');
   await phone.locator('[data-pick]').first().check();await shot(phone,'events-selected-375');await phone.context().close();
  });
  await step('an older Google backend: the public page works and the new menus say what to do',async()=>{
   old=true;const early=await visit('mgr');await admin(early,'venues');await early.waitForFunction(()=>/ต้องอัปเดตระบบหลังบ้านก่อน/.test(document.querySelector('#pane-venues').textContent));await early.evaluate(()=>{location.hash='home'});await early.waitForFunction(()=>document.querySelector('#homeFeeList').textContent.includes('4,000'));old=false;await early.context().close();
  });
  await step('an older Google backend: matches, news and sports keep what it can already save',async()=>{
   old=true;refused.length=0;
   try{
    const early=await visit('mgr',{width:375,height:780}),f=name=>early.locator(`#editSheet [name="${name}"]`),submit=async()=>{await early.click('#editSheet [type=submit]');await early.waitForSelector('#editSheet:not([open])',{state:'attached'})};
    const note=tab=>early.waitForFunction(id=>/ใช้ได้บางส่วน/.test(document.querySelector('#pane-'+id).textContent),tab),none=async list=>{for(const at of list)assert.equal(await early.locator(at).count(),0,at)};
    await admin(early,'events');await note('events');await none(['[data-pick]','[data-pick-day]']);
    const key='futsal-2570-6';await early.click(`[data-ev-edit="${key}"]`);await none(['#editSheet [data-drop]']);await f('time').fill('17:15');await f('status').selectOption('postponed');await submit();
    assert.equal(event(key).startsAt,'2027-01-04T17:15:00+07:00');assert.equal(event(key).status,'postponed');await early.waitForFunction(k=>document.querySelector(`[data-ev-edit="${k}"]`)?.textContent.includes('17.15'),key);
    await early.click(`[data-ev-edit="${key}"]`);await early.click('[data-copy]');await f('no').fill('77');await submit();assert.match(h.api.rows_('Events').at(-1).label,/คู่ที่ 77 /);
    // The public answer arrives last here; the lists that are drawn from it must still end up showing what was saved.
    slow='getPublicData';await open(early,'news');await note('news');await early.click('[data-news-new]');await f('title').fill('ข่าวรุ่นเดิม');await f('body').fill('รายละเอียด');await f('image').setInputFiles({name:'a.png',mimeType:'image/png',buffer:PNG});await submit();
    const news=h.api.rows_('News').find(n=>n.title==='ข่าวรุ่นเดิม');assert.ok(news.imageId);await early.waitForSelector(`[data-news-edit="${news.id}"]`);await early.click(`[data-news-edit="${news.id}"]`);await none(['#editSheet [name=date]','#editSheet [name=image]','#editSheet [name=removeImage]','#editSheet [data-drop]']);await f('title').fill('ข่าวรุ่นเดิม แก้แล้ว');await submit();
    const now=h.api.rows_('News').find(n=>n.id===news.id);assert.equal(now.title,'ข่าวรุ่นเดิม แก้แล้ว');assert.equal(now.imageId,news.imageId);await early.waitForFunction(()=>document.querySelector('#pane-news').textContent.includes('แก้แล้ว'));
    await open(early,'sports');await note('sports');await none(['[data-sport-new]']);const was=h.api.rows_('Sports').find(s=>s.id==='petanque');await early.click('[data-sport-edit="petanque"]');await none(['#editSheet [name=icon]','#editSheet [name=color]','#editSheet [data-picture]','#editSheet [data-drop]']);await f('short').fill('เปตองทดลอง');await submit();
    assert.deepEqual({...h.api.rows_('Sports').find(s=>s.id==='petanque')},{...was,short:'เปตองทดลอง'});await early.waitForFunction(()=>document.querySelector('#pane-sports').textContent.includes('เปตองทดลอง'));assert.ok(await fits(early));
    assert.deepEqual(refused.filter(method=>method!=='getSiteContent'),[],'no command it would refuse');await early.context().close();
   }finally{old=false;slow=''}
  });
  await step('a type of a sport fits one phone screen, shows who plays and who went through, and becomes a picture',async()=>{
   const score=(key,teamA,teamB,x,y,status)=>{h.as('dh.satun@gmail.com');h.api.saveScore({eventKey:key,teamA,teamB,a:x,b:y});h.api.saveEvent({...event(key),status});h.as('')};
   score('badminton-2570-md2','ควนกาหลง','ทุ่งหว้า',0,2,'final');score('badminton-2570-md4','มะนัง','รพ.สตูล',1,0,'live');
   const page=await visit('',{width:375,height:812}),results=query=>page.evaluate(q=>{location.hash='results?'+q},new URLSearchParams(query).toString());
   await page.goto(base);await page.waitForSelector('#welcome[open]');await page.keyboard.press('Escape');
   await results({sport:'badminton',type:'ชายคู่'});await page.waitForSelector('.wires .won');
   assert.equal(await page.locator('.wires .live').count(),1);assert.equal(await page.locator('.match.live').count(),1);
   assert.ok(await page.evaluate(()=>{const b=document.querySelector('.bracket');return b.scrollWidth<=b.clientWidth&&document.documentElement.scrollWidth<=innerWidth}),'the whole bracket is in view');
   // The winner's line ends at the very row the team waits in.
   assert.ok(await page.evaluate(()=>{const path=document.querySelector('.wires .won'),end=path.getPointAtLength(path.getTotalLength()),svg=path.ownerSVGElement.getBoundingClientRect(),row=document.querySelectorAll('.round')[1].querySelector('.match .side:last-child').getBoundingClientRect();return Math.abs(svg.top+end.y-(row.top+row.height/2))<2&&Math.abs(svg.left+end.x-row.left)<3}));
   for(const [view,name] of [['bracket','satun-badminton-1-bracket.png'],['program','satun-badminton-1-program.png']]){
    if(view==='program')await page.click('[data-poster-view="program"]');
    await page.click('#posterImage');await page.waitForSelector('#posterShare[open]');
    const size=await page.evaluate(()=>{const i=document.querySelector('#posterShare img');return [i.naturalWidth,i.naturalHeight]});assert.equal(size[0],1620);assert.ok(size[1]>1200&&size[1]<3000,String(size));
    const [file]=await Promise.all([page.waitForEvent('download'),page.click('[data-poster-save]')]);assert.equal(file.suggestedFilename(),name);
    await shot(page,'poster-'+view+'-375');await page.click('[data-poster-close]');await page.waitForSelector('#posterShare:not([open])',{state:'attached'});
   }
   // A team is told by its colour: the whole band is painted with it, and only the side that lost turns pale.
   const bands=await page.evaluate(()=>[...document.querySelectorAll('.prow .side[data-color]')].map(e=>{const team=document.createElement('i');team.style.color=e.style.getPropertyValue('--team');document.body.append(team);const want=getComputedStyle(team).color;team.remove();return [e.classList.contains('lost'),getComputedStyle(e).backgroundColor===want]}));
   assert.ok(bands.length>8);assert.ok(bands.every(([lost,full])=>lost!==full),JSON.stringify(bands));
   for(const [kind,name,start] of [['png','satun-badminton-1-program.png','\x89PNG'],['pdf','satun-badminton-1-program.pdf','%PDF'],['xlsx','satun-badminton-1.xlsx','PK']]){
    const [file]=await Promise.all([page.waitForEvent('download'),page.click(`[data-poster-file="${kind}"]`)]);assert.equal(file.suggestedFilename(),name);
    assert.ok(fs.readFileSync(await file.path()).toString('latin1').startsWith(start),name);await page.waitForSelector(`[data-poster-file="${kind}"]:enabled`);
   }
   assert.ok(await fits(page));
   await page.context().close();
  });
  await step('the owner reads the history in plain words',async()=>{
   const owner=await visit('own');await admin(owner,'audit');const send=(method,arg)=>owner.evaluate(async([method,arg])=>{const r=await(await fetch('/api/manage',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({method,args:[arg]})})).json();if(!r.ok)throw Error(r.error)},[method,arg]);
   await send('deleteEvents',{keys:['petanque-2570-1','petanque-2570-2'].filter(event)});await send('publishNews',{type:'ข่าว',title:'ข่าวในประวัติ',body:'ก'});await send('saveContent',{section:'welcome',value:{show:false,until:'2027-01-01'},updated:h.api.rows_('SiteContent').find(r=>r.key==='welcome')?.updated||''});await send('saveContent',{section:'rules:esport',value:null,updated:''}).catch(()=>{});
   await owner.reload();await owner.waitForSelector('.a-shell');const text=await owner.locator('#pane-audit').textContent();for(const word of ['ลบคู่แข่งขัน','ภาพต้อนรับ','ข่าวในประวัติ'])assert.ok(text.includes(word),word);assert.ok(!/undefined|\[object/.test(text));await shot(owner,'audit-1280');await owner.context().close();
  });
  assert.deepEqual(errors,[]);console.log('Staff dashboard passed in Chromium (Google and LINE mocked)');
 }catch(error){for(const c of browser.contexts())for(const p of c.pages())if(shots)await p.screenshot({path:path.join(shots,'failed.png')}).catch(()=>{});for(const c of browser.contexts())for(const p of c.pages())console.error(await p.evaluate(()=>[...document.querySelectorAll('.a-error')].map(e=>e.textContent).filter(Boolean).concat(document.querySelector('.toast')?.textContent,[...document.querySelectorAll('#adminApp *')].filter(e=>e.offsetParent&&e.getBoundingClientRect().right>innerWidth+1).slice(0,3).map(e=>e.outerHTML.slice(0,160)))).catch(()=>''));
  console.error('page errors:',errors);throw error}
 finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
