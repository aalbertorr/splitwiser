// Prova l'app in un browser vero contro lo script del foglio simulato.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { creaFoglio, serviApp } from './finto-foglio.mjs';

const EXEC = 'https://script.google.com/macros/s/prova/exec';

async function dispositivo(browser, url, foglio, chiave, opzioni = {}) {
  const contesto = opzioni.contesto || await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'it-IT', timezoneId: 'Europe/Rome', ...opzioni });
  const rete = { attiva: true, perdiRisposta: false, chiamate: 0 };
  await contesto.route('https://script.google.com/**', async (r) => {
    rete.chiamate++;
    if (!rete.attiva) return r.abort();
    const testo = foglio.rispondi(r.request().postData());
    if (rete.perdiRisposta) return r.abort();
    return r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: testo });
  });
  const p = await contesto.newPage();
  const errori = [];
  p.on('pageerror', (e) => errori.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/ERR_FAILED|Failed to load/.test(m.text())) errori.push(m.text()); });
  await p.goto(url);
  await p.fill('#ind', EXEC);
  await p.fill('#key', chiave);
  await p.click('#bc');
  await p.waitForSelector('#nav button');
  return { p, rete, errori, contesto };
}

const fermo = (p) => p.waitForFunction(() => /^Aggiornato/.test(document.querySelector('#stato').textContent), null, { timeout: 15000 });
async function aggiungi(p, importo, descrizione, altro = async () => {}) {
  await p.click('nav [data-nuova]');
  await p.fill('#imp', importo);
  await p.fill('#des', descrizione);
  await altro();
  await p.click('#scheda .pri');
  await p.waitForSelector('#scheda', { state: 'hidden' });
}
/** Aspetta che il foglio contenga quanto previsto: l'invio parte da solo, poco dopo la modifica. */
async function quando(condizione) {
  for (let i = 0; i < 200; i++) {
    if (condizione()) return;
    await new Promise((si) => setTimeout(si, 50));
  }
  assert.fail(`Mai vero: ${condizione}`);
}
const righe = (foglio) => foglio.fogli.Spese.righe.slice(1).filter((r) => r?.[0]);

