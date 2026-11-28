import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import vm from 'node:vm';
import {Window} from 'happy-dom';
const accepted={accepted:true,result_normalized_name:'名',result_display_name:'名',result_first_score:42,result_best_score:42,result_play_count:1,is_first_play:true,is_new_best:true,was_duplicate:false};
const root=new URL('../',import.meta.url);const html=readFileSync(new URL('index.html',root),'utf8');
function setup(options={}){const window=new Window({url:'https://example.invalid/'});if(options.denyStorage)Object.defineProperty(window,'localStorage',{get(){throw new Error('SecurityError')}});window.document.write(html.replace(/<script[\s\S]*?<\/script>/g,''));const calls=[];window.fetch=async(url,options)=>{calls.push({url,body:JSON.parse(options.body)});return{ok:true,text:async()=>JSON.stringify(url.endsWith('submit_score_once_shared_v1')?[accepted]:[])}};window.requestAnimationFrame=()=>0;window.cancelAnimationFrame=()=>{};window.setInterval=()=>0;window.setTimeout=()=>0;const context=window;
 for(const file of ['messages.js','i18n.js','audio.js','participation.js'])window.eval(readFileSync(new URL('js/'+file,root),'utf8'));
 window.eval(html.split('  <script>')[1].split('</script>')[0]+`;globalThis.testApi={collectSettings,setupBattle,initializeBattleActors,finishBattle,showOnlineLobby,makeShareText,sendScoreAfterResult,sendReceipt,loadResultRanking,fetchResultRanking,calcScore,getProjectileImpactInfo,renderAll,renderOutcomeFighter,dom,state, get last(){return lastResult},get active(){return activePlay},setLast(r){lastResult=r}}`);
 return{w:window,api:window.testApi,calls};}
