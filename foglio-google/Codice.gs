/**
 * Splitwiser: script del foglio Google condiviso.
 *
 * Riceve le spese e i pagamenti dai telefoni e li scrive nel foglio.
 * Le chiavi segrete NON sono in questo file: le crea il menu
 * "Splitwiser > Configura" e restano nelle proprietà dello script.
 *
 * Protocollo: POST con corpo JSON { chiave, azione, ... }
 *   azione "prova"        controlla che chiave e collegamento funzionino
 *   azione "pagamento"    { importo, negozio, carta?, data?, id?, origine?, testo? }
 *   azione "sincronizza"  { operazioni: [...], versione? }
 * Nel protocollo gli importi delle spese sono in centesimi interi.
 *
 * Divisione: la colonna "% <prima persona>" dice quanto spetta alla prima persona
 * (100 = solo lei, 0 = solo l'altra, 50 = a metà). Se è piena, le quote si
 * ricalcolano da lì; se è vuota, valgono le quote scritte nella riga.
 *
 * @OnlyCurrentDoc
 */

const FOGLI = {
  spese: 'Spese',
  pagamenti: 'Da confermare',
  categorie: 'Categorie',
  saldi: 'Saldi',
  impostazioni: 'Impostazioni',
};

const STATI = ['da confermare', 'confermato', 'scartato'];

const MACRO_ALTRO = 'Altro';

// Macrocategorie e categorie iniziali. Poi si modificano dall'app o nella scheda "Categorie".
const CATEGORIE_INIZIALI = {
  Casa: ['Affitto', 'Mutuo', 'Condominio', 'Bollette', 'Internet', 'Manutenzione ordinaria', 'Manutenzione straordinaria', 'Arredamento', 'Elettrodomestici', 'Pulizie', 'Tasse e assicurazione'],
  Alimentari: ['Supermercato', 'Mercato e negozi', 'Prodotti per la casa'],
  'Mangiare fuori': ['Ristorante', 'Bar e colazioni', 'Asporto e consegne'],
  Trasporti: ['Carburante', 'Mezzi pubblici', 'Parcheggi e pedaggi', 'Manutenzione auto', 'Bollo e assicurazione', 'Taxi e noleggi'],
  Salute: ['Farmacia', 'Visite ed esami', 'Dentista', 'Sport e palestra'],
  Persona: ['Abbigliamento', 'Parrucchiere ed estetista', 'Igiene e cosmetici'],
  Figli: ['Scuola e asilo', 'Baby-sitter', 'Vestiti', 'Attività e sport', 'Giochi'],
  Animali: ['Cibo e accessori', 'Veterinario'],
  Svago: ['Cinema e spettacoli', 'Abbonamenti', 'Libri e giochi', 'Hobby'],
  Viaggi: ['Voli e treni', 'Alloggio', 'Attività in viaggio'],
  Regali: ['Regali', 'Donazioni'],
  Altro: ['Banca e commissioni', 'Imprevisti', 'Varie'],
};

// Posizione delle colonne (da 0).
const S = {
  id: 0, data: 1, descrizione: 2, macro: 3, categoria: 4, importo: 5, pagatoDa: 6,
  percento: 7, quota1: 8, quota2: 9, genere: 10, note: 11, modificato: 12, eliminato: 13,
};
const P = {
  id: 0, data: 1, negozio: 2, importo: 3, persona: 4, carta: 5,
  origine: 6, stato: 7, note: 8, testo: 9, ricevuto: 10,
};

// ---------------------------------------------------------------- Menu

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Splitwiser')
    .addItem('Configura', 'configura')
    .addItem('Mostra le chiavi', 'mostraChiavi')
    .addItem('Cambia una chiave', 'cambiaChiave')
    .addToUi();
}

