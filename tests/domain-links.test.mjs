import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Window } from 'happy-dom';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const original = 'https://chameleonjp-lab.github.io';
const custom = 'https://chameleonjp.com';
const game = 'songen_wo_kakeyouka';
const route = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
  .find(([, code]) => code.includes('link.pathname + link.search'))[1];
const share = html.match(/\n      url: (.+),\n      labUrl:/)[1];

test('series links and shared game use only the current approved site', async () => {
  for (const origin of [original, custom, custom + '.example', 'http://localhost:4173']) {
    const win = new Window({url: origin + '/' + game + '/?lang=ja#test'});
    try {
      win.document.write(html.replace(/<script[\s\S]*?<\/script>/g, ''));
      const links = [...win.document.querySelectorAll('a.home-game-link')];
      assert.equal(links.length, 2);
      const paths = links.map(link => link.pathname);
      const site = origin === custom ? custom : original;
      win.eval(route);
      assert.deepEqual(links.map(link => link.href), paths.map(path => site + path));
      assert.equal(win.eval(share), site + '/' + game + '/');
    } finally {
      await win.happyDOM.close();
    }
  }
});
