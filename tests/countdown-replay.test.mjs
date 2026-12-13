import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
const html=read('index.html');
function clip(a,b) {
  const i=html.indexOf(a),j=html.indexOf(b,i+1);assert.ok(i>=0&&j>i,a);return html.slice(i,j);
}
function fixture(){
  const noop=()=>{},starts=[],scores=[],events=new Map();
  let serial=0,interval;
  const settings={battleMode:'cpu',playerName:'A'};
  const c={SongenAudio:{unlock:noop,play:noop},crypto:{randomUUID:()=>('00000000-0000-4000-8000-'+String(++serial).padStart(12,'0'))},
    countStart:{record:id=>starts.push(id)},countedStarts:new WeakSet(),dom:{screens:{battle:{classList:{contains:()=>true}}},
      stage:{querySelectorAll:()=>[]},countdown:{classList:{add:noop,remove:noop}},sendStatus:{textContent:''}},
    state:{replayMode:false},GAME:{version:'fixture',durationSec:180},BATTLE_MODE:{cpu:'cpu',local2p:'local2p'},
    document:{hidden:false},window:{addEventListener:(k,fn)=>events.set(k,fn)},t:k=>k,
    cancelAnimationFrame:noop,requestAnimationFrame:fn=>{if(fn!==c.loop)fn();return 1},
    setInterval:fn=>{interval=fn;return ++serial},clearInterval:noop,resetInputBuffers:noop,
    setBattleControlsEnabled:noop,showScreen:noop,enableGameplayBrowserGuard:noop,disableGameplayBrowserGuard:noop,
    initializeBattleActors(){Object.assign(c.state,{stats:{},player:{name:'A'},cpu:{name:'B'}})},
    getStageRect:noop,keepFightersSeparated:noop,renderAll:noop,nowMs:()=>0,loop:noop,
    clamp:(x,a,b)=>Math.max(a,Math.min(x,b)),calcScore:()=>40,populateResult:noop,showOutcomeAfterFinish:noop,loadResultRanking:noop,
    sendReceipt:p=>scores.push(p.id),rankingRequest:0,lastWarningSecond:null,lastSettings:null,
    lastResult:null,activePlay:null};
  vm.runInNewContext(read('js/participation.js')+'\n'+[
    clip('function setupBattle(', 'function initializeBattleActors('),
    clip('function beginCountdown()', 'function loop(timestamp)'),
    clip('function finishBattle(', 'function renderOutcomeFighter('),
    clip('async function sendScoreAfterResult(', 'function getSupabasePublishableKey('),
    clip('function replayInputLog(', 'function serializePartState(')
  ].join('\n'),c);
  const begin=()=>c.setupBattle({...settings}),tick=(n=4)=>{for(let i=0;i<n;i++)interval()};
  return {c,starts,scores,begin,tick,events,stale:()=>interval};
}
for(const mode of ['hidden','pagehide'])test(mode+' before GO does not start; visible rematch counts once',()=>{
  const {c,starts,begin,tick,events,stale}=fixture();
  begin();tick(3);const old=stale();
  if(mode==='hidden')c.document.hidden=true;else events.get('pagehide')?.();
  tick(5);assert.deepEqual(starts,[]);assert.equal(c.state.running,false);
  c.document.hidden=false;events.get('pageshow')?.();tick(1);tick(2);
  assert.deepEqual(starts,[c.activePlay.id]);
  c.finishBattle('loss');begin();old();assert.equal(starts.length,1);tick();
  assert.equal(new Set(starts).size,2);
});
test('debug replay neither starts nor submits a named score',()=>{
  const {c,begin,tick,starts,scores}=fixture();
  begin();tick();c.finishBattle('loss');
  c.replayInputLog([]);tick();c.finishBattle('draw');
  assert.equal(starts.length,1);assert.deepEqual(scores,starts);
});
test('ordinary retry after debug replay is a real CPU game again',()=>{
  const {c,begin,tick,starts,scores}=fixture();
  begin();tick();c.finishBattle('loss');
  c.replayInputLog([]);tick();c.finishBattle('draw');
  begin();tick();assert.equal(c.state.replayMode,false);assert.equal(c.state.replayInputs,null);
  assert.equal(starts.length,2);c.finishBattle('retire');assert.deepEqual(scores,starts);
});