function configura() {
  const ui = SpreadsheetApp.getUi();
  let persone = leggiPersone_();
  if (!persone) {
    const nome1 = chiediNome_(ui, 'Nome della prima persona (telefono Android)');
    if (!nome1) return;
    const nome2 = chiediNome_(ui, 'Nome della seconda persona (iPhone)');
    if (!nome2) return;
    if (nome1.toLowerCase() === nome2.toLowerCase()) {
      ui.alert('I due nomi devono essere diversi. Riprova con "Configura".');
      return;
    }
    persone = [
      { nome: nome1, chiave: nuovaChiave_() },
      { nome: nome2, chiave: nuovaChiave_() },
    ];
    salvaPersone_(persone);
  }
  preparaFogli_(persone);
  ui.alert('Configurazione completata. Ora pubblica lo script come applicazione web.');
}

function chiediNome_(ui, domanda) {
  const risposta = ui.prompt(domanda, ui.ButtonSet.OK_CANCEL);
  if (risposta.getSelectedButton() !== ui.Button.OK) return '';
  return pulisci_(risposta.getResponseText(), 40);
}

function mostraChiavi() {
  const ui = SpreadsheetApp.getUi();
  const persone = leggiPersone_();
  if (!persone) {
    ui.alert('Prima scegli "Configura".');
    return;
  }
  ui.alert(
    'Chiavi segrete',
    persone.map((p) => p.nome + ':\n' + p.chiave).join('\n\n') +
      '\n\nTrattale come password: vanno inserite solo nel telefono della persona indicata.',
    ui.ButtonSet.OK
  );
}

function cambiaChiave() {
  const ui = SpreadsheetApp.getUi();
  const persone = leggiPersone_();
  if (!persone) {
    ui.alert('Prima scegli "Configura".');
    return;
  }
  const nome = chiediNome_(
    ui, 'Di chi vuoi cambiare la chiave? Scrivi ' + persone.map((p) => p.nome).join(' oppure ')
  );
  if (!nome) return;
  const persona = persone.find((p) => p.nome.toLowerCase() === nome.toLowerCase());
  if (!persona) {
    ui.alert('Nome non trovato: nessuna chiave è stata cambiata.');
    return;
  }
  persona.chiave = nuovaChiave_();
  salvaPersone_(persone);
  ui.alert('La vecchia chiave di ' + persona.nome + ' non funziona più.\n\nNuova chiave:\n' + persona.chiave);
}

// ---------------------------------------------------------------- Accesso dai telefoni

function doGet() {
  return ContentService.createTextOutput(
    leggiPersone_()
      ? 'Il collegamento funziona. Lo script delle spese è attivo.'
      : 'Lo script è pubblicato, ma manca la configurazione: nel foglio scegli "Splitwiser > Configura".'
  );
}

function doPost(e) {
  let esito;
  try {
    esito = gestisci_(JSON.parse(e.postData.contents));
  } catch (errore) {
    console.error(errore);
    esito = { ok: false, errore: errore.pubblico || 'Richiesta non riuscita.' };
  }
  return ContentService.createTextOutput(JSON.stringify(esito))
    .setMimeType(ContentService.MimeType.JSON);
}

function gestisci_(richiesta) {
  const persone = leggiPersone_();
  if (!persone) throw errore_('Manca la configurazione del foglio.');
  const chiave = richiesta && richiesta.chiave;
  const io = typeof chiave === 'string' ? persone.findIndex((p) => p.chiave === chiave.trim()) : -1;
  if (io < 0) throw errore_('Chiave non valida.');

  if (richiesta.azione === 'prova') return { ok: true, nome: persone[io].nome };

  const lucchetto = LockService.getScriptLock();
  lucchetto.waitLock(20000);
  try {
    if (richiesta.azione === 'pagamento') return registraPagamento_(richiesta, persone[io].nome);
    if (richiesta.azione === 'sincronizza') return sincronizza_(richiesta, persone, io);
    throw errore_('Azione sconosciuta.');
  } finally {
    SpreadsheetApp.flush();
    lucchetto.releaseLock();
  }
}

// ---------------------------------------------------------------- Pagamenti letti dai telefoni

