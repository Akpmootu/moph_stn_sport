const fs=require('node:fs');const vm=require('node:vm');
for(const file of fs.readdirSync('apps-script').filter(f=>f.endsWith('.gs')))new vm.Script(fs.readFileSync('apps-script/'+file,'utf8'),{filename:file});
const html=fs.readFileSync('apps-script/Index.html','utf8')+fs.readFileSync('apps-script/Features.html','utf8')+fs.readFileSync('admin/panes.html','utf8');
for(const [,script] of html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g))new vm.Script(script);
JSON.parse(fs.readFileSync('apps-script/appsscript.json','utf8'));
for(const file of ['sw.js','install.js'])new vm.Script(fs.readFileSync('pwa/'+file,'utf8'),{filename:file});
JSON.parse(fs.readFileSync('pwa/manifest.webmanifest','utf8'));
// The chosen theme is the only thing the site may keep in the browser; names and phone numbers never are.
if(/localStorage(?!\.(?:getItem|setItem)\('satun-theme')/.test(html))throw Error('Browser persistence is not allowed');
if(!html.includes('id="articleImage"'))throw Error('Missing image input');
console.log('Apps Script, browser JavaScript and manifest checks passed');
