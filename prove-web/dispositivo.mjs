// Passi comuni alle prove nel browser.
import assert from 'node:assert/strict';

export const EXEC = 'https://script.google.com/macros/s/prova/exec';

export async function dispositivo(browser, url, foglio, chiave, opzioni = {}) {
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

export const fermo = (p) => p.waitForFunction(() => /^Aggiornato/.test(document.querySelector('#stato').textContent), null, { timeout: 15000 });
export async function aggiungi(p, importo, descrizione, altro = async () => {}) {
  await p.click('nav [data-nuova]');
  await p.fill('#imp', importo);
  await p.fill('#des', descrizione);
  await altro();
  await p.click('#scheda .pri');
  await p.waitForSelector('#scheda', { state: 'hidden' });
}
/** Aspetta che il foglio contenga quanto previsto: l'invio parte da solo, poco dopo la modifica. */
export async function quando(condizione) {
  for (let i = 0; i < 200; i++) {
    if (condizione()) return;
    await new Promise((si) => setTimeout(si, 50));
  }
  assert.fail(`Mai vero: ${condizione}`);
}
export const righe = (foglio) => foglio.fogli.Spese.righe.slice(1).filter((r) => r?.[0]);
