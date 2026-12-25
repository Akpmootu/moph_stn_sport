// Files people download from the athlete list: real script of Features.html, checked byte by byte. Invented names only.
const {test}=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
function load(){
  const html=fs.readFileSync(path.join(__dirname,'../apps-script/Features.html'),'utf8');
  const script=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(code=>code.includes('window.SatunReport='));
  assert.ok(script,'missing report script');
  const window={};vm.runInNewContext(script,{window,TextEncoder,Uint8Array,document:{}});return window.SatunReport;
}
const people=(n,tag)=>Array.from({length:n},(_,i)=>({name:`${tag} คนที่ ${i+1}`}));
const named=(...names)=>names.map(name=>({name}));
const group=(sport,team,players,name='')=>({sport,type:'ชาย',team,agency:'หน่วยงานสมมติ',color:'#ff8800',name,players});
const report=groups=>({title:'รายชื่อผู้เข้าแข่งขัน',scope:'ทุกกีฬา • ทุกทีม',when:'25 ธันวาคม 2569 เวลา 11:24 น.',groups});
// Reads a stored (uncompressed) archive through its central directory, as Excel does.
function unzip(bytes){
  const b=Buffer.from(bytes),end=b.lastIndexOf(Buffer.from('PK\x05\x06')),files={};
  let at=b.readUInt32LE(end+16);
  for(let i=0;i<b.readUInt16LE(end+10);i++){
    assert.equal(b.toString('latin1',at,at+4),'PK\x01\x02');
    const [crc,size,nameLength,local]=[b.readUInt32LE(at+16),b.readUInt32LE(at+24),b.readUInt16LE(at+28),b.readUInt32LE(at+42)];
    const name=b.toString('utf8',at+46,at+46+nameLength),from=local+30+b.readUInt16LE(local+26)+b.readUInt16LE(local+28);
    assert.equal(b.toString('latin1',local,local+4),'PK\x03\x04');assert.equal(b.readUInt32LE(local+14),crc);
    files[name]={crc,data:b.subarray(from,from+size)};at+=46+nameLength+b.readUInt16LE(at+30)+b.readUInt16LE(at+32);
  }
  return files;
}
const cells=xml=>[...xml.matchAll(/<row r="(\d+)"[^>]*>([\s\S]*?)<\/row>/g)].map(([,r,row])=>[...row.matchAll(/<c r="[A-Z]+\d+"[^>]*?(?:\/>|>([\s\S]*?)<\/c>)/g)].map(c=>(c[1]||'').replace(/<[^>]+>/g,'')));

test('the archive uses the checksum every unzip tool expects',()=>{
  const files=unzip(load().zip([['ก.txt',new TextEncoder().encode('123456789')]]));
  assert.equal(files['ก.txt'].crc,0xcbf43926);assert.equal(String(files['ก.txt'].data),'123456789');
});
test('Excel: one row per person that can be sorted and filtered, with sport and team on every row',()=>{
  const files=unzip(load().xlsx(report([group('ฟุตซอล','สีแดง',[{name:'สมชาย สมมติ',age:35},{name:'สมหญิง สมมติ',age:41}]),group('ฟุตซอล','สีส้ม',named('มานี สมมติ'),'ส้มจี๊ด')])));
  for(const name of ['[Content_Types].xml','_rels/.rels','xl/workbook.xml','xl/_rels/workbook.xml.rels','xl/styles.xml','xl/worksheets/sheet1.xml','xl/worksheets/sheet2.xml'])assert.ok(files[name],name);
  const xml=String(files['xl/worksheets/sheet1.xml'].data),rows=cells(xml);
  const head=rows.findIndex(r=>r[0]==='ลำดับ');
  assert.deepEqual(rows[head],['ลำดับ','กีฬา','ประเภท','ทีม','หน่วยงาน','ชื่อทีม','ชื่อ - นามสกุล','อายุ (ปี)','ลายมือชื่อ','หมายเหตุ']);
  assert.deepEqual(rows.slice(head+1,head+4).map(r=>r.slice(0,8)),[
    ['1','ฟุตซอล','ชาย','สีแดง','หน่วยงานสมมติ','','สมชาย สมมติ','35'],['2','ฟุตซอล','ชาย','สีแดง','หน่วยงานสมมติ','','สมหญิง สมมติ','41'],['3','ฟุตซอล','ชาย','สีส้ม','หน่วยงานสมมติ','ส้มจี๊ด','มานี สมมติ','']]);
  assert.match(xml,/<autoFilter ref="A4:J7"\/>/);
  const summary=cells(String(files['xl/worksheets/sheet2.xml'].data));
  assert.deepEqual(summary.slice(-2),[['ฟุตซอล ชาย','2','1','3'],['รวม','2','1','3']]);
});
test('Excel: typed text stays text, never markup or a formula',()=>{
  const xml=String(unzip(load().xlsx(report([group('ฟุตซอล','สีแดง',named('=1+1','<b>&"x"</b>','ขึ้น\u0007บรรทัด'))])))['xl/worksheets/sheet1.xml'].data);
  assert.doesNotMatch(xml,/<f>|<b>|\u0007/);
  assert.match(xml,/t="inlineStr"[^>]*><is><t[^>]*>=1\+1</);assert.match(xml,/&lt;b&gt;&amp;/);
});
test('pages: everyone appears once and in order, inside the margins, under a heading that names the team',()=>{
  const {pages,PAGE}=load();
  for(const sizes of [[1],[30,30,30],[2,1,40,7,3,12,30,1,1,1,1,1,1,25],Array(88).fill(9)]){
    const groups=sizes.map((n,i)=>group('กีฬา '+i,'ทีม',people(n,'ชุด '+i))),sheets=pages(groups);
    assert.deepEqual(JSON.parse(JSON.stringify(sheets.flat().filter(i=>i.kind==='row').map(i=>i.name))),groups.flatMap(g=>g.players.map(p=>p.name)));
    for(const sheet of sheets){
      assert.notEqual(sheet[0].kind,'row','a page starts with the team it continues');
      assert.notEqual(sheet.at(-1).kind,'head','a heading is never left alone at the bottom');
      for(const item of sheet)assert.ok(item.y+item.height<=PAGE.end,'stays inside the margin');
    }
    assert.equal(sheets.flat().filter(i=>i.kind==='sign').length,1);assert.equal(sheets.at(-1).at(-1).kind,'sign');
  }
});
test('PDF: one A4 page per image, and every object is where the index says',()=>{
  const image=()=>({bytes:new Uint8Array([255,216,1,2,3,255,217]),width:20,height:30});
  const file=Buffer.from(load().pdf([image(),image()])).toString('latin1');
  assert.ok(file.startsWith('%PDF-1.'));assert.match(file,/\/Count 2/);assert.equal(file.match(/\/Type \/Page\b(?!s)/g).length,2);assert.equal(file.match(/\/Filter \/DCTDecode/g).length,2);
  const start=Number(file.match(/startxref\n(\d+)/)[1]);assert.equal(file.slice(start,start+4),'xref');
  const index=[...file.slice(start).matchAll(/(\d{10}) 00000 n/g)].map(m=>Number(m[1]));
  index.forEach((at,i)=>assert.ok(file.slice(at).startsWith(`${i+1} 0 obj`),'object '+(i+1)));
  assert.equal(index.length,Number(file.match(/\/Size (\d+)/)[1])-1);
});
