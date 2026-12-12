import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const html=await readFile(new URL('../index.html',import.meta.url),'utf8');
const impl=html.slice(html.indexOf('const slug = "songen_wo_kakeyouka";'),html.indexOf('return createPlayStartHandoff(window);'));
const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222';
const first='songen_wo_kakeyouka:play-start-handoff:v1:'+a,second='songen_wo_kakeyouka:play-start-handoff:v1:'+b;
const t=Date.parse('2026-12-09T14:59:59Z');
const server=createServer((_req,res)=>res.writeHead(200,{'content-type':'text/html'}).end(`<!doctype html><script>
 ${impl}
 window.make=function(write){
   const host={navigator,localStorage,crypto,dispatchEvent:event=>dispatchEvent(event),
     addEventListener(){},setTimeout(){return 1},clearTimeout(){}};
   return createPlayStartHandoff(host,{enabled:true,now:()=>${t},load:async()=>({PLAY_START_DURABLE_HANDOFF:1,recordPlayStart:write})});
 };
 window.makeOffline=function(at){
   let onlineStore=false, imports=0,serial=0;
   const callbacks=new Map(), listeners=new Map();
   const host={navigator:{onLine:false},
     get localStorage(){if(!onlineStore)throw Error('temporarily unavailable');return localStorage;},
     get indexedDB(){throw Error('temporarily unavailable');},
     addEventListener:(k,f)=>listeners.set(k,f),dispatchEvent:event=>dispatchEvent(event),
     setTimeout(fn){callbacks.set(++serial,fn);return serial;},clearTimeout:id=>callbacks.delete(id)};
   const q=createPlayStartHandoff(host,{enabled:true,now:()=>at,load:async()=>{imports++;throw Error('offline');}});
   return {q,allow:()=>{onlineStore=true;},imports:()=>imports,callbacks,listeners};
 };
 </script>`));
await new Promise(r=>server.listen(0,'127.0.0.1',r));
let browser;
try {
 browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
 const ctx=await browser.newContext();
 const origin='http://127.0.0.1:'+server.address().port+'/';
 await ctx.route('**/*',req=>req.request().url().startsWith(origin)?req.continue():req.abort());
 const [left,right]=await Promise.all([ctx.newPage(),ctx.newPage()]);
 await Promise.all([left.goto(origin),right.goto(origin)]);
 const answer=await left.evaluate(async({a,b,t,first,second})=>{
   localStorage.setItem(first,JSON.stringify({startedAt:t,legacyAttempted:false}));
   localStorage.setItem(second,JSON.stringify({startedAt:t+2000,legacyAttempted:false}));
   const calls=[];
   const out=make(async(slug,data)=>{calls.push([slug,data.id,data.startedAt]);return data.id!==a;});
   await out.flush();
   return {calls:calls.sort((left,right)=>left[1].localeCompare(right[1])),old:JSON.parse(localStorage.getItem(first)),accepted:localStorage.getItem(second)};
 },{a,b,t,first,second});
 assert.deepEqual(answer,{calls:[['songen_wo_kakeyouka',a,t],['songen_wo_kakeyouka',b,t+2000]],old:{startedAt:t,legacyAttempted:false},accepted:null});
 await left.evaluate(({t,first})=>{
  localStorage.clear();
  localStorage.setItem(first,JSON.stringify({startedAt:t,legacyAttempted:false}));
  window.pending=make(async()=>{await new Promise(resolve=>window.allowMove=resolve);return true;});
 },{first,t});
 await left.waitForFunction(()=>typeof allowMove==='function');
 await right.evaluate(({first,t})=>localStorage.setItem(first,JSON.stringify({startedAt:t+50,legacyAttempted:false})),{first,t});
 await left.waitForFunction(({first,t})=>localStorage.getItem(first)===JSON.stringify({startedAt:t+50,legacyAttempted:false}),{first,t},{polling:50,timeout:5000});
 await left.evaluate(async()=>{allowMove();await pending.flush();});
 assert.deepEqual(await right.evaluate(first=>JSON.parse(localStorage.getItem(first)),first),{startedAt:t+50,legacyAttempted:false});
 const offline=await ctx.newPage();await offline.goto(origin);
 const recovered=await offline.evaluate(async({b,second,t})=>{
   const f=makeOffline(t);f.q.record(b);
   for(let i=0;i<20&&!f.callbacks.size;i++)await Promise.resolve();
   if(f.callbacks.size!==1)throw Error('storage recovery not armed');
   const before=localStorage.getItem(second);
   f.allow();
   for(const [i,callback] of [...f.callbacks]){f.callbacks.delete(i);callback();}
   return {before,after:JSON.parse(localStorage.getItem(second)),loads:f.imports()};
 },{b,t,second});
 assert.deepEqual(recovered,{before:null,after:{startedAt:t,legacyAttempted:false},loads:0});
 await offline.close();
 const reopened=await ctx.newPage();await reopened.goto(origin);
 assert.deepEqual(await reopened.evaluate(key=>JSON.parse(localStorage.getItem(key)),second),recovered.after);
 await reopened.close();
 console.log('Chromium: a deferred start does not block a later JST-day start; a newer local value is never deleted.');
}finally{await browser?.close();server.close();}