test('app completa', async (t) => {
  const server = await serviApp();
  const url = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch();
  t.after(async () => { await browser.close(); server.close(); });
  const foglio = creaFoglio();
  const a = await dispositivo(browser, url, foglio, foglio.chiavi[0]);
  const b = await dispositivo(browser, url, foglio, foglio.chiavi[1]);

  await t.test('una spesa arriva al foglio e all\'altra persona, vista dal suo lato', async () => {
    await aggiungi(a.p, '10,01', 'Cena', async () => {
      await a.p.selectOption('#cat', JSON.stringify(['Mangiare fuori', 'Ristorante']));
      await a.p.click('[data-div="x"]');
    });
    await quando(() => righe(foglio).length === 1);
    const [r] = righe(foglio);
    assert.deepEqual([r[2], r[3], r[4], r[5], r[6], r[7], r[8], r[9]], ['Cena', 'Mangiare fuori', 'Ristorante', 10.01, 'Ada', 70, 7.01, 3]);
    await b.p.click('#stato');
    await b.p.waitForSelector('[data-spesa]');
    assert.match(await b.p.textContent('summary'), /Devi a Ada\s*3,00/);
    assert.match(await b.p.textContent('[data-spesa]'), /30% tu, 70% Ada/);
    await b.p.click('[data-spesa]');
    assert.match(await b.p.textContent('#pl'), /30%/);
    await b.p.click('#ann');
  });

  await t.test('una descrizione già usata propone categoria e divisione', async () => {
    await a.p.click('nav [data-nuova]');
    await a.p.selectOption('#cat', JSON.stringify(['Casa', 'Affitto']));
    await a.p.click('#ann');
    await a.p.click('nav [data-nuova]');
    await a.p.fill('#des', 'cena');
    assert.equal(await a.p.inputValue('#cat'), JSON.stringify(['Mangiare fuori', 'Ristorante']));
    assert.match(await a.p.textContent('#pl'), /70%/);
    await a.p.click('#ann');
  });

  await t.test('ci si può fermare alla macrocategoria, e arriva così a entrambi', async () => {
    await aggiungi(a.p, '20', '', async () => {
      await a.p.selectOption('#cat', JSON.stringify(['Casa', '']));
      await a.p.fill('#not', 'Copia chiavi');
    });
    await quando(() => righe(foglio).length === 2);
    assert.deepEqual([3, 4, 11].map((c) => righe(foglio)[1][c]), ['Casa', '', 'Copia chiavi']);
    await fermo(a.p);
    await b.p.click('#stato');
    await b.p.click('[data-spesa]:has-text("Casa")');
    assert.equal(await b.p.inputValue('#cat'), JSON.stringify(['Casa', '']));
    await b.p.click('#ann');
    await a.p.click('[data-spesa]:has-text("Casa")');
    await a.p.click('#del');
    await quando(() => righe(foglio)[1][13] === 'sì');
    foglio.fogli.Spese.righe.splice(2, 1);
    await fermo(a.p);
  });

  await t.test('il tasto Indietro del browser chiude la pagina della spesa e non l\'app', async () => {
    await a.p.click('[data-pagina="grafici"]');
    await a.p.click('nav [data-nuova]');
    assert.equal(await a.p.locator('nav').isVisible(), false);
    await a.p.goBack();
    assert.equal(await a.p.locator('#scheda').isVisible(), false);
    assert.equal(await a.p.getAttribute('[data-pagina="grafici"]', 'aria-current'), 'page');
    await a.p.click('[data-pagina="casa"]');
  });

  await t.test('la barra in basso resta uguale e centrata in ogni sezione', async () => {
    for (const [w, h] of [[320, 640], [360, 740], [390, 844], [1280, 800]]) {
      await a.p.setViewportSize({ width: w, height: h });
      const viste = [];
      for (const pagina of ['casa', 'spese', 'grafici', 'impostazioni']) {
        await a.p.click(`nav [data-pagina="${pagina}"]`);
        viste.push(await a.p.evaluate(() => {
          const r = document.querySelector('.piu').getBoundingClientRect();
          const largo = document.body.getBoundingClientRect().width;
          const strabordano = [...document.querySelectorAll('nav button')].some((b) => b.scrollWidth > b.clientWidth);
          return [r.left, Math.abs(r.left + r.width / 2 - largo / 2) < 1, strabordano, document.documentElement.scrollWidth > largo];
        }));
      }
      for (const v of viste) assert.deepEqual(v, [viste[0][0], true, false, false], `larghezza ${w}`);
    }
    await a.p.setViewportSize({ width: 390, height: 844 });
    await a.p.click('[data-pagina="casa"]');
  });

  await t.test('senza rete l\'app si apre e le modifiche partono dopo', async () => {
    await a.p.evaluate(() => navigator.serviceWorker.ready);
    a.rete.attiva = false;
    await aggiungi(a.p, '5', 'Offline');
    await a.contesto.setOffline(true);
    await a.p.reload();
    await a.p.waitForSelector('[data-spesa]');
    assert.match(await a.p.textContent('#main'), /Offline/);
    assert.match(await a.p.textContent('#stato'), /1 da inviare/);
    assert.equal(righe(foglio).length, 1);
    a.rete.attiva = true;
    await a.contesto.setOffline(false);
    await a.p.click('#stato');
    await fermo(a.p);
    await quando(() => righe(foglio).length === 2);
  });

  await t.test('una risposta persa non crea doppioni', async () => {
    a.rete.perdiRisposta = true;
    await aggiungi(a.p, '7', 'Persa');
    await a.p.waitForFunction(() => /non risponde/.test(document.querySelector('#stato').textContent));
    a.rete.perdiRisposta = false;
    await a.p.click('#stato');
    await fermo(a.p);
    assert.equal(righe(foglio).filter((r) => r[2] === 'Persa').length, 1);
  });

  await t.test('eliminare si può annullare, altrimenti arriva al foglio', async () => {
    const elimina = async () => {
      await a.p.click('[data-spesa]:has-text("Persa")');
      await a.p.click('#del');
    };
    await elimina();
    await a.p.click('#msg button');
    await a.p.waitForSelector('[data-spesa]:has-text("Persa")');
    await elimina();
    await a.p.waitForSelector('[data-spesa]:has-text("Persa")', { state: 'detached' });
    await quando(() => righe(foglio).find((r) => r[2] === 'Persa')[13] === 'sì');
  });

  await t.test('un pagamento letto dal telefono si conferma', async () => {
    foglio.rispondi(JSON.stringify({ chiave: foglio.chiavi[1], azione: 'pagamento', importo: '4,80 €', negozio: '<img src=x onerror=alert(1)>' }));
    await a.p.click('#stato');
    await a.p.click('[data-conferma]');
    await a.p.click('#scheda .pri');
    await a.p.waitForSelector('[data-conferma]', { state: 'detached' });
    await quando(() => foglio.fogli['Da confermare'].righe[1][7] === 'confermato');
    assert.equal(righe(foglio).at(-1)[6], 'Bea');
    assert.equal(await a.p.locator('main img').count(), 0);
  });

  await t.test('il rimborso azzera il saldo e non conta come spesa', async () => {
    const prima = await a.p.textContent('h1');
    await a.p.click('summary');
    await a.p.click('[data-rimborso]');
    await a.p.click('#scheda .pri');
    await a.p.waitForFunction(() => /Siete pari/.test(document.querySelector('summary').textContent));
    assert.equal(await a.p.textContent('h1'), prima);
    await quando(() => righe(foglio).some((r) => r[10] === 'rimborso'));
    await b.p.click('#stato');
    await b.p.waitForFunction(() => /Siete pari/.test(document.querySelector('summary').textContent));
  });

  await t.test('categorie, percentuale predefinita, filtri e grafici', async () => {
    await a.p.click('[data-pagina="impostazioni"]');
    await a.p.click('[data-cvoce=\'["Mangiare fuori","Ristorante"]\']');
    await a.p.fill('#cn', 'Trattoria "da Ugo"');
    await a.p.click('#fcat .pri');
    await a.p.click('[data-cmacro=""]');
    await a.p.fill('#cn', 'Barca');
    await a.p.click('#fcat .pri');
    await a.p.waitForSelector('[data-cmacro="Barca"]');
    await a.p.locator('#pre').fill('60');
    await a.p.locator('#pre').dispatchEvent('change');
    await quando(() => foglio.fogli.Impostazioni.righe[1][1] === 60);
    assert.equal(righe(foglio)[0][4], 'Trattoria "da Ugo"');
    await a.p.click('[data-pagina="spese"]');
    await a.p.selectOption('#filtro', JSON.stringify(['Mangiare fuori', 'Trattoria "da Ugo"']));
    assert.ok(await a.p.locator('#lista [data-spesa]').count() >= 1);
    await a.p.click('[data-pagina="grafici"]');
    await a.p.click('[data-apri="Mangiare fuori"]');
    assert.match(await a.p.textContent('.sub'), /Trattoria/);
  });

  await t.test('il collegamento copiato prepara un altro dispositivo; quello sbagliato non passa', async () => {
    const c = await browser.newContext();
    const p = await c.newPage();
    const codice = Buffer.from(JSON.stringify([EXEC, foglio.chiavi[0]])).toString('base64url');
    await p.goto(`${url}#collega=${codice}`);
    await p.waitForFunction(() => document.querySelector('#ind')?.value);
    assert.equal(await p.inputValue('#key'), foglio.chiavi[0]);
    assert.doesNotMatch(p.url(), /collega/);
    await p.fill('#ind', 'https://script.google.com.esempio.it/macros/s/x/exec');
    await p.click('#bc');
    assert.match(await p.textContent('#ec'), /deve iniziare/);
  });

  await t.test('dentro l\'app Android: collegamento condiviso, Google Pay facoltativo, tasto Indietro', async () => {
    const c = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'it-IT' });
    await c.addInitScript(() => {
      const t = { accesso: false, ricerca: false, errore: '', versione: '1.0', voci: [
        { quando: 0, titolo: '<b>Bar</b>', testo: '3,20 € con Visa', importo: '3,20 €', negozio: 'Bar', stato: 'inviato' }] };
      window.chiamate = [];
      window.SplitwiserAndroid = {
        pagamenti: () => JSON.stringify(t),
        collegamento: (...dati) => window.chiamate.push(dati),
        copia: (testo) => { window.copiato = testo; },
        apriAccesso: () => { t.accesso = true; },
        cerca: () => { t.ricerca = true; },
      };
    });
    const d = await dispositivo(browser, url, foglio, foglio.chiavi[0], { contesto: c });
    assert.deepEqual(await d.p.evaluate(() => window.chiamate.at(-1)), [EXEC, foglio.chiavi[0]]);
    await d.p.click('[data-pagina="impostazioni"]');
    await d.p.click('[data-telefono="apriAccesso"]');
    await d.p.click('#gpay summary');
    assert.match(await d.p.textContent('#gpay'), /<b>Bar<\/b>.*letto: 3,20 € da Bar/s);
    await d.p.click('[data-telefono="cerca"]');
    assert.match(await d.p.textContent('[data-telefono="cerca"]'), /Ricerca attiva/);
    await d.p.click('[data-copia]');
    assert.match(await d.p.evaluate(() => window.copiato), /^https:\/\/aalbertorr\.github\.io\/splitwiser\/#collega=/);
    await d.p.click('nav [data-nuova]');
    assert.equal(await d.p.evaluate(() => window.tornaIndietro()), true);
    assert.equal(await d.p.locator('#scheda').isVisible(), false);
    assert.equal(await d.p.evaluate(() => window.tornaIndietro()), true);
    assert.equal(await d.p.getAttribute('[data-pagina="casa"]', 'aria-current'), 'page');
    assert.equal(await d.p.evaluate(() => window.tornaIndietro()), false);
    assert.equal(await d.p.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length), 0);
    await d.p.click('[data-pagina="impostazioni"]');
    await d.p.click('[data-scollega]');
    await d.p.click('#fs .pri');
    await d.p.waitForSelector('#fcol');
    assert.deepEqual(await d.p.evaluate(() => window.chiamate.at(-1)), ['', '']);
    assert.deepEqual(d.errori, []);
  });

  assert.ok(await a.p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.body.scrollWidth <= document.body.clientWidth), 'la pagina straborda');
  assert.deepEqual([...a.errori, ...b.errori], []);
});