test('runtime initializes, name lives at home, anonymous starts without public score',async()=>{const x=setup();const field=x.w.document.getElementById('playerNameInput');assert.equal(field.closest('section').id,'homeScreen');field.value='  ';const settings=x.api.collectSettings();assert.ok(settings);x.api.setupBattle(settings);assert.equal(x.api.active.eligible,false);assert.equal(x.calls.length,0);await x.w.happyDOM.close()});
test('the public home starts local CPU play and links to the other two games', async () => {
  const { w, api, calls } = setup();
  try {
    for (const id of ['homeLocal2pBtn', 'homeOnlineBtn']) {
      assert.equal(w.document.getElementById(id), null, id);
    }
    const home = w.document.getElementById('homeScreen');
    w.SongenI18n.set('ja');
    const online = home.querySelector('#homeOnlineLink');
    const series = home.querySelector('#homeSeriesLink');
    assert.equal(online.textContent, 'オンライン対戦');
    assert.equal(online.href, 'https://chameleonjp-lab.github.io/songen_wo_kakeyouka3/');
    assert.equal(series.textContent, '連続5試合');
    assert.equal(series.href, 'https://chameleonjp-lab.github.io/songen_wo_kakeyouka2/');
    const button = w.document.getElementById('homeCpuBtn');
    assert.ok(button);
    button.click();
    assert.ok(w.document.getElementById('setupScreen').classList.contains('active'));
    assert.equal(api.state.battleMode, 'cpu');
    assert.equal(calls.length, 0);
  } finally {
    await w.happyDOM.close();
  }
});
test('the internal online mock accepts an empty, whitespace-only, or named player', async () => {
  for (const name of ['', ' \u3000 ', 'カメレオン']) {
    const { w, api, calls } = setup();
    try {
      const field = w.document.getElementById('playerNameInput');
      field.value = name;
      api.showOnlineLobby();
      w.document.getElementById('onlinePassInput').value = 'test-pass';
      w.document.getElementById('onlineJoinBtn').click();
      await new Promise(resolve => setImmediate(resolve));
      assert.equal(api.state.onlineSession?.slotId, 1);
      assert.ok(w.document.getElementById('onlineLobbyScreen').classList.contains('active'));
      assert.equal(field.value, name);
      assert.equal(calls.length, 0);
    } finally {
      await w.happyDOM.close();
    }
  }
});
test('the CPU game accepts an empty, whitespace-only, or named player from the home screen', async () => {
  for (const name of ['', ' \u3000 ', 'カメレオン']) {
    const { w, api, calls } = setup();
    try {
      const field = w.document.getElementById('playerNameInput');
      field.value = name;
      w.document.getElementById('homeCpuBtn').click();
      w.document.getElementById('setupStartBtn').click();
      assert.equal(api.active?.mode, 'cpu');
      assert.equal(api.active?.name, name.trim());
      assert.equal(api.active?.eligible, Boolean(name.trim()));
      assert.equal(calls.length, 0);
    } finally {
      await w.happyDOM.close();
    }
  }
});
test('X share excludes player and opponent names and uses the GitHub Pages URL',async()=>{const x=setup();const text=x.api.makeShareText({outcome:'win',score:5,battleMode:'cpu',playerName:'PRIVATE',cpuName:'OTHER'});assert.ok(!text.includes('PRIVATE'));assert.ok(!text.includes('OTHER'));assert.ok(text.includes('https://chameleonjp-lab.github.io/songen_wo_kakeyouka/'));assert.ok(!text.includes('https://chameleonjp.codeberg.page/songen_wo_kakeyouka/'));await x.w.happyDOM.close()});
test('named receipts retain UUID on retries; anonymous and local games do not submit',async()=>{const x=setup();const p=x.w.SongenParticipation;const play=p.begin('名','cpu',()=>x.w.crypto.randomUUID());const r={receipt:p.finish(play,42,'v'),battleMode:'cpu'};x.api.setLast(r);await x.api.sendScoreAfterResult(r);await x.api.sendScoreAfterResult(r);const sends=x.calls.filter(c=>c.url.endsWith('submit_score_once_shared_v1'));assert.equal(sends.length,1);assert.equal(sends[0].body.p_submission_id,play.id);assert.ok(x.calls.filter(c=>c.url.endsWith('get_best_score_ranking')).every(c=>c.body.p_limit===30));await x.w.happyDOM.close()});
test('cleared home name is not resurrected when opening setup',async()=>{const x=setup();const field=x.w.document.getElementById('playerNameInput');field.value='古い名';field.dispatchEvent(new x.w.Event('input'));field.value='';field.dispatchEvent(new x.w.Event('input'));x.w.document.getElementById('homeCpuBtn').click();assert.equal(field.value,'');await x.w.happyDOM.close()});
test('failed named submission persists unchanged ID; retry never calls legacy endpoint',async()=>{const x=setup();const p=x.w.SongenParticipation;const id=x.w.crypto.randomUUID();const r={receipt:p.finish(p.begin('名','cpu',()=>id),42,'v'),battleMode:'cpu'};x.api.setLast(r);let attempts=0;x.w.fetch=async(url,options)=>{x.calls.push({url,body:JSON.parse(options.body)});if(url.endsWith('submit_score_once_shared_v1')&&++attempts===1)return{ok:false,status:404,text:async()=>'{"message":"not installed"}'};return{ok:true,text:async()=>JSON.stringify(url.endsWith('submit_score_once_shared_v1')?[accepted]:[])}};await x.api.sendScoreAfterResult(r);assert.equal(p.read(x.w.localStorage)[id].status,'failed');await x.api.sendReceipt(p.read(x.w.localStorage)[id]);const writes=x.calls.filter(c=>c.url.includes('/submit_'));assert.equal(writes.length,2);assert.deepEqual(writes[0].body,writes[1].body);assert.ok(writes.every(c=>c.url.endsWith('/submit_score_once_shared_v1')));await x.w.happyDOM.close()});
test('late ranking responses cannot replace a newer refresh',async()=>{const x=setup();let resolveFirst;let n=0;x.w.fetch=async()=>{n++;if(n===1)return new Promise(resolve=>{resolveFirst=resolve});return{ok:true,text:async()=>JSON.stringify([{display_name:'new',score:20,rank_no:1}])}};const first=x.api.loadResultRanking();await x.api.loadResultRanking();resolveFirst({ok:true,text:async()=>JSON.stringify([{display_name:'old',score:1,rank_no:1}])});await first;const text=x.w.document.getElementById('resultRankingContent').textContent;assert.ok(text.includes('new'));assert.ok(!text.includes('old'));await x.w.happyDOM.close()});
test('IME cannot start a run and language changes preserve pending score and simulation time',async()=>{const x=setup();const field=x.w.document.getElementById('playerNameInput');field.value='名';field.dispatchEvent(new x.w.Event('compositionstart'));assert.equal(x.api.collectSettings(),null);field.dispatchEvent(new x.w.Event('compositionend'));x.api.setupBattle(x.api.collectSettings());const id=x.api.active.id;x.api.state.simulationTimeMs=1250;x.w.SongenI18n.set('en');assert.equal(x.api.active.id,id);assert.equal(x.api.state.simulationTimeMs,1250);assert.equal(x.calls.length,0);await x.w.happyDOM.close()});
test('HTTP 200 malformed, rejected, null, empty, or mismatched receipt is never marked sent',async()=>{for(const body of ['invalid','null','[]',JSON.stringify([{accepted:false}]),JSON.stringify([{...accepted,submission_id:'different'}])]){const x=setup();const p=x.w.SongenParticipation;const receipt=p.finish(p.begin('名','cpu',()=>x.w.crypto.randomUUID()),42,'v');x.w.fetch=async()=>({ok:true,text:async()=>body});await x.api.sendReceipt(receipt);assert.equal(p.read(x.w.localStorage)[receipt.id].status,'failed',body);await x.w.happyDOM.close()}});
test('localStorage getter SecurityError does not block initialization or anonymous start',async()=>{const x=setup({denyStorage:true});x.w.document.getElementById('playerNameInput').value='';const settings=x.api.collectSettings();assert.ok(settings);x.api.setupBattle(settings);assert.equal(x.api.active.eligible,false);const r={receipt:x.w.SongenParticipation.finish(x.api.active,5,'v'),battleMode:'cpu'};x.api.setLast(r);await x.api.sendScoreAfterResult(r);assert.equal(x.calls.filter(c=>c.url.includes('/submit_')).length,0);await x.w.happyDOM.close()});
test('all 15 languages repaint without changing user names, score, clock, or receipt',async()=>{const x=setup();const input=x.w.document.getElementById('playerNameInput');input.value='固有名';x.api.setupBattle(x.api.collectSettings());const id=x.api.active.id;x.api.state.simulationTimeMs=9000;for(const locale of x.w.SongenI18n.options){x.w.SongenI18n.set(locale);assert.equal(input.value,'固有名');assert.equal(x.api.active.id,id);assert.equal(x.api.state.simulationTimeMs,9000);assert.equal(x.w.document.documentElement.lang,locale);assert.ok(x.w.document.getElementById('homeShareBtn').textContent.length>0)}assert.equal(x.calls.length,0);await x.w.happyDOM.close()});
test('stored sent receipt with another payload cannot falsely confirm or send a new result',async()=>{const x=setup();const p=x.w.SongenParticipation;const id=x.w.crypto.randomUUID();const old=p.finish(p.begin('OLD','cpu',()=>id),7,'v');p.save(x.w.localStorage,{...old,status:'sent'});const receipt={...old,name:'NEW',score:8};x.api.setLast({receipt});await x.api.sendReceipt(receipt);assert.equal(x.calls.length,0);assert.equal(p.read(x.w.localStorage)[id].name,'OLD');assert.equal(p.read(x.w.localStorage)[id].score,7);assert.ok(x.w.document.getElementById('sendStatus').textContent.length>0);await x.w.happyDOM.close()});
test('malformed HTTP 200 ranking is failure, not an empty leaderboard',async()=>{for(const body of ['bad json','null','{}']){const x=setup();x.w.fetch=async()=>({ok:true,text:async()=>body});await x.api.loadResultRanking();assert.equal(x.w.document.getElementById('resultRankingContent').textContent,x.w.SongenI18n.t('m092'));await x.w.happyDOM.close()}});
test('malformed ranking rows never become fabricated unnamed zero-score records',async()=>{for(const row of [null,1,'bad',{}, {foo:1},{display_name:'A',rank_no:1},{display_name:'A',rank_no:1,score:'no'}, {display_name:'A',score:10,rank_no:0}]){const x=setup();x.w.fetch=async()=>({ok:true,text:async()=>JSON.stringify([row])});await x.api.loadResultRanking();assert.equal(x.w.document.getElementById('resultRankingContent').textContent,x.w.SongenI18n.t('m092'));await x.w.happyDOM.close()}});
test('valid ties, score zero/negative and Unicode names retain server order and rank',async()=>{const x=setup();const rows=[{display_name:'あ👨‍👩‍👧‍👦',score:0,rank_no:1},{display_name:'李',best_score:0,rank_no:1},{display_name:'Ж',score:-20,rank_no:3}];x.w.fetch=async()=>({ok:true,text:async()=>JSON.stringify(rows)});await x.api.loadResultRanking();const lis=[...x.w.document.querySelectorAll('#resultRankingContent li')];assert.equal(lis.length,3);assert.deepEqual(lis.map(li=>li.value),[1,1,3]);assert.ok(lis[0].textContent.includes('あ👨‍👩‍👧‍👦'));assert.ok(lis[0].textContent.includes('0'));assert.ok(lis[2].textContent.includes('-20'));await x.w.happyDOM.close()});
test('oversized ranking, excess rows and missing/malformed identity or rank fail closed',async()=>{for(const rows of [[{display_name:'A',score:1}], [{display_name:5,score:1,rank_no:1}], [{display_name:'A',score:null,rank_no:1}], Array.from({length:31},()=>({display_name:'A',score:0,rank_no:1})),[{display_name:'A'.repeat(1024*1024),score:0,rank_no:1}]]){const x=setup();x.w.fetch=async()=>({ok:true,text:async()=>JSON.stringify(rows)});await x.api.loadResultRanking();assert.equal(x.w.document.getElementById('resultRankingContent').textContent,x.w.SongenI18n.t('m092'));await x.w.happyDOM.close()}});
test('normal ACK from a different owner cannot confirm this play',async()=>{const x=setup();const p=x.w.SongenParticipation;const receipt=p.finish(p.begin('名','cpu',()=>x.w.crypto.randomUUID()),42,'v');x.w.fetch=async()=>({ok:true,text:async()=>JSON.stringify([{...accepted,result_normalized_name:'別人',result_display_name:'別人'}])});await x.api.sendReceipt(receipt);assert.equal(p.read(x.w.localStorage)[receipt.id].status,'failed');await x.w.happyDOM.close()});
test('ACK persistence failure must not display confirmed stored success',async()=>{const x=setup();const p=x.w.SongenParticipation;const receipt=p.finish(p.begin('名','cpu',()=>x.w.crypto.randomUUID()),42,'v');x.api.setLast({receipt});const proto=Object.getPrototypeOf(x.w.localStorage);const original=proto.setItem;let denied=0;proto.setItem=function(k,v){if(v.includes('"status":"sent"')){denied++;throw Error('quota')}return original.call(this,k,v)};await x.api.sendReceipt(receipt);assert.equal(denied,1);assert.notEqual(x.w.document.getElementById('sendStatus').textContent,x.w.SongenI18n.t('m094'));proto.setItem=original;await x.w.happyDOM.close()});
test('unsaved quota result has a visible real retry control and can recover',async()=>{const x=setup();const p=x.w.SongenParticipation;const receipt=p.finish(p.begin('名','cpu',()=>x.w.crypto.randomUUID()),42,'v');x.api.setLast({receipt});const proto=Object.getPrototypeOf(x.w.localStorage),original=proto.setItem;let quota=true;proto.setItem=function(k,v){if(quota)throw Error('quota');return original.call(this,k,v)};await x.api.sendReceipt(receipt);assert.equal(x.w.document.getElementById('submissionRetryBtn').hidden,false);quota=false;x.w.document.getElementById('submissionRetryBtn').dispatchEvent(new x.w.Event('click'));await new Promise(r=>setImmediate(r));assert.equal(p.read(x.w.localStorage)[receipt.id].status,'sent');assert.equal(x.calls.filter(c=>c.url.includes('/submit_')).length,1);proto.setItem=original;await x.w.happyDOM.close()});
test('accepted ACK with failed local commit retries storage only, not the RPC',async()=>{const x=setup();const p=x.w.SongenParticipation;const receipt=p.finish(p.begin('名','cpu',()=>x.w.crypto.randomUUID()),42,'v');x.api.setLast({receipt});const proto=Object.getPrototypeOf(x.w.localStorage),original=proto.setItem;let quota=true;proto.setItem=function(k,v){if(quota&&v.includes('"status":"sent"'))throw Error('quota');return original.call(this,k,v)};await x.api.sendReceipt(receipt);quota=false;await x.api.sendReceipt(receipt);assert.equal(x.calls.filter(c=>c.url.includes('/submit_')).length,1);assert.equal(p.read(x.w.localStorage)[receipt.id].status,'sent');proto.setItem=original;await x.w.happyDOM.close()});

