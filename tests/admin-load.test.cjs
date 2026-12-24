// How the staff dashboard opens: runs its real page script with a hand-controlled network.
const {test}=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const settle=()=>new Promise(resolve=>setTimeout(resolve,5));
// The script starts loading by itself when the page opens at #manager; route() is a later visit.
function dashboard(){
  const script=[...fs.readFileSync(path.join(__dirname,'../apps-script/Features.html'),'utf8').matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(code=>code.includes("app=$('adminApp')"));
  const nodes={},on={},calls=[];
  const make=()=>({innerHTML:'',textContent:'',value:'',dataset:{},style:{},elements:{},children:[],classList:{toggle(){},add(){},remove(){}},addEventListener(){},append(){},contains:()=>false,closest:()=>null,setAttribute(){},toggleAttribute(){},removeAttribute(){},scrollIntoView(){},focus(){},close(){},querySelector:()=>make(),querySelectorAll:()=>[]});
  const node=id=>nodes[id]??=make();
  const fetch=(url,options)=>new Promise(resolve=>calls.push({url,method:options?.body&&JSON.parse(options.body).method,
    answer:(body,status=200)=>resolve({ok:status<400,status,json:async()=>body})}));
  const S={escapeHTML:String,toast(){},matches:[],needsResult:()=>false,daysUntil:()=>1,dayKey:()=>'',longDay:()=>'',slotText:()=>'',phase:()=>'',roundText:()=>'',sideMarkup:()=>'',sidesMarkup:()=>'',scoreSides:()=>[],mainDay:()=>'',rpc:async()=>({sports:[]})};
  const window={SATUN_VERCEL:true,Satun:S,scrollTo(){},addEventListener:(type,fn)=>(on[type]??=[]).push(fn)};
  vm.runInNewContext(script,{window,document:{getElementById:node,querySelector:()=>make(),querySelectorAll:()=>[],activeElement:null},location:{hash:'#manager',href:'https://example.test/#manager',host:'example.test',origin:'https://example.test'},history:{replaceState(){},pushState(){}},fetch,URL,URLSearchParams,FormData,setTimeout,clearTimeout,setInterval(){},requestAnimationFrame:fn=>fn(),matchMedia:()=>({matches:false}),navigator:{}});
  const fire=(type,detail)=>on[type].forEach(fn=>fn({detail}));
  return {calls,fire,app:()=>node('adminApp').innerHTML,
    route:()=>fire('satun:route','manager'),data:()=>fire('satun:data',{sports:[],teams:[],articles:[],events:[],scores:[]}),
    session:()=>calls.filter(c=>c.url==='/api/auth/session'),content:()=>calls.filter(c=>c.method==='getManagementData')};
}
const scorer={id:'sc',lineName:'กรรมการสมมติ',role:'scorer',status:'active'};
const content={user:scorer,events:[],sports:[],coordinators:[],users:[],audit:[]};
test('opening the dashboard checks the account once and asks for its content at the same time',async()=>{
  const page=dashboard();await settle();
  assert.equal(page.session().length,1);
  assert.equal(page.content().length,1,'content is requested without waiting for the account check');
  page.data();await settle();
  assert.equal(page.session().length,1,'public data arriving does not check the account again');
  page.session()[0].answer({user:scorer});page.content()[0].answer({ok:true,data:content});await settle();
  assert.match(page.app(),/a-shell/);
  assert.equal(page.calls.length,2);
});
test('the dashboard waits for public data when that arrives last',async()=>{
  const page=dashboard();await settle();
  page.session()[0].answer({user:scorer});page.content()[0].answer({ok:true,data:content});await settle();
  assert.doesNotMatch(page.app(),/a-shell/);
  page.data();await settle();
  assert.match(page.app(),/a-shell/);
});
test('a visitor without an account sees the sign-in screen, not the refusal of the early request',async()=>{
  const page=dashboard();await settle();
  page.content()[0].answer({ok:false,error:'กรุณาเข้าสู่ระบบ LINE'},401);await settle();
  page.session()[0].answer({user:null});await settle();
  assert.match(page.app(),/เข้าสู่ระบบด้วย LINE/);assert.doesNotMatch(page.app(),/ไม่สำเร็จ/);
});
test('a waiting scorer sees the waiting screen without waiting for the content request',async()=>{
  const page=dashboard();await settle();
  page.session()[0].answer({user:{...scorer,fullName:'สมมติ',status:'pending'}});await settle();
  assert.match(page.app(),/รอการอนุมัติ/);
});
test('failed content shows a retry',async()=>{
  const page=dashboard();page.data();await settle();
  page.session()[0].answer({user:scorer});page.content()[0].answer({ok:false,error:'Google ไม่ตอบ'},403);await settle();
  assert.match(page.app(),/Google ไม่ตอบ/);assert.match(page.app(),/data-reload/);
});
test('an older check that answers late does not replace the newer one',async()=>{
  const page=dashboard();page.data();await settle();page.route();await settle();
  page.session().at(-1).answer({user:null});await settle();
  page.session()[0].answer({user:scorer});page.content()[0].answer({ok:true,data:content});await settle();
  assert.match(page.app(),/เข้าสู่ระบบด้วย LINE/);
});