function registraPagamento_(r, nome) {
  const tabella = leggiTabella_(FOGLI.pagamenti, P);
  const id = pulisci_(r.id, 80) || Utilities.getUuid();
  if (tabella.righe.some((riga) => riga[P.id] === id)) return { ok: true, id: id, giaPresente: true };

  const adesso = new Date();
  const centesimi = leggiImporto_(r.importo);
  const negozio = pulisci_(r.negozio, 200);
  const note = [];
  if (centesimi === null || centesimi === 0) note.push('Importo non letto: inserirlo a mano');
  const doppione = tabella.righe.some((riga) =>
    riga[P.persona] === nome &&
    riga[P.negozio] === negozio &&
    leggiImporto_(riga[P.importo]) === centesimi &&
    adesso - new Date(riga[P.ricevuto]) < 5 * 60 * 1000
  );
  if (doppione) note.push('Possibile doppione');

  const riga = [];
  riga[P.id] = id;
  riga[P.data] = leggiData_(r.data) || oggi_();
  riga[P.negozio] = negozio;
  riga[P.importo] = centesimi ? centesimi / 100 : '';
  riga[P.persona] = nome;
  riga[P.carta] = pulisci_(r.carta, 80);
  riga[P.origine] = pulisci_(r.origine, 40);
  riga[P.stato] = STATI[0];
  riga[P.note] = note.join('. ');
  riga[P.testo] = pulisci_(r.testo || r.importo, 500);
  riga[P.ricevuto] = adesso.toISOString();
  aggiungiRiga_(tabella, riga);
  return { ok: true, id: id };
}

// ---------------------------------------------------------------- Sincronizzazione

function sincronizza_(r, persone, io) {
  const spese = leggiTabella_(FOGLI.spese, S);
  const pagamenti = leggiTabella_(FOGLI.pagamenti, P);
  const rifiutate = [];

  (Array.isArray(r.operazioni) ? r.operazioni : []).forEach((op, indice) => {
    try {
      applica_(op || {}, spese, pagamenti, persone);
    } catch (errore) {
      if (!errore.pubblico) throw errore;
      rifiutate.push({ indice: indice, errore: errore.pubblico });
    }
  });

  const daCorreggere = [];
  const stato = {
    persone: persone.map((p) => p.nome),
    io: io,
    percentoPredefinito: leggiPredefinito_(),
    categorie: leggiCategorie_(),
    spese: elencoSpese_(spese, persone, daCorreggere),
    pagamenti: elencoPagamenti_(pagamenti),
    daCorreggere: daCorreggere,
  };
  const versione = Utilities.base64Encode(
    Utilities.computeDigest(
      Utilities.DigestAlgorithm.SHA_256, JSON.stringify(stato), Utilities.Charset.UTF_8
    )
  );
  if (r.versione === versione) return { ok: true, versione: versione, invariato: true, rifiutate: rifiutate };
  return Object.assign({ ok: true, versione: versione, rifiutate: rifiutate }, stato);
}

function applica_(op, spese, pagamenti, persone) {
  if (op.tipo === 'salva') return salvaSpesa_(op.spesa || {}, spese, persone);

  if (op.tipo === 'elimina') {
    const i = trova_(spese, S.id, op.id);
    if (i < 0) return;
    spese.righe[i][S.eliminato] = 'sì';
    spese.righe[i][S.modificato] = new Date().toISOString();
    scriviRiga_(spese, i);
    return;
  }

  if (op.tipo === 'pagamento') {
    if (STATI.indexOf(op.stato) < 0) throw errore_('Stato del pagamento non valido.');
    const i = trova_(pagamenti, P.id, op.id);
    if (i < 0) throw errore_('Pagamento non trovato.');
    pagamenti.righe[i][P.stato] = op.stato;
    scriviRiga_(pagamenti, i);
    return;
  }

  if (op.tipo === 'impostazioni') {
    if (!percentoValido_(op.percentoPredefinito)) throw errore_('Percentuale non valida.');
    trovaFoglio_(FOGLI.impostazioni).getRange(2, 2).setValues([[op.percentoPredefinito]]);
    return;
  }

  if (op.tipo === 'categorie') {
    scriviCategorie_(controllaCategorie_(op.categorie));
    return;
  }

  if (op.tipo === 'rinominaCategoria') {
    rinominaCategoria_(op.da || {}, op.a || {}, spese);
    return;
  }

  throw errore_('Operazione sconosciuta.');
}