test('independent: colliding new receipt cannot hide old pending record from real retry button',async()=>{const x=setup();const p=x.w.SongenParticipation;const id=x.w.crypto.randomUUID();const old=p.finish(p.begin('名','cpu',()=>id),42,'v');p.save(x.w.localStorage,old);const collision={...old,name:'OTHER',score:99};x.api.setLast({receipt:collision});await x.api.sendReceipt(collision);x.w.document.getElementById('submissionRetryBtn').dispatchEvent(new x.w.Event('click'));await new Promise(r=>setImmediate(r));assert.equal(x.calls.filter(c=>c.url.includes('/submit_')).length,1);assert.equal(p.read(x.w.localStorage)[id].status,'sent');await x.w.happyDOM.close()});


test('normal ACK int4 bounds and descending best preserve pending result until valid same-payload retry',async()=>{
 for(const patch of [{result_first_score:2147483648},{result_first_score:-2147483649},{result_best_score:2147483648},{result_best_score:-2147483649},{result_play_count:2147483648},{result_best_score:41}]){
  const x=setup();const P=x.w.SongenParticipation;const r=P.finish(P.begin('名','cpu',()=>x.w.crypto.randomUUID()),42,'v');let invalid=true;const calls=[];
  x.w.fetch=async(url,opts)=>{calls.push(JSON.parse(opts.body));return{ok:true,text:async()=>JSON.stringify([{...accepted,...(invalid?patch:{result_first_score:-1})}])};};
  await x.api.sendReceipt(r);assert.equal(P.read(x.w.localStorage)[r.id].status,'failed',JSON.stringify(patch));invalid=false;await x.api.sendReceipt(P.read(x.w.localStorage)[r.id]);assert.equal(P.read(x.w.localStorage)[r.id].status,'sent');assert.deepEqual(calls[0],calls[1]);await x.w.happyDOM.close();
 }
});

