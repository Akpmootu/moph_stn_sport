// Runs the real script of Index.html against the mocked Google backend and a minimal DOM.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const plain=value=>JSON.parse(JSON.stringify(value));
async function site(h,{now='2026-12-24T03:00:00Z',hash='',vercel=true,marked=[]}={}){
  const html=fs.readFileSync(path.join(__dirname,'../../apps-script/Index.html'),'utf8');
  const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const nodes={},onDocument={},onWindow={},visits=[],shared=[];
  const node=id=>nodes[id]??={id,innerHTML:'',textContent:'',value:id==='resultSearch'?'':'all',options:[],dataset:{},listeners:{},style:{},hidden:false,
    classList:{toggle(){},add(){},remove(){},contains:()=>false},setAttribute(){},querySelectorAll:()=>[],querySelector:()=>null,
    addEventListener(type,fn){this.listeners[type]=fn},scrollIntoView(){},focus(){},showModal(){this.open=true},close(){this.open=false}};
  const google={script:{get run(){let ok,no;const r=new Proxy({},{get:(_,k)=>k==='withSuccessHandler'?f=>(ok=f,r):k==='withFailureHandler'?f=>(no=f,r):(...a)=>{try{ok(plain(h.api[k](...a)))}catch(e){no(e)}}});return r}}};
  const window={google,SATUN_VERCEL:vercel,addEventListener(type,fn){onWindow[type]=fn},dispatchEvent(){},scrollTo(){}};
  const document={getElementById:node,querySelectorAll:selector=>marked.filter(el=>selector.includes('['+el.mark+']')),querySelector:()=>null,addEventListener(type,fn){(onDocument[type]??=[]).push(fn)}};
  const location={hash,host:'example.test',origin:'https://example.test',pathname:'/'};
  const visit=kind=>(state,title,url)=>{visits.push([kind,url]);location.hash=url};
  const navigator={share:async data=>{shared.push(plain(data))}};
  class Clock extends Date{constructor(...a){super(...(a.length?a:[now]))}static now(){return Date.parse(now)}}
  vm.runInNewContext(script,{window,google,document,location,navigator,history:{replaceState:visit('replace'),pushState:visit('push')},CustomEvent:class{},Date:Clock,Intl,Map,Set,setTimeout,clearTimeout,URL,URLSearchParams,Blob});
  await window.Satun.refresh();
  // A click on an element carrying the given data attributes, as the document-level handler sees it.
  const click=dataset=>{
    const attributes=Object.keys(dataset).map(k=>'data-'+k.replace(/[A-Z]/g,c=>'-'+c.toLowerCase()));
    const target={dataset,closest(selector){return attributes.some(a=>selector.includes('['+a+']'))?this:null}};
    for(const fn of onDocument.click)fn({target,preventDefault(){}});
  };
  const goto=next=>{location.hash=next;onWindow.hashchange()};
  return {nodes,window,click,goto,visits,shared,location};
}
const strip=html=>html.replace(/<wbr>/g,'').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ');
const rows=html=>html.split('class="mrow').slice(1).map(row=>strip('<'+row));
module.exports={site,strip,rows,plain};
