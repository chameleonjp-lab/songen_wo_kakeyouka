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