function scoreTab(localStorage, fetch) {
  const f=fixture(), {c}=f;
  const retry={addEventListener:(_,handler)=>{retry.click=handler}};
  Object.assign(c,{localStorage,fetch,$:()=>retry,loadResultRanking:async()=>{},
    submissionsInFlight:new Set(),unsavedReceipts:new Map(),acknowledgedReceipts:new Set(),
    getSupabasePublishableKey:()=>'',supabaseConfigured:()=>true,SUPABASE_URL:'https://fixture.invalid'});
  c.GAME.slug='songen_wo_kakeyouka';
  vm.runInNewContext([
    clip('function scoreStorage(', 'function getSupabasePublishableKey('),
    clip('async function submitScore(', 'function recordInputFrame('),
    clip("$('submissionRetryBtn').addEventListener", 'bindControls();')
  ].join('\n'), c);
  const send=c.sendScoreAfterResult;
  c.sendScoreAfterResult=r=>{f.done=send(r)};
  return {...f,retry,finish(){f.begin();f.tick();c.finishBattle('loss');return f.done}};
}
function tabs(){
  let raw=null, denied=false, fail;
  const storage={getItem(){if(denied)throw Error('denied');return raw},
    setItem(_,v){if(denied)throw Error('denied');raw=v}};
  const requests=[];
  const a=scoreTab(storage,(_,init)=>{
    requests.push(JSON.parse(init.body));
    return new Promise((_,reject)=>{fail=()=>reject(Error('offline'))});
  });
  const b=()=>scoreTab(storage,async(_,init)=>{
    const req=JSON.parse(init.body);requests.push(req);
    return {ok:true,text:async()=>JSON.stringify([{accepted:true,result_normalized_name:req.p_display_name,
      result_display_name:req.p_display_name,result_first_score:req.p_score,result_best_score:req.p_score,
      result_play_count:1,is_first_play:true,is_new_best:true,was_duplicate:true}])};
  });
  return {a,b,requests,storage,fail:()=>fail(),deny:value=>{denied=value}};
}
for(const when of ['before failure','after failure'])test('exact receipt committed by another tab '+when,async()=>{
  const {a,b,requests,storage,fail}=tabs();
  const pending=a.finish(), id=a.starts[0], other=b();
  if(when==='after failure'){
    fail();await pending;
    assert.equal(a.c.dom.sendStatus.textContent,'m095');assert.equal(a.retry.hidden,false);
  }
  await other.retry.click();
  assert.equal(a.c.SongenParticipation.read(storage)[id].status,'sent');
  if(when==='before failure'){fail();await pending}
  else await a.retry.click();
  assert.equal(a.c.dom.sendStatus.textContent,'m094');assert.equal(a.retry.hidden,true);
  assert.deepEqual(requests,[requests[0],requests[0]]);assert.equal(requests[0].p_submission_id,id);
  assert.deepEqual(a.starts,[id]);assert.deepEqual(other.starts,[]);
});
for(const kind of ['different ID','different score','denied'])test(kind+' is not confirmation',async()=>{
  const {a,b,requests,storage,fail,deny}=tabs();
  const pending=a.finish(), p=a.c.SongenParticipation, r=a.c.lastResult.receipt;
  if(kind==='denied'){await b().retry.click();deny(true)}
  else {
    const other=kind==='different ID'?{...r,id:'00000000-0000-4000-8000-000000000099'}:{...r,score:r.score+1};
    storage.setItem(p.KEY,JSON.stringify({[r.id]:r,[other.id]:{...other,status:'sent'}}));
  }
  fail();await pending;
  assert.equal(a.c.dom.sendStatus.textContent,'m095');assert.equal(a.retry.hidden,false);
  assert.ok(p.samePayload(a.c.unsavedReceipts.get(r.id),r));assert.deepEqual(a.starts,[r.id]);
  if(kind==='denied'){
    deny(false);await a.retry.click();assert.equal(a.c.dom.sendStatus.textContent,'m094');
    assert.equal(requests.length,2);
  }
});
test('late confirmation cannot relabel a same-name same-score rematch',async()=>{
  const {a,b,storage,fail}=tabs();
  const pending=a.finish(), old=a.c.lastResult.receipt;
  await b().retry.click();
  a.c.fetch=async()=>{throw Error('offline')};
  await a.finish();const current=a.c.lastResult.receipt;
  assert.equal(old.name,current.name);assert.equal(old.score,current.score);assert.notEqual(old.id,current.id);
  fail();await pending;
  const saved=a.c.SongenParticipation.read(storage);
  assert.equal(saved[old.id].status,'sent');assert.equal(saved[current.id].status,'failed');
  assert.equal(a.c.dom.sendStatus.textContent,'m095');assert.equal(a.retry.hidden,false);
  assert.deepEqual([...a.c.unsavedReceipts.keys()],[current.id]);
  assert.deepEqual(a.starts,[old.id,current.id]);
});