function salvaSpesa_(spesa, tabella, persone) {
  const id = pulisci_(spesa.id, 80);
  const data = leggiData_(spesa.data);
  if (!id) throw errore_('Manca l\'identificativo della spesa.');
  if (!data) throw errore_('Data non valida.');
  if (!Number.isSafeInteger(spesa.importo) || spesa.importo <= 0) throw errore_('Importo non valido.');
  if (spesa.pagatoDa !== 0 && spesa.pagatoDa !== 1) throw errore_('Manca chi ha pagato.');
  const percento = spesa.percento === undefined ? null : spesa.percento;
  if (percento !== null && !percentoValido_(percento)) throw errore_('Percentuale non valida.');
  const quote = percento !== null ? dividi_(spesa.importo, percento) : spesa.quote;
  if (!Array.isArray(quote) || quote.length !== 2 || !quote.every((q) => Number.isSafeInteger(q) && q >= 0) ||
      quote[0] + quote[1] !== spesa.importo) {
    throw errore_('Le quote non corrispondono all\'importo.');
  }

  const i = trova_(tabella, S.id, id);
  if (i >= 0 && tabella.righe[i][S.eliminato] === 'sì') throw errore_('La spesa è stata eliminata.');

  const riga = [];
  riga[S.id] = id;
  riga[S.data] = data;
  riga[S.descrizione] = pulisci_(spesa.descrizione, 200);
  riga[S.macro] = pulisci_(spesa.macro, 60) || MACRO_ALTRO;
  riga[S.categoria] = pulisci_(spesa.categoria, 60);
  riga[S.importo] = spesa.importo / 100;
  riga[S.pagatoDa] = persone[spesa.pagatoDa].nome;
  riga[S.percento] = percento === null ? '' : percento;
  riga[S.quota1] = quote[0] / 100;
  riga[S.quota2] = quote[1] / 100;
  riga[S.genere] = spesa.genere === 'rimborso' ? 'rimborso' : 'spesa';
  riga[S.note] = pulisci_(spesa.note, 500);
  riga[S.modificato] = new Date().toISOString();
  riga[S.eliminato] = 'no';
  if (i >= 0) {
    tabella.righe[i] = riga;
    scriviRiga_(tabella, i);
  } else {
    aggiungiRiga_(tabella, riga);
  }
}

/** Converte le righe in spese e completa quelle scritte a mano nel foglio. */
function elencoSpese_(tabella, persone, daCorreggere) {
  const elenco = [];
  const categorie = leggiCategorie_();
  const visti = new Set();
  tabella.righe.forEach((riga, i) => {
    if (riga.every((cella) => cella === '')) return;
    if (riga[S.eliminato] === 'sì') return;

    const data = leggiData_(riga[S.data]);
    const importo = leggiImporto_(riga[S.importo]);
    const pagatoDa = persone.findIndex(
      (p) => p.nome.toLowerCase() === String(riga[S.pagatoDa]).trim().toLowerCase()
    );
    let quote = [leggiImporto_(riga[S.quota1]), leggiImporto_(riga[S.quota2])];
    let percento = leggiPercento_(riga[S.percento]);
    if (percento === null && quote[0] === null && quote[1] === null) percento = leggiPredefinito_();
    if (importo && percento !== null) {
      quote = dividi_(importo, percento);
    } else if (importo && quote[0] === null) {
      quote[0] = importo - quote[1];
    } else if (importo && quote[1] === null) {
      quote[1] = importo - quote[0];
    }
    if (!data || !importo || importo < 0 || pagatoDa < 0 || quote[0] < 0 || quote[1] < 0 ||
        quote[0] + quote[1] !== importo) {
      daCorreggere.push({ riga: i + 2, descrizione: String(riga[S.descrizione]) });
      return;
    }

    const completa = riga.slice();
    // Una riga copiata a mano porta con sé l'ID dell'originale: ne serve uno nuovo.
    completa[S.id] = String(riga[S.id]);
    if (!completa[S.id] || visti.has(completa[S.id])) completa[S.id] = Utilities.getUuid();
    visti.add(completa[S.id]);
    completa[S.data] = data;
    completa[S.macro] = String(riga[S.macro]).trim() || macroDi_(riga[S.categoria], categorie);
    completa[S.importo] = importo / 100;
    completa[S.pagatoDa] = persone[pagatoDa].nome;
    completa[S.percento] = percento === null ? '' : percento;
    completa[S.quota1] = quote[0] / 100;
    completa[S.quota2] = quote[1] / 100;
    completa[S.genere] = riga[S.genere] === 'rimborso' ? 'rimborso' : 'spesa';
    completa[S.eliminato] = 'no';
    if (completa.some((cella, c) => cella !== riga[c])) {
      tabella.righe[i] = completa;
      scriviRiga_(tabella, i);
    }

    elenco.push({
      id: completa[S.id],
      data: data,
      descrizione: String(completa[S.descrizione]),
      macro: completa[S.macro],
      categoria: String(completa[S.categoria]),
      importo: importo,
      pagatoDa: pagatoDa,
      percento: percento,
      quote: quote,
      genere: completa[S.genere],
      note: String(completa[S.note]),
    });
  });
  return elenco;
}