test('a crouching fighter brings the last arm forward only after losing both feet', async () => {
  const { w, api } = setup();
  try {
    api.initializeBattleActors(api.collectSettings());
    for (const [target, attacker, front, back, direction] of [
      [api.state.player, api.state.cpu, 'Right', 'Left', 1],
      [api.state.cpu, api.state.player, 'Left', 'Right', -1],
    ]) {
      target.parts[`${front.toLowerCase()}Arm`].broken = true;
      const backArm = `${back.toLowerCase()}Arm`;
      target.parts[`${front.toLowerCase()}Foot`].broken = true;
      target.crouch = true;
      const attack = { owner: attacker.id, target: target.id, height: 'low' };
      const frontNode = w.document.getElementById(`${target.id}${front}Arm`);
      const backNode = w.document.getElementById(`${target.id}${back}Arm`);

      api.renderAll();
      assert.equal(frontNode.textContent, '');
      assert.equal(backNode.textContent, '💪');
      const footImpact = api.getProjectileImpactInfo(attack, 100);
      assert.equal(footImpact.part, `${back.toLowerCase()}Foot`);
      assert.equal(footImpact.x, target.x + direction * 19);

      target.parts[footImpact.part].broken = true;
      api.renderAll();
      assert.equal(frontNode.textContent, '💪');
      assert.equal(backNode.textContent, '');
      assert.equal(frontNode.classList.contains('guard-arm'), false);
      const armImpact = api.getProjectileImpactInfo(attack, 100);
      assert.equal(armImpact.part, backArm);
      assert.equal(armImpact.x, target.x + direction * 38);
      api.renderOutcomeFighter(target, api.dom.outcomeFighters[target.id], api.dom.outcomeCards[target.id]);
      assert.equal(api.dom.outcomeFighters[target.id][`${front.toLowerCase()}Arm`].textContent, '💪');

      target.crouch = false;
      api.renderAll();
      assert.equal(frontNode.textContent, '');
      assert.equal(backNode.textContent, '💪');
      assert.equal(api.getProjectileImpactInfo({ ...attack, height: 'mid' }, 100).part, 'heart');
    }
  } finally {
    await w.happyDOM.close();
  }
});
