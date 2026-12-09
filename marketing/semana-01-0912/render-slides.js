// uso: node render-slides.js <slides.html> <pasta-saida> <largura> <altura>
const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const [html, out, w, h] = process.argv.slice(2);
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1 });
  await p.goto('file://' + path.resolve(html)); await p.evaluate(() => document.fonts.ready);
  const ids = await p.$$eval('section.slide', e => e.map(x => x.id));
  require('fs').mkdirSync(out, { recursive: true });
  for (const id of ids) await (await p.$('#' + id)).screenshot({ path: path.join(out, id + '.png') });
  await b.close(); console.log('ok', ids.length);
})();