function elencoPagamenti_(tabella) {
  return tabella.righe
    .filter((riga) => riga[P.id] !== '' && riga[P.stato] === STATI[0])
    .map((riga) => ({
      id: String(riga[P.id]),
      data: leggiData_(riga[P.data]),
      negozio: String(riga[P.negozio]),
      importo: leggiImporto_(riga[P.importo]),
      persona: String(riga[P.persona]),
      carta: String(riga[P.carta]),
      note: String(riga[P.note]),
      testo: String(riga[P.testo]),
    }));
}

function leggiPredefinito_() {
  const percento = leggiPercento_(trovaFoglio_(FOGLI.impostazioni).getRange(2, 2).getValues()[0][0]);
  return percento === null ? 50 : percento;
}

/** Restituisce [{ macro, categoria }] nell'ordine del foglio. */
function leggiCategorie_() {
  const foglio = trovaFoglio_(FOGLI.categorie);
  const righe = foglio.getLastRow() - 1;
  if (righe < 1) return [];
  return foglio.getRange(2, 1, righe, 2).getValues()
    .map((riga) => ({ macro: String(riga[0]).trim(), categoria: String(riga[1]).trim() }))
    .filter((voce) => voce.macro && voce.categoria);
}

function scriviCategorie_(categorie) {
  const foglio = trovaFoglio_(FOGLI.categorie);
  const righe = Math.max(foglio.getLastRow() - 1, categorie.length);
  if (righe + 1 > foglio.getMaxRows()) foglio.insertRowsAfter(foglio.getMaxRows(), righe);
  const valori = [];
  for (let i = 0; i < righe; i++) {
    valori.push(categorie[i] ? [categorie[i].macro, categorie[i].categoria] : ['', '']);
  }
  foglio.getRange(2, 1, righe, 2).setValues(valori);
}

function controllaCategorie_(elenco) {
  if (!Array.isArray(elenco) || !elenco.length || elenco.length > 500) {
    throw errore_('Elenco delle categorie non valido.');
  }
  const viste = {};
  return elenco.map((voce) => {
    const pulita = { macro: pulisci_(voce && voce.macro, 60), categoria: pulisci_(voce && voce.categoria, 60) };
    const chiave = JSON.stringify([pulita.macro.toLowerCase(), pulita.categoria.toLowerCase()]);
    if (!pulita.macro || !pulita.categoria) throw errore_('Una categoria è senza nome.');
    if (viste[chiave]) throw errore_('La categoria "' + pulita.categoria + '" è ripetuta.');
    viste[chiave] = true;
    return pulita;
  });
}

