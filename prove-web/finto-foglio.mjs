// Esegue il vero script del foglio con servizi Google simulati, dietro un piccolo server locale.
// Serve a provare l'app senza toccare il foglio di casa.
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { runInContext, createContext } from 'node:vm';

export function creaFoglio(nomi = ['Ada', 'Bea']) {
  const fogli = {};
  const proprieta = {};
  class Zona {
    constructor(f, r, c, h, w) { Object.assign(this, { f, r, c, h, w }); }
    getValues() {
      return Array.from({ length: this.h }, (_, i) =>
        Array.from({ length: this.w }, (_, j) => this.f.righe[this.r - 1 + i]?.[this.c - 1 + j] ?? ''));
    }
    setValues(valori) {
      valori.forEach((riga, i) => {
        const dove = (this.f.righe[this.r - 1 + i] ??= []);
        for (let j = 0; j < this.w; j++) dove[this.c - 1 + j] = riga[j];
      });
      return this;
    }
    setFormulas(v) { return this.setValues(v); }
    setFormula(v) { return this.setValues([[v]]); }
    setNumberFormat() { return this; }
    setFontWeight() { return this; }
  }
  class Foglio {
    righe = [];
    massimo = 1000;
    getRange(r, c, h = 1, w = 1) { return new Zona(this, r, c, h, w); }
    getLastRow() { return this.righe.findLastIndex((r) => r?.some((x) => x !== '' && x !== undefined)) + 1; }
    getMaxRows() { return this.massimo; }
    insertRowsAfter(_, n) { this.massimo += n; }
    insertColumnBefore(c) { this.righe.forEach((r) => r?.splice(c - 1, 0, '')); }
    setFrozenRows() {}
  }
  const documento = {
    getSheetByName: (n) => fogli[n] || null,
    insertSheet: (n) => (fogli[n] = new Foglio()),
    getSpreadsheetTimeZone: () => 'Europe/Rome',
  };
  const risposte = [...nomi];
  const ui = {
    ButtonSet: {}, Button: { OK: 1 }, alert() {},
    prompt: () => ({ getSelectedButton: () => 1, getResponseText: () => risposte.shift() }),
  };
  const contesto = createContext({
    console,
    SpreadsheetApp: { getUi: () => ui, getActiveSpreadsheet: () => documento, flush() {} },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: (k) => proprieta[k] ?? null, setProperty: (k, v) => { proprieta[k] = v; },
    }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: { MimeType: {}, createTextOutput: (testo) => ({ testo, setMimeType() { return this; } }) },
    Utilities: {
      getUuid: randomUUID, DigestAlgorithm: {}, Charset: {},
      formatDate: (d, fuso) => d.toLocaleDateString('sv-SE', { timeZone: fuso }),
      computeDigest: (_, testo) => createHash('sha256').update(testo).digest(),
      base64Encode: (b) => Buffer.from(b).toString('base64'),
    },
  });
  runInContext(readFileSync(new URL('../foglio-google/Codice.gs', import.meta.url), 'utf8'), contesto);
  contesto.configura();
  return {
    fogli,
    chiavi: JSON.parse(proprieta.persone).map((p) => p.chiave),
    rispondi: (corpo) => contesto.doPost({ postData: { contents: corpo } }).testo,
  };
}

const TIPI = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', woff2: 'font/woff2', webmanifest: 'application/manifest+json' };

/** Serve i file di web/. */
export function serviApp() {
  const radice = new URL('../web/', import.meta.url);
  const server = createServer((req, res) => {
    const nome = new URL(req.url, 'http://x').pathname.slice(1) || 'index.html';
    try {
      const dati = readFileSync(new URL(nome.replaceAll('..', ''), radice));
      res.writeHead(200, { 'Content-Type': TIPI[nome.split('.').pop()] || 'text/plain' }).end(dati);
    } catch {
      res.writeHead(404).end();
    }
  });
  return new Promise((si) => { server.listen(0, '127.0.0.1', () => si(server)); });
}
