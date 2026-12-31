// The two public read-only addresses, and the rule that only the staff dashboard asks for a LINE account.
const {test}=require('node:test');const assert=require('node:assert/strict');
const {staff,ORIGIN}=require('./helpers/staff.cjs');
const content=require('../api/content'),file=require('../api/file'),google=require('../api/google'),manage=require('../api/manage');
const PNG={mimeType:'image/png',base64:Buffer.from([137,80,78,71,13,10,26,10,1,2]).toString('base64'),name:'a.png'};
const PDF={mimeType:'application/pdf',base64:Buffer.from('%PDF-1.7 test').toString('base64'),name:'ระเบียบ "ใหม่".pdf'};
const get=async(handler,query={},method='GET')=>{
  const res={headers:{},setHeader(k,v){this.headers[k]=v},status(n){this.code=n;return this},json(b){this.body=b;return this},send(b){this.body=b;return this}};
  await handler({method,query,headers:{}},res);return res;
};
const RULES={facts:[],points:null,sharedThird:false,sides:[],notes:[],fileName:'ระเบียบ',fileId:''};

test('anyone can read what the site shows, briefly cached, without signing in',async t=>{
  const {ok}=staff(t);await ok('mgr','saveContent',{section:'texts',value:{'home-title':'ใหม่'},updated:''});
  const r=await get(content);
  assert.equal(r.code,200);assert.deepEqual(r.body,{ok:true,data:{texts:{'home-title':'ใหม่'}}});
  assert.match(r.headers['Cache-Control'],/s-maxage=\d+/);
  assert.equal((await get(content,{},'POST')).code,405);
});
test('a backend that cannot answer is reported and never cached',async t=>{
  staff(t);t.mock.method(global,'fetch',async()=>{throw Error('private diagnostic')});
  for(const r of [await get(content),await get(file,{id:'file1'})]){
    assert.equal(r.code,502);assert.equal(r.headers['Cache-Control'],'no-store');assert.ok(!JSON.stringify(r.body).includes('private'));
  }
});
test('a picture in use is served as a picture; anything else is not found',async t=>{
  const {ok}=staff(t),{id}=await ok('mgr','uploadFile',{file:PNG});
  assert.equal((await get(file,{id})).code,404);
  await ok('mgr','saveContent',{section:'images',value:{logo:id},updated:''});
  const r=await get(file,{id});
  assert.equal(r.code,200);assert.equal(r.headers['Content-Type'],'image/png');assert.equal(r.body.toString('base64'),PNG.base64);
  assert.match(r.headers['Cache-Control'],/max-age=\d+/);assert.match(r.headers['Content-Security-Policy'],/default-src 'none'/);
  for(const bad of [undefined,'','../x',['a','b'],'a'.repeat(300)])assert.equal((await get(file,{id:bad})).code,404);
});
test('a rules document downloads under its own Thai name',async t=>{
  const {ok}=staff(t),{id}=await ok('mgr','uploadFile',{file:PDF});
  await ok('mgr','saveContent',{section:'rules:futsal',value:{...RULES,fileId:id},updated:''});
  const r=await get(file,{id});
  assert.equal(r.headers['Content-Type'],'application/pdf');
  assert.match(r.headers['Content-Disposition'],/^attachment; filename\*=UTF-8''[\w%.()-]+$/);
  assert.match(decodeURIComponent(r.headers['Content-Disposition']),/ระเบียบ/);
});
test('the public data call carries the edited content',async t=>{
  const {ok}=staff(t);await ok('mgr','saveContent',{section:'texts',value:{'home-title':'ใหม่'},updated:''});
  const r=await (async()=>{const res={setHeader(){},status(n){this.code=n;return this},json(b){this.body=b;return this}};await google({method:'POST',headers:{},body:{method:'getPublicData',args:[]}},res);return res})();
  assert.equal(r.body.data.content.texts['home-title'],'ใหม่');
});
test('changing anything needs a LINE session; the public address refuses every staff command',async t=>{
  staff(t);
  const send=async(handler,method)=>{const res={setHeader(){},status(n){this.code=n;return this},json(b){this.body=b;return this}};await handler({method:'POST',headers:{origin:ORIGIN},body:{method,args:[{}]}},res);return res.code};
  for(const method of ['saveContent','uploadFile','saveEvents','deleteEvents','restoreEvents','deleteNews','restoreNews','addSport','deleteSport','saveCompetition','deleteCompetition']){
    assert.equal(await send(manage,method),401,method);assert.equal(await send(google,method),400,method);
  }
});