/** Rinomina una categoria, o una macrocategoria se "categoria" manca, anche nelle spese già scritte. */
function rinominaCategoria_(da, a, spese) {
  const intera = !da.categoria;
  const nuova = { macro: pulisci_(a.macro, 60), categoria: pulisci_(a.categoria, 60) };
  if (!da.macro || !nuova.macro || (!intera && !nuova.categoria)) throw errore_('Manca il nome della categoria.');
  const riguarda = (macro, categoria) => macro === da.macro && (intera || categoria === da.categoria);

  const categorie = leggiCategorie_();
  if (!categorie.some((v) => riguarda(v.macro, v.categoria))) throw errore_('Categoria non trovata.');
  scriviCategorie_(controllaCategorie_(categorie.map((v) =>
    riguarda(v.macro, v.categoria)
      ? { macro: nuova.macro, categoria: intera ? v.categoria : nuova.categoria }
      : v
  )));
  spese.righe.forEach((riga, i) => {
    if (!riguarda(riga[S.macro], riga[S.categoria])) return;
    riga[S.macro] = nuova.macro;
    if (!intera) riga[S.categoria] = nuova.categoria;
    scriviRiga_(spese, i);
  });
}

/** Trova la macrocategoria di una categoria scritta a mano nel foglio. */
function macroDi_(categoria, categorie) {
  const nome = String(categoria).trim().toLowerCase();
  const voce = categorie.find((v) => v.categoria.toLowerCase() === nome);
  return voce ? voce.macro : MACRO_ALTRO;
}

// ---------------------------------------------------------------- Lettura di importi, date e testi

/** Restituisce i centesimi, oppure null. Accetta 12.5, "12,50 €", "€1.234,56", "1,234.56". */
function leggiImporto_(valore) {
  if (typeof valore === 'number') return isFinite(valore) ? Math.round(valore * 100) : null;
  const trovato = String(valore === undefined || valore === null ? '' : valore)
    .replace(/[\s\u00a0\u202f']/g, '')
    .match(/-?\d[\d.,]*/);
  if (!trovato) return null;
  let testo = trovato[0].replace(/[.,]+$/, '');
  const ultimo = Math.max(testo.lastIndexOf(','), testo.lastIndexOf('.'));
  if (ultimo >= 0) {
    // Una o due cifre dopo l'ultimo separatore sono decimali, tre sono migliaia.
    const decimali = testo.length - ultimo - 1;
    testo = decimali <= 2
      ? testo.slice(0, ultimo).replace(/[.,]/g, '') + '.' + testo.slice(ultimo + 1)
      : testo.replace(/[.,]/g, '');
  }
  const numero = Number(testo);
  return isFinite(numero) ? Math.round(numero * 100) : null;
}

/** Divide i centesimi: la prima quota si arrotonda, la seconda è il resto. */
function dividi_(centesimi, percento) {
  const prima = Math.round((centesimi * percento) / 100);
  return [prima, centesimi - prima];
}

/** L'1 è escluso perché il foglio salva come 1 anche un "100%" scritto a mano. */
function percentoValido_(percento) {
  return Number.isInteger(percento) && percento >= 0 && percento <= 100 && percento !== 1;
}

/** Restituisce un intero da 0 a 100, oppure null. "70%" scritto nel foglio vale 0,7. */
function leggiPercento_(valore) {
  const testo = String(valore).replace(/[%\s]/g, '').replace(',', '.');
  if (testo === '') return null;
  let numero = Number(testo);
  if (numero > 0 && numero <= 1) numero *= 100;
  numero = Math.round(numero);
  return percentoValido_(numero) ? numero : null;
}

/** Restituisce AAAA-MM-GG, oppure ''. Accetta anche GG/MM/AAAA e le date del foglio. */
function leggiData_(valore) {
  if (Object.prototype.toString.call(valore) === '[object Date]') {
    return Utilities.formatDate(valore, fuso_(), 'yyyy-MM-dd');
  }
  const testo = String(valore || '').trim();
  let a, m, g;
  let parti = testo.match(/^(\d{4})-(\d{2})-(\d{2})(?!\d)/);
  if (parti) {
    [a, m, g] = parti.slice(1).map(Number);
  } else {
    parti = testo.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})(?!\d)/);
    if (!parti) return '';
    [g, m, a] = parti.slice(1).map(Number);
  }
  const prova = new Date(Date.UTC(a, m - 1, g));
  if (prova.getUTCMonth() !== m - 1 || prova.getUTCDate() !== g) return '';
  return prova.toISOString().slice(0, 10);
}

