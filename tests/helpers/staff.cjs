// Staff calls through the real Vercel handler and the signed bridge to a mocked sheet. Invented people only.
const assert=require('node:assert/strict');
const {harness}=require('./google.cjs');
const auth=require('../../lib/auth.cjs');
const manageHandler=require('../../api/manage');
const ORIGIN='https://mophstnsport.vercel.app';
function staff(t){
  Object.assign(process.env,{APP_BASE_URL:ORIGIN,LINE_CHANNEL_ID:'123456',LINE_CHANNEL_SECRET:'test-line-secret',SESSION_SECRET:'session-secret-at-least-32-characters-long',
    GOOGLE_BRIDGE_SECRET:'bridge-secret-at-least-32-characters-long',GOOGLE_APPS_SCRIPT_URL:'https://script.google.com/macros/s/testdeployment/exec'});
  const h=harness();h.api.setupGoogleStorage();h.props.set('GOOGLE_BRIDGE_SECRET',process.env.GOOGLE_BRIDGE_SECRET);
  for(const [id,role] of [['own','owner'],['mgr','manager'],['ref','scorer'],['new','viewer']])
    h.api.append_('Users',{id,lineName:id,picture:'',role,status:'active',created:'',updated:''});
  h.as('');
  t.mock.method(global,'fetch',async(_,options)=>({ok:true,json:async()=>JSON.parse(h.api.doPost({postData:{contents:options.body}}).value)}));
  const call=async(actor,method,...args)=>{
    const headers={origin:ORIGIN,cookie:'satun_session='+auth.sign({kind:'session',sub:actor,exp:Date.now()+300000})};
    const res={setHeader(){},status(code){this.code=code;return this},json(body){this.body=body;return this}};
    await manageHandler({method:'POST',headers,body:{method,args}},res);return res;
  };
  const ok=async(...args)=>{const r=await call(...args);assert.equal(r.code,200,JSON.stringify(r.body));return r.body.data};
  const refused=async(pattern,...args)=>{const r=await call(...args);assert.equal(r.code,403,args.join(' '));assert.match(r.body.error,pattern)};
  const seen=()=>JSON.parse(JSON.stringify(h.api.getPublicData()));
  return {h,call,ok,refused,seen,rows:name=>h.api.rows_(name)};
}
module.exports={staff,ORIGIN};
