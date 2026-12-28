// Copia locale dei dati e sincronizzazione con lo script del foglio Google.
// Ogni modifica entra prima in una coda sul dispositivo: l'app funziona anche senza rete.
import { STATO_VUOTO, applica } from './modello.js';

const INDIRIZZO = /^https:\/\/script\.google\.com\/[A-Za-z0-9_./-]+\/exec$/;
const ATTESA_MS = 45_000;
/** Le modifiche annullabili restano ferme per questo tempo prima di partire. */
export const TEMPO_ANNULLA_MS = 7_000;

export class ErroreFoglio extends Error {}

let db;
let base = STATO_VUOTO;
let coda = [];
let collegamento = null;
let versione = '';
let ultimaSync = 0;
let avvisa = () => {};
const avviso = { inCorso: false, errore: '', rifiutate: [] };
const canale = 'BroadcastChannel' in self ? new BroadcastChannel('splitwiser') : null;

// ---- IndexedDB

const promessa = (r) => new Promise((si, no) => {
  r.onsuccess = () => si(r.result);
  r.onerror = () => no(r.error);
});

async function transazione(modo, azione) {
  const t = db.transaction(['dati', 'coda'], modo);
  const fine = new Promise((si, no) => {
    t.oncomplete = si;
    t.onabort = t.onerror = () => no(t.error);
  });
  const esito = await azione(t.objectStore('dati'), t.objectStore('coda'));
  await fine;
  return esito;
}

async function rileggi() {
  await transazione('readonly', async (dati, codaDb) => {
    const [d, c, v] = await Promise.all([
      promessa(dati.get('principale')), promessa(codaDb.getAllKeys()), promessa(codaDb.getAll()),
    ]);
    base = d?.base || STATO_VUOTO;
    collegamento = d?.collegamento || null;
    versione = d?.versione || '';
    ultimaSync = d?.ultimaSync || 0;
    coda = v.map((voce, i) => ({ ...voce, n: c[i] }));
  });
}

const principale = () => ({ base, collegamento, versione, ultimaSync });

export async function apri(quandoCambia) {
  avvisa = quandoCambia;
  const r = indexedDB.open('splitwiser', 1);
  r.onupgradeneeded = () => {
    r.result.createObjectStore('dati');
    r.result.createObjectStore('coda', { autoIncrement: true });
  };
  db = await promessa(r);
  await rileggi();
  if (canale) canale.onmessage = () => rileggi().then(avvisa);
  navigator.storage?.persist?.();
}

function cambiato() {
  canale?.postMessage(1);
  avvisa();
}

// ---- Lettura

export const stato = () => coda.reduce((s, voce) => applica(s, voce.op), base);
/** Cambia solo quando cambia qualcosa da mostrare. */
export const firma = () => JSON.stringify([collegamento !== null, versione, coda.map((v) => v.n)]);
export const collegato = () => collegamento !== null;
export const datiCollegamento = () => collegamento;
export const sync = () => ({ ...avviso, inAttesa: coda.length, ultima: ultimaSync });
export const indirizzoValido = (testo) => INDIRIZZO.test(testo);

// ---- Modifiche

/** Mette in coda una o più operazioni e restituisce la funzione che le annulla, finché non sono partite. */
export async function modifica(operazioni, annullabile = false) {
  const dopo = annullabile ? Date.now() + TEMPO_ANNULLA_MS : 0;
  const chiavi = await transazione('readwrite', (_, codaDb) =>
    Promise.all(operazioni.map((op) => promessa(codaDb.add({ op, dopo })))));
  await rileggi();
  cambiato();
  if (annullabile) setTimeout(sincronizza, TEMPO_ANNULLA_MS + 50);
  else sincronizza();
  return async () => {
    await transazione('readwrite', (_, codaDb) => Promise.all(chiavi.map((n) => promessa(codaDb.delete(n)))));
    await rileggi();
    cambiato();
  };
}

// ---- Rete