function oggi_() {
  return Utilities.formatDate(new Date(), fuso_(), 'yyyy-MM-dd');
}

function fuso_() {
  return SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone();
}

/** Toglie anche "=" e "+" iniziali: il foglio li tratterebbe come formule. */
function pulisci_(valore, massimo) {
  return String(valore === undefined || valore === null ? '' : valore)
    .replace(/[\u0000-\u001f]+/g, ' ')
    .replace(/^[\s=+]+/, '')
    .trim()
    .slice(0, massimo);
}

function errore_(messaggio) {
  const errore = new Error(messaggio);
  errore.pubblico = messaggio;
  return errore;
}

// ---------------------------------------------------------------- Persone e chiavi

function leggiPersone_() {
  const testo = PropertiesService.getScriptProperties().getProperty('persone');
  return testo ? JSON.parse(testo) : null;
}

function salvaPersone_(persone) {
  PropertiesService.getScriptProperties().setProperty('persone', JSON.stringify(persone));
}

function nuovaChiave_() {
  return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
}

// ---------------------------------------------------------------- Fogli

function trovaFoglio_(nome) {
  const foglio = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(nome);
  if (!foglio) throw errore_('Manca il foglio "' + nome + '": scegli di nuovo "Configura".');
  return foglio;
}

function leggiTabella_(nome, colonne) {
  const foglio = trovaFoglio_(nome);
  const larghezza = Object.keys(colonne).length;
  if (nome === FOGLI.spese && foglio.getRange(1, S.macro + 1).getValues()[0][0] !== 'Macrocategoria') {
    throw errore_('Il foglio va aggiornato: scegli di nuovo "Configura".');
  }
  const righe = foglio.getLastRow() - 1;
  return {
    foglio: foglio,
    righe: righe > 0 ? foglio.getRange(2, 1, righe, larghezza).getValues() : [],
  };
}

function trova_(tabella, colonna, id) {
  return tabella.righe.findIndex((riga) => riga[colonna] !== '' && String(riga[colonna]) === String(id));
}

function scriviRiga_(tabella, i) {
  tabella.foglio.getRange(i + 2, 1, 1, tabella.righe[i].length).setValues([tabella.righe[i]]);
}

function aggiungiRiga_(tabella, riga) {
  const numero = tabella.righe.length + 2;
  if (numero > tabella.foglio.getMaxRows()) {
    tabella.foglio.insertRowsAfter(tabella.foglio.getMaxRows(), 200);
  }
  tabella.righe.push(riga);
  scriviRiga_(tabella, tabella.righe.length - 1);
}

