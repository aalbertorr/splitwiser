// Casi particolari che in passato davano un risultato sbagliato.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { creaFoglio, serviApp } from './finto-foglio.mjs';
import { aggiungi, dispositivo, fermo, quando, righe } from './dispositivo.mjs';

test('casi particolari', async (t) => {
  const server = await serviApp();
  const url = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch();
  t.after(async () => { await browser.close(); server.close(); });
  const foglio = creaFoglio();
  const { p, rete, errori } = await dispositivo(browser, url, foglio, foglio.chiavi[0]);
  p.setDefaultTimeout(5000);
  const chiudi = async () => { if (await p.locator('#scheda').isVisible()) await p.click('#ann'); };
  const scegliCat = (m, c) => () => p.selectOption('#cat', JSON.stringify([m, c]));

  await t.test('una descrizione che comincia come un\'altra non ne prende la divisione', async () => {
    await aggiungi(p, '3', 'Affitto', scegliCat('Casa', 'Affitto'));
    await aggiungi(p, '3', 'Affitto', scegliCat('Casa', 'Affitto'));
    await aggiungi(p, '2', 'Bar', async () => {
      await scegliCat('Mangiare fuori', 'Bar e colazioni')();
      await p.click('[data-div="100"]');
    });
    await p.click('nav [data-nuova]');
    await p.locator('#des').pressSequentially('Barbiere');
    assert.equal(await p.getAttribute('[data-div="50"]', 'aria-pressed'), 'true');
    assert.equal(await p.inputValue('#cat'), JSON.stringify(['Casa', 'Affitto']));
  });
  await chiudi();

  await t.test('la percentuale scelta con il cursore resta anche scrivendo dopo la descrizione', async () => {
    foglio.fogli.Impostazioni.righe[1][1] = 70;
    await p.click('#stato');
    await p.click('[data-pagina="impostazioni"]');
    await p.waitForFunction(() => document.querySelector('#pre')?.value === '70');
    await p.click('nav [data-nuova]');
    await p.locator('#per').fill('30');
    await p.fill('#des', 'Bar');
    assert.equal(await p.textContent('#pv'), '30%');
    await p.click('[data-div="x"]');
    assert.equal(await p.textContent('#pv'), '30%');
  });
  await chiudi();

  await t.test('l\'anno scritto con due cifre non viene accettato', async () => {
    await p.click('nav [data-nuova]');
    await p.fill('#imp', '5');
    await p.fill('#dat', '0026-12-31');
    await p.click('#scheda .pri');
    await p.waitForTimeout(300);
    assert.equal(await p.locator('#scheda').isVisible(), true);
  });
  await chiudi();

  await t.test('dopo Avanti, il tasto Indietro chiude ancora la pagina della spesa', async () => {
    await p.click('nav [data-nuova]');
    await p.click('#ann');
    await p.waitForFunction(() => !history.state);
    await p.goForward();
    await p.click('nav [data-nuova]');
    await p.goBack();
    await p.waitForSelector('#scheda', { state: 'hidden' });
  });
  await chiudi();

  await t.test('le spese di una macrocategoria eliminata si filtrano, e il filtro si può togliere', async () => {
    foglio.fogli.Categorie.righe = foglio.fogli.Categorie.righe.filter((r) => r[0] !== 'Mangiare fuori');
    await p.click('[data-pagina="impostazioni"]');
    await p.click('#stato');
    await p.waitForSelector('[data-cmacro="Mangiare fuori"]', { state: 'detached' });
    await p.click('[data-pagina="casa"]');
    await p.click('[data-macro="Mangiare fuori"]');
    assert.equal(await p.inputValue('#filtro'), JSON.stringify(['Mangiare fuori']));
    assert.equal(await p.locator('#lista [data-spesa]').count(), 1);
    await p.selectOption('#filtro', '');
    assert.equal(await p.locator('#lista [data-spesa]').count(), 3);
  });

  await t.test('le quote scritte a mano nel foglio si vedono giuste e si possono riprendere', async () => {
    foglio.fogli.Spese.righe.push(['', '2026-01-02', 'A mano', 'Casa', '', 10, 'Ada', '', 9, 1, '', '', '', '']);
    await p.click('#stato');
    await p.click('[data-pagina="spese"]');
    await p.fill('#cerca', 'A mano');
    await p.click('[data-spesa]:has-text("A mano")');
    await p.click('[data-div="50"]');
    await p.click('[data-div="fisse"]', { timeout: 2000 });
    assert.match(await p.textContent('#q1'), /9,00/);
    await p.fill('#imp', '20');
    assert.match(await p.textContent('#q1'), /14,00/);
    await p.click('#scheda .pri');
    await quando(() => righe(foglio).find((r) => r[2] === 'A mano')[8] === 14);
  });
  await chiudi();

  await t.test('una riga copiata a mano nel foglio diventa una spesa a sé', async () => {
    const copia = [...righe(foglio).find((r) => r[2] === 'A mano')];
    copia[2] = 'Copiata';
    foglio.fogli.Spese.righe.push(copia);
    await p.fill('#cerca', '');
    await p.click('#stato');
    await p.click('[data-spesa]:has-text("Copiata")');
    assert.equal(await p.inputValue('#des'), 'Copiata');
    assert.equal(new Set(righe(foglio).map((r) => r[0])).size, righe(foglio).length);
  });
  await chiudi();

  await t.test('lo stesso pagamento confermato da entrambi conta una volta sola', async () => {
    const b = await dispositivo(browser, url, foglio, foglio.chiavi[1]);
    foglio.rispondi(JSON.stringify({ chiave: foglio.chiavi[1], azione: 'pagamento', importo: '$ 4.80', negozio: 'Doppio', testo: 'Doppio | $4.80 con Visa' }));
    for (const x of [p, b.p]) {
      await x.click('[data-pagina="casa"]');
      await x.click('#stato');
      await x.waitForSelector('[data-conferma]');
    }
    const avvisoValuta = await p.textContent('.pay');
    rete.attiva = false;
    await p.click('[data-conferma]');
    await p.click('#scheda .pri');
    await b.p.click('[data-conferma]');
    await b.p.click('#scheda .pri');
    await quando(() => righe(foglio).some((r) => r[2] === 'Doppio'));
    rete.attiva = true;
    await p.click('#stato');
    await fermo(p);
    assert.equal(righe(foglio).filter((r) => r[2] === 'Doppio').length, 1);
    assert.match(avvisoValuta, /altra valuta/);
  });

  assert.deepEqual(errori, []);
});
