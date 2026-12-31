// หน้าแรกและตารางแข่งในมุมของนักกีฬา ผู้จัดการทีม และผู้ชม
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {harness}=require('./helpers/google.cjs');
const {site,strip,rows,plain}=require('./helpers/site.cjs');

function fresh(setup=()=>{}){const h=harness();h.api.setupGoogleStorage();setup(h);return h}
const score=(h,eventKey,teamA,teamB,a,b)=>h.api.saveScore({eventKey,teamA,teamB,a,b});
const edit=(h,eventKey,changes)=>h.api.saveEvent({...plain(h.api.getPublicData()).events.find(e=>e.eventKey===eventKey),...changes});
const follow=(team,setup,options)=>site(fresh(setup),{hash:'#home?team='+team,...options});

test('a visitor without a team sees who plays whom on the next match day',async()=>{
  const {nodes}=await site(fresh());
  assert.match(nodes.dayTitle.textContent,/วันแข่งถัดไป.*4 มกราคม/);assert.match(strip(nodes.dayNote.innerHTML),/อีก 11 วัน/);
  const list=rows(nodes.dayList.innerHTML);
  assert.equal(list.length,8);
  assert.match(list[0],/13:00.*ฟุตซอลหญิง.*คปสอ\.มะนัง.*รพ\.สตูล/);
  assert.equal(nodes.teamBoard.innerHTML,'');
  assert.equal((nodes.teamPicker.innerHTML.match(/data-my-team="/g)||[]).length,8);
});

test('on a match day today comes first, live matches above the rest',async()=>{
  const {nodes}=await site(fresh(h=>edit(h,'futsal-2570-5',{status:'live'})),{now:'2027-01-04T08:10:00Z'});
  assert.match(nodes.dayTitle.textContent,/แข่งวันนี้/);
  const list=rows(nodes.dayList.innerHTML);
  assert.match(list[0],/กำลังแข่ง/);
  assert.ok(list.some(r=>/13:00/.test(r)&&/รอผล/.test(r)),list.join('\n'));
});

test('a long match day is cut short with a link to the full day',async()=>{
  const {nodes}=await site(fresh(),{now:'2027-01-21T01:00:00Z'});
  assert.equal(rows(nodes.dayList.innerHTML).length,8);
  assert.match(strip(nodes.dayMore.innerHTML),/22 รายการ/);
});

test('matches that only share a session start are not reported as overdue that day',async()=>{
  const {nodes}=await site(fresh(),{now:'2027-01-07T05:30:00Z'});
  assert.ok(rows(nodes.dayList.innerHTML).every(r=>!/รอผล/.test(r)));
  assert.match(strip(nodes.dayNote.innerHTML),/เวลารายคู่จะแจ้งให้ทราบอีกครั้ง/);
});

test('every team finds all of its announced matches under any spelling of its units',async()=>{
  for(const team of ['red','purple','pink','yellow','sky','green','orange','blue']){
    const {nodes}=await follow(team);
    assert.match(strip(nodes.teamBoard.innerHTML),/ครบทั้ง 21 นัด/,team);
  }
});

test('the followed team sees its next opponent, day and time first',async()=>{
  const {nodes}=await follow('orange'),html=nodes.teamBoard.innerHTML,next=strip('<'+html.split('class="next-match')[1].split('</section>')[0]);
  assert.match(next,/นัดต่อไป.*อีก 11 วัน/);assert.match(next,/พบ คปสอ\./);assert.match(next,/4 มกราคม.*น\./);assert.match(next,/โรงยิม สนามกีฬารัชกิจประการ/);
  assert.equal(nodes.teamPicker.innerHTML,'');
});

test('a finished match moves to results and the next one takes its place',async()=>{
  const {nodes}=await follow('purple',h=>score(h,'futsal-2570-1','คปสอ.มะนัง','รพ.สตูล',1,3),{now:'2027-01-05T01:00:00Z'});
  const text=strip(nodes.teamBoard.innerHTML);
  assert.match(text,/ผลล่าสุดของทีม.*มะนัง 1 รพ\.สตูล ✓ 3/);
  assert.match(text,/นัดต่อไป/);
});

test('progress shows standing, knockout stage and events still without a draw',async()=>{
  const {nodes}=await follow('sky',h=>{
    score(h,'futsal-2570-3','คปสอ.ทุ่งหว้า','สสจ.+ สสอ.เมืองสตูล',2,0);
    score(h,'badminton-2570-md2','ควนกาหลง','ทุ่งหว้า',0,2);
    score(h,'badminton-2570-wd1','สสจ./เมืองสตูล','ทุ่งหว้า',2,0);
  });
  const parts=nodes.teamBoard.innerHTML.split('class="progress-row').slice(1).map(p=>strip('<'+p));
  const of=name=>parts.find(p=>p.includes(name));
  const futsal=parts.find(p=>/ฟุตซอล(ชาย|หญิง).*อันดับ 1 จาก 4/.test(p));
  assert.ok(futsal,parts.join('\n'));assert.match(futsal,/แข่งแล้ว 1 จาก 3 นัด/);
  assert.match(of('ชายคู่'),/รอบรองชนะเลิศ/);assert.match(of('หญิงคู่'),/จบที่รอบแรก/);assert.match(of('คู่ผสม'),/อยู่รอบแรก/);
  assert.match(of('อีสปอร์ต'),/รอประกาศคู่แข่งขัน/);assert.match(of('เปตอง'),/รอประกาศคู่แข่งขัน/);
});

test('progress names the champion and the runner-up',async()=>{
  const play=h=>{score(h,'badminton-2570-md2','ควนกาหลง','ทุ่งหว้า',0,2);score(h,'badminton-2570-md7','ทุ่งหว้า','ท่าแพ',2,1)};
  const state=async team=>strip((await follow(team,play)).nodes.teamBoard.innerHTML.split('class="progress-row').slice(1).find(p=>p.includes('ชายคู่')));
  assert.match(await state('sky'),/🏆 ชนะเลิศ/);assert.match(await state('yellow'),/รองชนะเลิศ/);
});

test('losing a volleyball semi-final earns a shared third place',async()=>{
  const {nodes}=await follow('orange',h=>{score(h,'volleyball-2570-27','คปสอ.ละงู','รพ.สตูล',0,2);score(h,'futsal-2570-26','คปสอ.ละงู','รพ.สตูล',0,2)});
  const list=nodes.teamBoard.innerHTML.split('class="progress-row').slice(1).map(p=>strip('<'+p)),of=name=>list.find(x=>x.includes(name));
  assert.match(of('วอลเลย์บอลชาย'),/อันดับ 3 ร่วม/);assert.match(of('ฟุตซอลชาย'),/ได้ชิงอันดับ 3/);
});

test('finishing the group stage does not claim a team has qualified',async()=>{
  const {nodes}=await follow('purple',h=>{
    for(const e of plain(h.api.getPublicData()).events.filter(e=>/^ฟุตซอลชาย.*รอบแรก สาย A/.test(e.label))){const [a,b]=e.label.split(': ')[1].split(' พบ ');score(h,e.eventKey,a,b,a==='รพ.สตูล'?3:0,b==='รพ.สตูล'?3:0)}
  });
  const row=strip(nodes.teamBoard.innerHTML.split('class="progress-row').slice(1).find(p=>p.includes('ฟุตซอลชาย')));
  assert.match(row,/อันดับ 1 จาก 4/);assert.match(row,/รอผู้จัดยืนยันทีมเข้ารอบ/);assert.doesNotMatch(row,/เข้ารอบรอง/);
});

test('the address keeps the chosen team on every public page until it is cleared',async()=>{
  const {nodes,click,location}=await site(fresh());
  click({myTeam:'green'});
  assert.equal(location.hash,'#home?team=green');assert.match(strip(nodes.teamBoard.innerHTML),/สีเขียว/);
  click({route:'schedule'});assert.equal(location.hash,'#schedule?team=green');
  click({route:'register'});assert.equal(location.hash,'#register');click({route:'home'});assert.equal(location.hash,'#home?team=green');
  click({changeTeam:''});assert.equal((nodes.teamPicker.innerHTML.match(/data-my-team="/g)||[]).length,9);
  click({myTeam:''});assert.equal(location.hash,'#home');assert.equal(nodes.teamBoard.innerHTML,'');
});

test('a shared link opens the team it names and ignores unknown teams',async()=>{
  const {nodes,click,shared}=await site(fresh(),{hash:'#home?team=pink'});
  assert.match(strip(nodes.teamBoard.innerHTML),/สีชมพู/);
  click({shareTeam:''});assert.equal(shared[0].url,'https://example.test/#home?team=pink');
  const unknown=await site(fresh(),{hash:'#home?team=<b>'});
  assert.equal(unknown.nodes.teamBoard.innerHTML,'');assert.equal(unknown.location.hash,'#home');
});

test('the team manager sees which sports still lack a coordinator',async()=>{
  const {nodes}=await follow('orange',h=>h.api.registerCoordinator({requestId:'request-0001-0001-0001',team:'orange',sport:'futsal',consent:true,contacts:[{name:'หัวหน้า ทดสอบ',phone:'0812345678'}]}));
  const text=strip(nodes.coordinatorStatus.innerHTML);
  assert.match(text,/สีส้ม.*แจ้งแล้ว 1 จาก 7 กีฬา/);assert.match(text,/ยังขาด.*บาสเกตบอล/);assert.doesNotMatch(text,/หัวหน้า ทดสอบ/);
});

test('the schedule opens on the next match day and offers every match day',async()=>{
  const {nodes}=await site(fresh());
  assert.equal((nodes.dayStrip.innerHTML.match(/data-day="/g)||[]).length,16);
  assert.match(nodes.dayStrip.innerHTML,/data-day="2027-1-4" aria-pressed="true"/);
  assert.equal(rows(nodes.agenda.innerHTML).length,8);
});

test('the schedule can be narrowed to a day, a sport and a team',async()=>{
  const {nodes,click}=await site(fresh());
  click({day:'2027-1-21'});assert.equal(rows(nodes.agenda.innerHTML).length,22);
  click({day:'all'});assert.equal(rows(nodes.agenda.innerHTML).length,124);
  nodes.calendarTeam.listeners.change({target:{value:'orange'}});assert.equal(rows(nodes.agenda.innerHTML).length,21);
  assert.match(strip(nodes.agendaNote.innerHTML),/อีสปอร์ต.*ยังไม่ประกาศคู่/);
  nodes.calendarSports.listeners.click({target:{closest:()=>({dataset:{calendarSport:'basketball'}})}});
  assert.match(nodes.calendarSports.innerHTML,/data-calendar-sport="basketball" aria-pressed="true"/);
  const list=rows(nodes.agenda.innerHTML);assert.equal(list.length,6);assert.ok(list.every(r=>/ละงู/.test(r)&&/บาสเกตบอล/.test(r)));
});

test('the schedule starts with the followed team and says so in the filter',async()=>{
  const {nodes}=await follow('orange');
  assert.equal(nodes.calendarTeam.value,'orange');assert.ok(rows(nodes.agenda.innerHTML).every(r=>/ละงู/.test(r)));
});

test('choosing a calendar entry opens that day',async()=>{
  const {nodes,click}=await site(fresh());
  click({day:'2027-1-7'});assert.equal(rows(nodes.agenda.innerHTML).length,15);
  assert.match(nodes.calendarGrid.innerHTML,/data-day="2027-1-7"/);
});

test('a match row opens its own bracket with the followed team marked',async()=>{
  const {nodes,click,visits}=await follow('orange');
  click({openSport:'badminton',openCategory:'แบดมินตันหญิงคู่'});
  assert.equal(visits.at(-1)[0],'push');assert.equal(decodeURIComponent(visits.at(-1)[1]),'#results?team=orange&sport=badminton&type=หญิงคู่');
  assert.match(nodes.bracketCategories.innerHTML,/แบดมินตันหญิงคู่" aria-pressed="true"/);
  assert.match(nodes.bracketView.innerHTML,/class="side mine/);
});

test('the back button returns to the previous page',async()=>{
  const {click,goto,visits}=await site(fresh());
  click({route:'schedule'});assert.deepEqual(visits.at(-1),['push','#schedule']);
  const before=visits.filter(v=>v[0]==='push').length;
  goto('#home');assert.equal(visits.filter(v=>v[0]==='push').length,before);
});

test('results list finished matches, newest first, and explain an empty list',async()=>{
  assert.match(strip((await site(fresh())).nodes.resultList.innerHTML),/ยังไม่มีผล/);
  const {nodes}=await site(fresh(h=>{score(h,'futsal-2570-1','คปสอ.มะนัง','รพ.สตูล',1,3);score(h,'badminton-2570-md2','ควนกาหลง','ทุ่งหว้า',0,2)}));
  const list=rows(nodes.resultList.innerHTML);
  assert.equal(list.length,2);assert.match(list[0],/ชายคู่/);assert.match(nodes.resultCount.textContent,/2 จาก 124/);
  assert.equal(rows(nodes.latestResults.innerHTML).length,2);
});

test('labels written by managers are escaped everywhere they appear',async()=>{
  const {nodes}=await follow('orange',h=>edit(h,'petanque-2570-1',{label:'<img src=x onerror=1>',venue:'<b>สนาม</b>'}),{now:'2027-01-07T01:00:00Z'});
  assert.doesNotMatch(Object.values(nodes).map(n=>n.innerHTML).join(''),/<img src=x|<b>สนาม/);
});

test('progress says a sport is being played while its match is live',async()=>{
  const {nodes}=await follow('sky',h=>edit(h,'futsal-2570-3',{status:'live'}),{now:'2027-01-04T08:10:00Z'});
  assert.ok(nodes.teamBoard.innerHTML.split('class="progress-row').slice(1).map(strip).some(p=>/ฟุตซอล.*กำลังแข่งขัน.*พบ สสจ/.test(p)));
});

test('sports are picked from picture cards that say how many matches each has',async()=>{
  const {nodes,click}=await site(fresh());
  const html=nodes.calendarSports.innerHTML,cards=html.split('<button').slice(1);
  assert.equal(cards.length,8);assert.match(cards[0],/data-calendar-sport="all" aria-pressed="true"/);
  const futsal=cards.find(c=>/card-futsal\.webp/.test(c));assert.match(strip(futsal),/ฟุตซอล 32 คู่/);
  nodes.calendarTeam.listeners.change({target:{value:'orange'}});
  assert.match(strip(nodes.calendarSports.innerHTML),/อีสปอร์ต รอจับคู่/);
  nodes.calendarSports.listeners.click({target:{closest:()=>({dataset:{calendarSport:'futsal'}})}});
  click({goDay:'all',goTeam:'all'});assert.match(nodes.calendarSports.innerHTML,/data-calendar-sport="all" aria-pressed="true"/);
  nodes.resultSports.listeners.click({target:{closest:()=>({dataset:{resultSport:'badminton'}})}});
  assert.match(nodes.resultSports.innerHTML,/data-result-sport="badminton" aria-pressed="true"/);
});

test('each day names its hours without promising a last match it does not know',async()=>{
  const {nodes,click}=await site(fresh()),hours=day=>{click({day});return strip(nodes.agenda.innerHTML.split('</header>')[0])};
  assert.match(hours('2027-1-4'),/คู่แรก 13:00 น\. คู่สุดท้าย 16:30 น\./);
  assert.match(hours('2027-1-21'),/คู่แรก 10:00 น\. คู่สุดท้าย 14:30 น\./);
  assert.match(hours('2027-1-7'),/เริ่ม 10:00 น\./);assert.doesNotMatch(hours('2027-1-7'),/คู่สุดท้าย/);
  assert.match(hours('2027-1-22'),/เริ่ม 13:00 น\. บางคู่รอประกาศเวลา/);
});

test('a team is named by its colour, with text that reads on that colour',async()=>{
  const {nodes,click}=await site(fresh());click({day:'all'});
  const html=nodes.agenda.innerHTML;
  for(const [color,name,ink] of [['#eab308','เหลือง','#000000'],['#2563eb','น้ำเงิน','#ffffff'],['#22c55e','เขียว','#000000']])assert.ok(html.includes(`style="--team:${color};--on-team:${ink}" data-color="${name}"`),name);
});
