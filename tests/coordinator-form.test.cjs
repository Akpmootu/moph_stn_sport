// Runs the real registration script of Features.html, step by step, against the mocked Google backend.
const {test}=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const {harness}=require('./helpers/google.cjs');
const plain=value=>JSON.parse(JSON.stringify(value));
function page(h,{myTeam=''}={}){
  const script=fs.readFileSync(path.join(__dirname,'../apps-script/Features.html'),'utf8').match(/<script>([\s\S]*?)<\/script>/)[1];
  const nodes={},onWindow={},contact={name:'',phone:''};
  const make=id=>({id,innerHTML:'',textContent:'',value:'',hidden:false,checked:false,disabled:false,dataset:{},children:[],elements:{},listeners:{},style:{setProperty(){}},
    addEventListener(type,fn){this.listeners[type]=fn},setAttribute(){},removeAttribute(){},append(){},after(){},before(){},scrollIntoView(){},focus(){},reportValidity:()=>true,querySelector:()=>make('')});
  const node=id=>nodes[id]??=make(id);
  const row={querySelector:selector=>({value:selector.includes('phone')?contact.phone:contact.name})};
  const document={getElementById:node,createElement:()=>make(''),querySelector:()=>null,querySelectorAll:selector=>selector==='#contactRows .contact-row'?[row]:[]};
  const rpc=async(method,...args)=>plain(h.api[method](...args));
  const window={Satun:{art:(kind,id)=>`/assets/${kind}-${id}.svg`,escapeHTML:String,rpc,refresh:async()=>{},toast(){},events:[],myTeam},addEventListener(type,fn){onWindow[type]=fn}};
  vm.runInNewContext(script,{window,document,location:{hash:''},crypto,setInterval(){},setTimeout(){},matchMedia:()=>({matches:false})});
  onWindow['satun:data']({detail:plain(h.api.getPublicData())});
  const choose=(list,dataset)=>node(list).listeners.click({target:{closest:()=>({dataset,disabled:false})}});
  const submit=form=>node(form).listeners.submit({preventDefault(){},target:node(form)});
  return {node,contact,choose,submit};
}
test('a coordinator can register from the first step to the receipt',async()=>{
  const h=harness();h.api.setupGoogleStorage();h.as('');
  const {node,contact,choose,submit}=page(h);
  choose('teamChoices',{team:'orange'});
  choose('sportChoices',{coordinatorSport:'futsal'});
  assert.match(node('contactsTitle').textContent,/ฟุตซอล/);
  Object.assign(contact,{name:'หัวหน้าสมมติ',phone:'0812345678'});
  assert.match(node('chosenTeam').innerHTML,/สีส้ม.*ฟุตซอล/);
  await submit('coordinatorForm');
  assert.equal(h.sheets.get('CoordinatorLog').rows.length,1,'nothing is sent without consent');
  node('coordinatorConsent').checked=true;
  await submit('coordinatorForm');
  assert.equal(node('registrationError').textContent,'');
  assert.match(node('registrationReceipt').innerHTML,/ลงทะเบียนสำเร็จ/);
  assert.equal(node('receiptStep').hidden,false);
  assert.equal(h.sheets.get('CoordinatorLog').rows.length,2);
});
test('after one sport the same team can go straight on to the next',async()=>{
  const h=harness();h.api.setupGoogleStorage();h.as('');
  const {node,contact,choose,submit}=page(h);
  choose('teamChoices',{team:'orange'});choose('sportChoices',{coordinatorSport:'futsal'});
  Object.assign(contact,{name:'หัวหน้าสมมติ',phone:'0812345678'});node('coordinatorConsent').checked=true;
  await submit('coordinatorForm');
  node('sameTeam').listeners.click();
  assert.equal(node('sportStep').hidden,false);assert.equal(node('coordinatorConsent').checked,false);
  assert.match(node('regSportContext').textContent,/แจ้งแล้ว 1 จาก 7/);
  choose('sportChoices',{coordinatorSport:'futsal'});assert.equal(node('contactsStep').hidden,true,'a sport already sent cannot be chosen again');
  choose('sportChoices',{coordinatorSport:'volleyball'});node('coordinatorConsent').checked=true;await submit('coordinatorForm');
  assert.equal(node('registrationError').textContent,'');
  assert.equal(h.sheets.get('CoordinatorLog').rows.length,3);
});
test('someone already following a team starts at the sport',()=>{
  const h=harness();h.api.setupGoogleStorage();h.as('');
  const {node}=page(h,{myTeam:'orange'});
  assert.equal(node('teamStep').hidden,true);assert.equal(node('sportStep').hidden,false);
});