function preparaFogli_(persone) {
  const nomi = persone.map((p) => p.nome);
  aggiornaCategorie_();
  creaTabella_(FOGLI.spese, [
    'ID', 'Data', 'Descrizione', 'Macrocategoria', 'Categoria', 'Importo', 'Pagato da',
    '% ' + nomi[0], 'Quota ' + nomi[0], 'Quota ' + nomi[1], 'Tipo', 'Note', 'Modificato il', 'Eliminato',
  ], [S.importo, S.quota1, S.quota2], [S.percento]);
  creaTabella_(FOGLI.pagamenti, [
    'ID', 'Data', 'Negozio', 'Importo', 'Persona', 'Carta',
    'Origine', 'Stato', 'Note', 'Testo originale', 'Ricevuto il',
  ], [P.importo]);

  creaTabella_(FOGLI.categorie, ['Macrocategoria', 'Categoria'], []);
  if (!leggiCategorie_().length) scriviCategorie_(categorieIniziali_());

  const impostazioni = creaTabella_(FOGLI.impostazioni, ['Impostazione', 'Valore'], [], [1]);
  impostazioni.getRange(2, 1).setValues([['Percentuale predefinita a carico di ' + nomi[0]]]);
  if (impostazioni.getRange(2, 2).getValues()[0][0] === '') {
    impostazioni.getRange(2, 2).setValues([[50]]);
  }

  const saldi = creaTabella_(FOGLI.saldi, ['Persona', 'Ha pagato', 'Sua quota', 'Saldo'], [1, 2, 3]);
  const formule = (riga, quota) => [
    '=SUMIFS(Spese!F:F;Spese!G:G;A' + riga + ';Spese!N:N;"no")',
    '=SUMIFS(Spese!' + quota + ':' + quota + ';Spese!N:N;"no")',
    '=B' + riga + '-C' + riga,
  ];
  saldi.getRange(2, 1, 2, 1).setValues([[nomi[0]], [nomi[1]]]);
  saldi.getRange(2, 2, 2, 3).setFormulas([formule(2, 'I'), formule(3, 'J')]);
  saldi.getRange(5, 1).setNumberFormat('General').setFormula(
    '=IF(ROUND(D2*100;0)=0;"Siete pari";IF(D2>0;A3&" deve a "&A2;A2&" deve a "&A3))'
  );
  saldi.getRange(5, 2).setFormula('=ABS(D2)');
}

function categorieIniziali_() {
  const elenco = [];
  Object.keys(CATEGORIE_INIZIALI).forEach((macro) => {
    CATEGORIE_INIZIALI[macro].forEach((categoria) => elenco.push({ macro: macro, categoria: categoria }));
  });
  return elenco;
}

/** Porta alla struttura a due livelli i fogli creati dalla prima versione dello script. */
function aggiornaCategorie_() {
  const documento = SpreadsheetApp.getActiveSpreadsheet();
  const spese = documento.getSheetByName(FOGLI.spese);
  if (spese && spese.getRange(1, S.macro + 1).getValues()[0][0] === 'Categoria') {
    spese.insertColumnBefore(S.macro + 1);
  }

  const foglio = documento.getSheetByName(FOGLI.categorie);
  if (!foglio || foglio.getRange(1, 1).getValues()[0][0] !== 'Categoria') return;
  const primaVersione = [
    'Spesa', 'Casa', 'Bollette', 'Ristoranti', 'Trasporti', 'Salute', 'Figli', 'Svago', 'Viaggi', 'Altro',
  ];
  const righe = foglio.getLastRow() - 1;
  const aggiunte = (righe > 0 ? foglio.getRange(2, 1, righe, 1).getValues() : [])
    .map((riga) => String(riga[0]).trim())
    .filter((nome, i, tutti) => nome && primaVersione.indexOf(nome) < 0 && tutti.indexOf(nome) === i);
  const iniziali = categorieIniziali_();
  scriviCategorie_(iniziali.concat(
    aggiunte
      .filter((nome) => !iniziali.some((v) => v.macro === MACRO_ALTRO && v.categoria === nome))
      .map((nome) => ({ macro: MACRO_ALTRO, categoria: nome }))
  ));
}

function creaTabella_(nome, intestazioni, colonneImporto, colonneIntere) {
  const documento = SpreadsheetApp.getActiveSpreadsheet();
  const foglio = documento.getSheetByName(nome) || documento.insertSheet(nome);
  foglio.getRange(1, 1, 1, intestazioni.length).setValues([intestazioni]).setFontWeight('bold');
  foglio.setFrozenRows(1);
  // Testo semplice ovunque, così il foglio non trasforma da solo negozi e date.
  foglio.getRange(2, 1, foglio.getMaxRows() - 1, intestazioni.length).setNumberFormat('@');
  colonneImporto.forEach((colonna) => {
    foglio.getRange(2, colonna + 1, foglio.getMaxRows() - 1, 1).setNumberFormat('#,##0.00');
  });
  (colonneIntere || []).forEach((colonna) => {
    foglio.getRange(2, colonna + 1, foglio.getMaxRows() - 1, 1).setNumberFormat('0');
  });
  return foglio;
}