async function chiedi({ indirizzo, chiave }, richiesta) {
  let testo;
  try {
    // text/plain evita la richiesta preliminare del browser, a cui Apps Script non risponde.
    const r = await fetch(indirizzo, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ ...richiesta, chiave }),
      signal: AbortSignal.timeout(ATTESA_MS),
      credentials: 'omit',
    });
    testo = await r.text();
  } catch {
    throw new Error(navigator.onLine ? 'Il foglio non risponde' : 'Senza connessione');
  }
  let risposta;
  try {
    risposta = JSON.parse(testo);
  } catch {
    throw new ErroreFoglio('Il foglio ha risposto in modo inatteso: controlla l\'indirizzo e che l\'accesso sia "Chiunque".');
  }
  if (!risposta.ok) throw new ErroreFoglio(risposta.errore || 'Richiesta non riuscita.');
  return risposta;
}

function estrai(r) {
  if (!Array.isArray(r.spese) || !Array.isArray(r.categorie) || typeof r.categorie[0] === 'string') {
    throw new ErroreFoglio('Lo script nel foglio è una versione precedente: va aggiornato prima di collegare l\'app.');
  }
  const { persone, io, percentoPredefinito, categorie, spese, pagamenti, daCorreggere } = r;
  return { persone, io, percentoPredefinito, categorie, spese, pagamenti, daCorreggere };
}

/** Prova il collegamento e, se funziona, scarica i dati e lo salva. */
export async function collega(indirizzo, chiave) {
  const nuovo = { indirizzo, chiave };
  const r = await chiedi(nuovo, { azione: 'sincronizza', operazioni: [] });
  base = estrai(r);
  collegamento = nuovo;
  versione = r.versione;
  ultimaSync = Date.now();
  avviso.errore = '';
  await transazione('readwrite', (dati) => promessa(dati.put(principale(), 'principale')));
  cambiato();
}

export async function scollega() {
  await transazione('readwrite', (dati, codaDb) => Promise.all([promessa(dati.clear()), promessa(codaDb.clear())]));
  await rileggi();
  Object.assign(avviso, { errore: '', rifiutate: [] });
  cambiato();
}

let giro = null;
let ancora = false;

export function sincronizza() {
  if (!collegamento) return Promise.resolve();
  if (giro) {
    ancora = true;
    return giro;
  }
  // Un solo invio alla volta, anche con più schede aperte.
  const esegui = () => (navigator.locks ? navigator.locks.request('splitwiser-sync', unGiro) : unGiro());
  giro = esegui().finally(() => {
    giro = null;
    if (ancora) {
      ancora = false;
      sincronizza();
    }
  });
  return giro;
}

async function unGiro() {
  avviso.inCorso = true;
  avvisa();
  try {
    await rileggi();
    if (!collegamento) return;
    // L'ordine conta: ci si ferma alla prima modifica che si può ancora annullare.
    const adesso = Date.now();
    const ferma = coda.findIndex((voce) => voce.dopo > adesso);
    const invio = ferma < 0 ? coda : coda.slice(0, ferma);
    const usato = collegamento;
    const r = await chiedi(usato, { azione: 'sincronizza', operazioni: invio.map((v) => v.op), versione });
    const nuova = r.invariato ? null : estrai(r);

    await rileggi();
    if (collegamento?.chiave !== usato.chiave || collegamento?.indirizzo !== usato.indirizzo) return;
    if (nuova) base = nuova;
    versione = r.versione;
    ultimaSync = Date.now();
    await transazione('readwrite', (dati, codaDb) => Promise.all([
      promessa(dati.put(principale(), 'principale')),
      ...invio.map((v) => promessa(codaDb.delete(v.n))),
    ]));
    await rileggi();
    avviso.errore = '';
    avviso.rifiutate = (r.rifiutate || [])
      .filter(({ indice }) => !giaFatta(invio[indice]?.op))
      .map(({ errore }) => errore);
    canale?.postMessage(1);
  } catch (e) {
    avviso.errore = e.message;
  } finally {
    avviso.inCorso = false;
    avvisa();
    avviso.rifiutate = [];
  }
}

/** Una rinomina rinviata dopo una risposta persa risulta rifiutata anche se era riuscita. */
function giaFatta(op) {
  return op?.tipo === 'rinominaCategoria' && base.categorie.some((c) =>
    c.macro === op.a.macro && (!op.a.categoria || c.categoria === op.a.categoria));
}
