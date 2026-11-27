import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {Window} from 'happy-dom';
const root=new URL('../',import.meta.url),html=fs.readFileSync(new URL('index.html',root),'utf8');
const official='https://chameleonjp-lab.github.io/songen_wo_kakeyouka/';
const tags='#尊厳を賭けようか #ゲーム制作';
const weight=s=>[...s.replace(/https?:\/\/\S+/g,'x'.repeat(23))].reduce((n,c)=>{const x=c.codePointAt(0);return n+(x<=0x10ff||(x>=0x2000&&x<=0x200d)||(x>=0x2010&&x<=0x201f)||(x>=0x2032&&x<=0x2037)?1:2)},0);
function setup(){const w=new Window({url:'https://songen.test/'});w.document.write(html.replace(/<script[\s\S]*?<\/script>/g,''));w.fetch=()=>{throw Error('No network permitted')};w.requestAnimationFrame=()=>0;w.cancelAnimationFrame=()=>{};w.setInterval=()=>0;w.setTimeout=()=>0;for(const file of ['messages.js','i18n.js','audio.js','participation.js'])w.eval(fs.readFileSync(new URL('js/'+file,root),'utf8'));w.eval(html.split('  <script>')[1].split('</script>')[0]+';globalThis.shareApi={makeShareText};');return w;}
test('all locale real share builders retain game/result/score/URL and exactly two final hashtags within X limit',async()=>{const w=setup();try{for(const lang of w.SongenI18n.options){w.SongenI18n.set(lang);const home=w.SongenI18n.t('m121',{p0:'尊厳を賭けようか',p1:official});assert.ok(home.endsWith('\n'+tags),lang+' home tags');assert.equal((home.match(/https:\/\//g)||[]).length,1);assert.ok(weight(home)<=280);for(const [outcome,key]of [['win','m036'],['loss','m112'],['retire','m030'],['draw','m113']])for(const mode of ['cpu','local2p'])for(const score of [-100,0,100000000]){const r={outcome,battleMode:mode,score,playerName:'PRIVATE_NAME',cpuName:'PRIVATE_CPU'},before=JSON.stringify(r),text=w.shareApi.makeShareText(r);assert.equal(text,`尊厳を賭けようか\n${w.SongenI18n.t(mode==='cpu'?'m005':'m006')} / ${w.SongenI18n.t(key)}\n${w.SongenI18n.t('m082',{p0:'',p1:'',p2:'',p3:score,p4:''}).split('\n')[2]}\n${official}\n${tags}`);assert.ok(weight(text)<=280,lang);assert.ok(!text.includes('PRIVATE'));assert.equal(JSON.stringify(r),before)}}}finally{await w.happyDOM.close()}});
test('home and social metadata use the same published 1200x630 PNG', async () => {
  const w = new Window({ url: official });
  try {
    w.document.write(html.replace(/<script[\s\S]*?<\/script>/g, ''));
    const meta = key => w.document.querySelector(`meta[property="${key}"],meta[name="${key}"]`)?.content;
    assert.equal(meta('og:url'), official);
    assert.equal(meta('og:image'), `${official}assets/social-card.png?v=20261127-2`);
    assert.equal(meta('twitter:image'), meta('og:image'));
    assert.equal(w.document.querySelector('#homeScreen .home-thumbnail').src, meta('og:image'));
    assert.equal(meta('twitter:card'), 'summary_large_image');
    assert.equal(meta('og:image:width'), '1200');
    assert.equal(meta('og:image:height'), '630');
    assert.ok(meta('og:image:alt')?.includes('尊厳を賭けようか'));
    const image = fs.readFileSync(new URL('assets/social-card.png', root));
    assert.equal(image.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.equal(image.readUInt32BE(16), 1200);
    assert.equal(image.readUInt32BE(20), 630);
  } finally {
    await w.happyDOM.close();
  }
});
test('build stages the fixed social image without copying development documents',async()=>{const {mkdtemp,mkdir,writeFile,readFile,stat}=await import('node:fs/promises');const {tmpdir}=await import('node:os');const {join}=await import('node:path');const {spawnSync}=await import('node:child_process');const dir=await mkdtemp(join(tmpdir(),'songen-stage-'));await mkdir(join(dir,'js'));await mkdir(join(dir,'assets'));await mkdir(join(dir,'docs'));await writeFile(join(dir,'index.html'),'site');await writeFile(join(dir,'js','game.js'),'game');await writeFile(join(dir,'assets','social-card.png'),'fixed-image');await writeFile(join(dir,'docs','private.md'),'not-for-public-site');const r=spawnSync(process.execPath,[new URL('tools/build.mjs',root).pathname],{cwd:dir,encoding:'utf8'});assert.equal(r.status,0,r.stderr);assert.equal(await readFile(join(dir,'_site/assets/social-card.png'),'utf8'),'fixed-image');await assert.rejects(stat(join(dir,'_site/docs/private.md')));});

test('UTF-8 declaration remains within the first 1024 encoded bytes',()=>{const at=Buffer.from(html).indexOf(Buffer.from('<meta charset="utf-8"'));assert.ok(at>=0&&at<1024,'charset offset '+at)});
