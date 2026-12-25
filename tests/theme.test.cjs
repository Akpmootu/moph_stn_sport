// Light and dark theme: the real script in <head> and the real colour tokens of Index.html.
const {test}=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const html=fs.readFileSync(path.join(__dirname,'../apps-script/Index.html'),'utf8');
function open(saved){
  const script=html.match(/<script data-theme-boot>([\s\S]*?)<\/script>/)?.[1];assert.ok(script,'missing theme script');
  assert.ok(html.indexOf('<script data-theme-boot>')<html.indexOf('</head>'),'runs before the page is drawn');
  const store={...saved},meta={},button={attributes:{},setAttribute(k,v){this.attributes[k]=v}},root={dataset:{},style:{setProperty(){}},classList:{add(){},remove(){}}};let click;
  const document={documentElement:root,querySelector:()=>meta,getElementById:()=>button,addEventListener(type,fn){if(type==='click')click=fn;else fn()}};
  vm.runInNewContext(script,{document,matchMedia:()=>({matches:true}),localStorage:{getItem:k=>store[k]??null,setItem(k,v){store[k]=v}}});
  return {root,meta,store,button,press:()=>click({target:{closest:()=>button}})};
}
test('the site stays dark until someone chooses light, then remembers it',()=>{
  const first=open({});assert.notEqual(first.root.dataset.theme,'light');assert.match(first.button.attributes['aria-label'],/สว่าง/);
  first.press();assert.equal(first.root.dataset.theme,'light');assert.match(first.button.attributes['aria-label'],/มืด/);
  const again=open(first.store);assert.equal(again.root.dataset.theme,'light');assert.notEqual(again.meta.content,open({}).meta.content);
  again.press();assert.equal(open(again.store).root.dataset.theme,'dark');
});
// The declarations that apply to <body>, later blocks winning, as the page resolves them.
function tokens(...selectors){
  const css=html.match(/<style>([\s\S]*?)<\/style>/)[1].replace(/\/\*[\s\S]*?\*\//g,''),out={};
  for(const selector of selectors)for(const [,names,body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g))
    if(names.split(',').some(n=>n.trim()===selector))for(const [,k,v] of body.matchAll(/--([\w-]+):\s*(#[0-9a-f]{3,6})\s*(?:;|$)/gi))out[k]=v;
  return out;
}
const luminance=hex=>{const h=hex.length===4?[...hex.slice(1)].map(c=>c+c).join(''):hex.slice(1);
  const [r,g,b]=[0,2,4].map(i=>parseInt(h.slice(i,i+2),16)/255).map(c=>c<=.03928?c/12.92:((c+.055)/1.055)**2.4);return .2126*r+.7152*g+.0722*b};
const contrast=(a,b)=>{const [x,y]=[luminance(a),luminance(b)].sort((m,n)=>n-m);return (x+.05)/(y+.05)};
test('text can be read in both themes and on the organiser screens',()=>{
  const themes={dark:tokens('body'),light:tokens('body','html[data-theme=light] body'),admin:tokens('body','body.admin-mode','html body.admin-mode')};
  for(const [name,t] of Object.entries(themes)){
    for(const text of ['ink','muted','teal','teal-dk','pick-ink'])for(const ground of ['bg','paper','wash'])
      assert.ok(contrast(t[text],t[ground])>=4.5,`${name}: --${text} on --${ground} is ${contrast(t[text],t[ground]).toFixed(2)}`);
    for(const [text,ground] of [['on-pick','pick'],['alarm','alarm-bg'],['alarm','paper'],['warn','warn-bg'],['good','paper'],['teal-dk','tint'],['ink','tint'],['nav','bg']])
      assert.ok(contrast(t[text],t[ground])>=4.5,`${name}: --${text} on --${ground} is ${contrast(t[text],t[ground]).toFixed(2)}`);
    assert.ok(contrast(t.edge,t.paper)>=3,`${name}: input border is ${contrast(t.edge,t.paper).toFixed(2)}`);
  }
});
