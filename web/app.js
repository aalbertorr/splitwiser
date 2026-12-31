// Schermate. I testi che arrivano dal foglio passano sempre da esc().
import {
  andamento, categorieFrequenti, daIso, daMioPunto, dividi, gruppi, iso, leggiImporto, mediaMesi, perCampo,
  saldo, soloSpese, somma, spesaSimile,
} from './modello.js';
import * as archivio from './archivio.js';

// Presente solo dentro l'app Android: è android/.../Ponte.java.
const telefono = window.SplitwiserAndroid;
const PAGINA_PUBBLICA = 'https://aalbertorr.github.io/splitwiser/';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const eur = (c) => (c / 100).toLocaleString('it-IT', { style: 'currency', currency: 'EUR', useGrouping: 'always' });
const eurTondi = (c) => `${Math.round(c / 100).toLocaleString('it-IT', { useGrouping: 'always' })} €`;
const giorno = (data) => daIso(data).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' });
const nomeMese = (chiave, stile) => daIso(`${chiave}-15`).toLocaleDateString('it-IT', { month: stile });
const meseAnno = (chiave) => daIso(`${chiave}-15`).toLocaleDateString('it-IT', { month: 'long', year: 'numeric' });

const ICONE = {Casa:'M4 11l8-7 8 7v9H4zM10 20v-6h4v6',Alimentari:'M4 6h2l2 10h9l2-7H7M9 20h.01M16 20h.01','Mangiare fuori':'M7 3v18M4 3v5a3 3 0 006 0V3M17 21V3c-3 2-3 8 0 10',Trasporti:'M5 16V9l2-4h10l2 4v7zM5 10h14M8 19v-3M16 19v-3',Salute:'M12 5v14M5 12h14',Persona:'M8 4l-5 4 2 3 2-1v10h10V10l2 1 2-3-5-4c-1 3-7 3-8 0z',Figli:'M12 4a4 4 0 110 8 4 4 0 010-8M5 20c1-8 13-8 14 0',Animali:'M7 9h.01M12 6h.01M17 9h.01M12 12c-3 0-6 7-2 7h4c4 0 1-7-2-7z',Svago:'M4 7h16v4a2 2 0 000 3v4H4v-4a2 2 0 000-3zM14 7v11',Viaggi:'M4 8h16v12H4zM9 8V4h6v4M9 8v12M15 8v12',Regali:'M4 10h16v10H4zM12 10v10M3 7h18v3H3zM12 7c-6 0-4-5 0 0 4-5 6 0 0 0',Altro:'M6 12h.01M12 12h.01M18 12h.01'};
const icona = (macro) => `<span class="ic">${Object.hasOwn(ICONE, macro)
  ? `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONE[macro]}"/></svg>`
  : `<span class="let" aria-hidden="true">${esc([...macro][0] || '·').toUpperCase()}</span>`}</span>`;
const opzioni = (elenco, scelta) => elenco
  .map((v) => `<option${v === scelta ? ' selected' : ''}>${esc(v)}</option>`).join('');

// Stato della sola schermata: le spese stanno in archivio.js.
const vista = {
  pagina: 'casa', mese: iso(new Date()).slice(0, 7), indietro: 0, aperta: '',
  cerca: '', filtro: '', quante: 100, saldoAperto: false,
};
let D = archivio.stato();
const altro = () => D.persone[1 - D.io];
const chi = (persona) => (persona === D.io ? 'Tu' : D.persone[persona]);
const mioPercento = (e) => (e.percento === null ? null : daMioPunto(e.percento, D.io));

function divisione(e) {
  const p = mioPercento(e);
  if (p === null) return `${eur(e.quote[D.io])} a tuo carico`;
  if (p === 50) return 'a metà';
  if (p === 100) return 'tutta tua';
  if (p === 0) return `tutta di ${altro()}`;
  return `${p}% tu, ${100 - p}% ${altro()}`;
}

const ALTRA_VALUTA = /[$£]|\b(USD|GBP|CHF)\b/i;
const haPagato = (persona) => (persona === D.io ? 'hai pagato tu' : `ha pagato ${D.persone[persona]}`);

function rigaSpesa(e) {
  const rimborso = e.genere === 'rimborso';
  const titolo = e.descrizione || e.categoria || e.macro;
  const dettaglio = rimborso ? 'Rimborso' : [e.macro, e.categoria].filter((v) => v && v !== titolo).join(', ');
  return `<button class="row" data-spesa="${esc(e.id)}">${icona(rimborso ? '↔' : e.macro)}
    <span class="t"><b>${esc(titolo)}</b><span class="mut">${dettaglio ? `${esc(dettaglio)}<br>` : ''}
    ${giorno(e.data)} · ${esc(haPagato(e.pagatoDa))}${rimborso ? '' : `, ${esc(divisione(e))}`}</span></span>
    <span class="n">${eur(e.importo)}</span></button>`;
}

const ordinate = () => [...D.spese].sort((a, b) => b.data.localeCompare(a.data));

// ---- Pagine

const differenza = (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${eur(Math.abs(v))}`;

function testaCasa() {
  const a = andamento(D.spese, new Date());
  const s = saldo(D);
  const pagato = [0, 1].map((p) => somma(D.spese.filter((e) => e.pagatoDa === p)));
  const mio = pagato[D.io];
  const suo = pagato[1 - D.io];
  const voci = [['Hai pagato', mio], ['La tua parte', mio - s], [`Ha pagato ${altro()}`, suo], [`Parte di ${altro()}`, suo + s]];
  return `<div class="hero"><div><h1 class="n">${eur(a.totale)}</h1>
    <p>Spesi nell'ultimo mese, dal ${giorno(a.dal)} a oggi.</p>
    <button class="pri" data-nuova>Aggiungi spesa</button></div>
    <div class="edge"><div class="rec">
      <div class="tot"><span>Rispetto al mese prima</span><span class="n">${differenza(a.totale - a.prima)}</span></div>
      ${a.variazioni.slice(0, 3).map(([m, v]) =>
        `<button data-macro="${esc(m)}"><span>${esc(m)}</span><span class="n">${differenza(v)}</span></button>`).join('')}
      <details id="saldo"${vista.saldoAperto ? ' open' : ''}><summary><span>${
        s ? esc(s > 0 ? `${altro()} ti deve` : `Devi a ${altro()}`) : 'Siete pari'}</span><span class="n">${s ? eur(Math.abs(s)) : ''}</span></summary>
        ${voci.map(([t, v]) => `<div><span>${esc(t)}</span><span class="n">${eur(v)}</span></div>`).join('')}
        ${s ? '<button class="pri" data-rimborso>Registra un rimborso</button>' : ''}</details>
    </div></div></div>`;
}

function paginaCasa() {
  if (!D.spese.length && !D.pagamenti.length) {
    return `<section><h2>Ancora nessuna spesa</h2><p class="mut">Tocca «Aggiungi spesa» per scrivere la prima.</p></section>`;
  }
  const pagamenti = D.pagamenti.map((p) => {
    const persona = D.persone.indexOf(p.persona);
    return `<div class="pay">${icona('Altro')}<div class="t"><b>${esc(p.negozio || 'Negozio non letto')}</b>
      <div class="mut">${p.data ? giorno(p.data) : ''} · ${esc(persona < 0 ? p.persona : haPagato(persona))}${p.note ? `<br>${esc(p.note)}` : ''}${
        ALTRA_VALUTA.test(p.testo) ? '<br>In un\'altra valuta: scrivi tu l\'importo in euro' : ''}</div></div>
      <span class="n">${p.importo ? eur(p.importo) : 'Importo?'}</span>
      <button class="pri" data-conferma="${esc(p.id)}">Dividi</button><button data-scarta="${esc(p.id)}">Scarta</button></div>`;
  }).join('');

  return `${pagamenti ? `<section><h2 class="head">Pagamenti da confermare</h2>${pagamenti}</section>` : ''}
    <section><div class="head"><h2>Ultime spese</h2><button data-pagina="spese">Vedi tutte</button></div>
      ${ordinate().slice(0, 6).map(rigaSpesa).join('')}</section>`;
}

function paginaSpese() {
  const errori = D.daCorreggere.length
    ? `<div class="avv">Nel foglio ${D.daCorreggere.length === 1 ? 'c\'è una riga che non si riesce' : 'ci sono righe che non si riescono'} a leggere: ${
      D.daCorreggere.map((r) => `riga ${Number(r.riga)}${r.descrizione ? ` (${esc(r.descrizione)})` : ''}`).join(', ')}. Controlla data, importo e chi ha pagato.</div>`
    : '';
  // Anche le categorie eliminate, finché qualche spesa le usa ancora.
  const voci = new Map(gruppi(D.categorie).map(([m, cc]) => [m, new Set(cc)]));
  for (const { macro, categoria } of soloSpese(D.spese)) {
    if (!voci.has(macro)) voci.set(macro, new Set());
    if (categoria) voci.get(macro).add(categoria);
  }
  // Una categoria può sparire mentre è scelta, per esempio se l'altra persona la rinomina.
  if (vista.filtro) {
    const [m, c] = JSON.parse(vista.filtro);
    if (!voci.has(m) || (c && !voci.get(m).has(c))) vista.filtro = '';
  }
  const voce = (valore, testo) => `<option value="${esc(valore)}"${valore === vista.filtro ? ' selected' : ''}>${esc(testo)}</option>`;
  return `${errori}<h2 class="head">Tutte le spese</h2><div class="filt">
    <input id="cerca" type="search" placeholder="Cerca" aria-label="Cerca una spesa" value="${esc(vista.cerca)}">
    <select id="filtro" aria-label="Categoria"><option value="">Tutte</option>${[...voci].map(([m, cc]) =>
      `<optgroup label="${esc(m)}">${voce(JSON.stringify([m]), `Tutto ${m}`)}${
        [...cc].map((c) => voce(JSON.stringify([m, c]), c)).join('')}</optgroup>`).join('')}</select></div><div id="lista"></div>`;
}

function disegnaLista() {
  if (!$('lista')) return;
  const [macro, categoria] = vista.filtro ? JSON.parse(vista.filtro) : [];
  const testo = vista.cerca.trim().toLowerCase();
  const trovate = ordinate().filter((e) =>
    (!macro || (e.genere !== 'rimborso' && e.macro === macro && (!categoria || e.categoria === categoria))) &&
    `${e.descrizione} ${e.macro} ${e.categoria} ${e.note}`.toLowerCase().includes(testo));
  let mese = '';
  const righe = trovate.slice(0, vista.quante).map((e) => {
    const suo = e.data.slice(0, 7);
    if (suo === mese) return rigaSpesa(e);
    mese = suo;
    const totale = somma(soloSpese(trovate).filter((x) => x.data.startsWith(suo)));
    return `<div class="mes"><span>${meseAnno(suo)}</span><span class="n">${eur(totale)}</span></div>${rigaSpesa(e)}`;
  });
  $('lista').innerHTML = (righe.join('') || '<p class="mut" style="padding:20px 0">Nessuna spesa trovata.</p>') +
    (trovate.length > vista.quante ? '<p style="padding-top:16px"><button data-altre>Mostra altre</button></p>' : '');
}

function paginaGrafici() {
  const oggi = new Date();
  const mesi = [5, 4, 3, 2, 1, 0]
    .map((n) => iso(new Date(oggi.getFullYear(), oggi.getMonth() - n - vista.indietro * 6, 1)).slice(0, 7));
  if (!mesi.includes(vista.mese)) vista.mese = mesi[5];
  const spese = soloSpese(D.spese);
  const totali = mesi.map((m) => somma(spese.filter((e) => e.data.startsWith(m))));
  const massimo = Math.max(...totali, 1);
  const inCorso = iso(oggi).slice(0, 7);
  const media = mediaMesi(mesi, totali, inCorso);
  const qui = spese.filter((e) => e.data.startsWith(vista.mese));
  const totale = somma(qui);
  const mio = qui.reduce((t, e) => t + e.quote[D.io], 0);
  const macro = perCampo(qui, 'macro');
  const barre = macro.map(([m, v]) => {
    const aperta = m === vista.aperta;
    const sotto = aperta
      ? `<span class="sub" style="display:block">${perCampo(qui.filter((e) => e.macro === m), 'categoria')
        .map(([c, w]) => `<div><span>${esc(c || 'Senza dettaglio')}</span><span class="n">${eur(w)}</span></div>`).join('')}</span>` : '';
    return `<button class="hbt" data-apri="${esc(m)}" aria-expanded="${aperta}"><div><span>${esc(m)}</span><span class="n"><span class="mut">${Math.round((v / totale) * 100)}%</span> ${eur(v)}</span></div>
      <i style="width:${(v / macro[0][1]) * 100}%"></i>${sotto}</button>`;
  }).join('');
  return `<div class="figs"><section><h2>Quanto spendete ogni mese</h2>
    <p class="mut" style="margin-bottom:14px">${media === null ? '' : `La linea è la media dei mesi finiti: ${eurTondi(media)}. `}Tocca un mese per il dettaglio.</p>
    <div class="cols">${media === null ? '' : `<hr style="bottom:${(media / massimo) * 160}px">`}${mesi.map((m, i) => `<button data-mese="${m}" aria-pressed="${m === vista.mese}" aria-label="${meseAnno(m)}${m === inCorso ? ', non ancora finito' : ''}: ${eur(totali[i])}"${m === inCorso ? ' class="corso"' : ''}>
      <span class="n">${eurTondi(totali[i])}</span><i style="height:${(totali[i] / massimo) * 160}px"></i></button>`).join('')}</div>
    <div class="labs">${mesi.map((m) => `<span>${nomeMese(m, 'short')}${m === inCorso ? '<br>finora' : ''}</span>`).join('')}</div>
    <div class="riga2" style="margin-top:14px"><button data-indietro="1">Mesi prima</button>${
      vista.indietro ? '<button data-indietro="-1">Mesi dopo</button>' : ''}</div></section>
    <section><h2>Dove sono andati i soldi: ${meseAnno(vista.mese)}</h2>${qui.length
      ? `<p class="mut">Totale del mese. Tocca una voce per aprire le sue categorie</p><div class="big n">${eur(totale)}</div>${barre}
        <h3>A carico di chi</h3><div class="parti" aria-hidden="true"><i style="flex:${mio}"></i><i style="flex:${totale - mio}"></i></div>
        <div class="riga2 n"><span>Tu ${eur(mio)}</span><span>${esc(altro())} ${eur(totale - mio)}</span></div>`
      : '<p class="mut">Nessuna spesa in questo mese.</p>'}</section></div>`;
}

function paginaImpostazioni() {
  const mio = daMioPunto(D.percentoPredefinito, D.io);
  return `<section class="setup"><h2>Divisione predefinita</h2>
    <p class="mut" style="margin:6px 0 14px">Ogni nuova spesa parte così, su tutti i vostri dispositivi. Puoi sempre cambiarla sulla singola spesa.</p>
    <label>La tua parte: <span id="dv">${mio}%</span><input id="pre" type="range" min="0" max="100" step="5" value="${mio}"></label>
    <div class="split n"><span id="d1">Tu ${mio}%</span><span id="d2">${esc(altro())} ${100 - mio}%</span></div></section>
    <section><div class="head"><div><h2>Categorie</h2><p class="mut">Tocca un nome per cambiarlo o eliminarlo</p></div>
    <button data-cmacro="">Nuova macrocategoria</button></div>${gruppi(D.categorie).map(([m, cc]) => `<div class="mac"><div class="hd">${icona(m)}
      <button data-cmacro="${esc(m)}"><h3>${esc(m)}</h3></button></div><div class="chips">${cc.map((c) =>
        `<button data-cvoce="${esc(JSON.stringify([m, c]))}">${esc(c)}</button>`).join('')}
      <button class="add" data-cvoce="${esc(JSON.stringify([m, '']))}">Aggiungi categoria</button></div></div>`).join('')}</section>
    ${sezionePagamenti()}<section class="col"><h2>Questo dispositivo</h2><p>Collegato al foglio come <b>${esc(D.persone[D.io])}</b>.</p>
      <button data-copia>Copia il collegamento per un altro tuo dispositivo</button>
      <p class="mut">Contiene la tua chiave segreta: non mandarlo ad altri.</p>
      <button data-scollega>Scollega questo dispositivo</button></section>`;
}

function sezionePagamenti() {
  if (!telefono) return '';
  const { accesso, ricerca, errore, versione, voci } = JSON.parse(telefono.pagamenti());
  const quando = (ms) => new Date(ms).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  return `<section class="col" id="gpay"><h2>Pagamenti Google Pay</h2>
    ${accesso
      ? '<p>Lettura attiva: quando paghi, il pagamento arriva in Casa tra quelli da confermare.</p>'
      : `<p>Facoltativo: se dai l'accesso alle notifiche, i pagamenti fatti con il telefono arrivano da soli in Casa, da confermare. Vengono lette solo le notifiche di Google Wallet.</p>
        <button class="pri" data-telefono="apriAccesso">Attiva la lettura</button>
        <p class="mut">Se Android dice che l'impostazione è limitata: apri le informazioni dell'app, tocca i tre puntini in alto e scegli «Consenti impostazioni con limitazioni». Poi riprova.</p>
        <button data-telefono="apriInformazioni">Informazioni dell'app</button>`}
    ${errore ? `<p class="avv">Ultimo invio non riuscito: ${esc(errore)}</p>` : ''}
    ${accesso ? `<details><summary>Notifiche lette</summary>
      ${voci.map((v) => `<p style="margin-bottom:12px"><b>${esc(v.titolo)}</b><br>${esc(v.testo)}<br><span class="mut">${quando(v.quando)} · ${esc(v.stato)}${
        v.importo ? ` · letto: ${esc(v.importo)}${v.negozio ? ` da ${esc(v.negozio)}` : ''}` : ''}</span></p>`).join('') || '<p class="mut">Nessuna, finora.</p>'}
      <p class="mut">Un pagamento non compare? Avvia la ricerca e paga entro 10 minuti: qui vedrai anche le notifiche di altre app che contengono un importo. Restano sul telefono.</p>
      <button data-telefono="cerca"${ricerca ? ' disabled' : ''}>${ricerca ? 'Ricerca attiva' : 'Cerca in tutte le app'}</button></details>` : ''}
    <p class="mut">Versione ${esc(versione)}</p><button data-telefono="aggiorna">Scarica l'ultima versione</button></section>`;
}

/** Aggiorna la sezione quando si torna dalle impostazioni di Android. */
function ridisegnaPagamenti() {
  if (!$('gpay')) return;
  const aperto = $('gpay').querySelector('details')?.open;
  $('gpay').outerHTML = sezionePagamenti();
  if (aperto && $('gpay').querySelector('details')) $('gpay').querySelector('details').open = true;
}

const PAGINE = { casa: paginaCasa, spese: paginaSpese, grafici: paginaGrafici, impostazioni: paginaImpostazioni };
const BARRA = {
  casa: ['Casa', 'M4 11l8-7 8 7v9H4zM10 20v-6h4v6'],
  spese: ['Spese', 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6'],
  grafici: ['Grafici', 'M5 20v-7M12 20V5M19 20v-10'],
  impostazioni: ['Impostazioni', 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4'],
};

function disegna() {
  D = archivio.stato();
  $('nav').parentElement.hidden = !archivio.collegato();
  if (!archivio.collegato()) {
    $('hero').innerHTML = '<div style="height:16px"></div>';
    if (!$('fcol')) paginaCollega();
    return;
  }
  const attivo = document.activeElement?.closest('main') ? document.activeElement : null;
  const cursore = attivo?.id === 'cerca' ? attivo.selectionStart : null;
  $('hero').innerHTML = vista.pagina === 'casa' ? testaCasa() : '<div style="height:16px"></div>';
  $('main').innerHTML = PAGINE[vista.pagina]();
  $('nav').innerHTML = Object.keys(PAGINE).map((p) =>
    `${p === 'grafici' ? '<button class="piu" data-nuova aria-label="Nuova spesa">+</button>' : ''}<button data-pagina="${p}"${
      p === vista.pagina ? ' aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${BARRA[p][1]}"/></svg>${BARRA[p][0]}</button>`).join('');
  disegnaLista();
  if (attivo?.id && $(attivo.id)) {
    $(attivo.id).focus({ preventScroll: true });
    if (cursore !== null) $('cerca').setSelectionRange(cursore, cursore);
  }
}

function vai(pagina) {
  vista.pagina = pagina;
  disegna();
  scrollTo(0, 0);
}

function disegnaStato() {
  const s = archivio.sync();
  $('stato').hidden = !archivio.collegato();
  const attesa = s.inAttesa ? `${s.inAttesa} da inviare` : '';
  const ora = new Date(s.ultima).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
  $('stato').textContent = s.errore ? [s.errore, attesa].filter(Boolean).join(' · ')
    : attesa || (s.inCorso ? 'Aggiorno…' : `Aggiornato alle ${ora}`);
  if (s.rifiutate.length) messaggio(`Modifica non accettata dal foglio. ${s.rifiutate[0]}`);
}

// ---- Collegamento al foglio

const PREFISSO = '#collega=';
const scriviCodice = (c) => btoa(JSON.stringify([c.indirizzo, c.chiave])).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function leggiCodice(testo) {
  try {
    const [indirizzo, chiave] = JSON.parse(atob(testo.replace(/-/g, '+').replace(/_/g, '/')));
    return typeof indirizzo === 'string' && typeof chiave === 'string' ? { indirizzo, chiave } : null;
  } catch {
    return null;
  }
}
const codiceIn = (testo) => (testo.includes(PREFISSO) ? leggiCodice(testo.slice(testo.indexOf(PREFISSO) + PREFISSO.length).trim()) : null);

function paginaCollega(dati) {
  $('main').innerHTML = `<section class="setup"><h2 style="font-size:30px;margin-bottom:12px">Collega il vostro foglio</h2>
    <p style="margin-bottom:18px">Si fa una volta sola. Indirizzo e chiave restano su questo dispositivo.</p>
    <form id="fcol"><label>Indirizzo dello script, finisce con /exec<input id="ind" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(dati?.indirizzo || '')}"></label>
    <label>La tua chiave segreta<input id="key" type="password" autocomplete="off" value="${esc(dati?.chiave || '')}"></label>
    <p class="mut">La chiave è nel foglio, dal PC: menu Splitwiser, Mostra le chiavi. Usa quella con il tuo nome.</p>
    ${telefono ? '<p class="mut">Hai già collegato il PC? Da lì apri Impostazioni, «Copia il collegamento», e incollalo qui nel primo campo.</p>' : ''}
    <p id="ec" role="alert" hidden></p><button class="pri" id="bc">Collega</button></form></section>`;
  $('ind').oninput = () => {
    const codice = codiceIn($('ind').value);
    if (codice) {
      $('ind').value = codice.indirizzo;
      $('key').value = codice.chiave;
    }
  };
  $('fcol').onsubmit = async (e) => {
    e.preventDefault();
    const errore = (t) => {
      $('ec').textContent = t;
      $('ec').hidden = false;
    };
    const indirizzo = $('ind').value.trim();
    const chiave = $('key').value.trim();
    if (!archivio.indirizzoValido(indirizzo)) return errore('L\'indirizzo deve iniziare con https://script.google.com/ e finire con /exec.');
    if (!chiave) return errore('Manca la chiave segreta.');
    $('bc').disabled = true;
    $('bc').textContent = 'Provo il collegamento…';
    try {
      await archivio.collega(indirizzo, chiave);
      messaggio(`Collegato. Ciao ${archivio.stato().persone[archivio.stato().io]}!`);
    } catch (e2) {
      errore(e2.message);
      $('bc').disabled = false;
      $('bc').textContent = 'Collega';
    }
  };
}

// ---- Messaggi

let timer;
function messaggio(testo, annulla) {
  const [scritta, pulsante] = $('msg').children;
  scritta.textContent = testo;
  pulsante.hidden = !annulla;
  pulsante.onclick = async () => {
    $('msg').hidden = true;
    await annulla();
  };
  $('msg').hidden = false;
  clearTimeout(timer);
  // Sparisce prima che la modifica annullabile parta davvero.
  timer = setTimeout(() => { $('msg').hidden = true; }, archivio.TEMPO_ANNULLA_MS - 1000);
}

// ---- Scheda della spesa

let aperta = null; // { spesa, pagamento, rimborso }
let F = {};

function apriScheda({ spesa = null, pagamento = null, rimborso = false }) {
  aperta = { spesa, pagamento, rimborso: rimborso || spesa?.genere === 'rimborso' };
  const partenza = spesa || pagamento || {};
  const s = saldo(D);
  const pagatore = pagamento ? Math.max(0, D.persone.indexOf(pagamento.persona)) : D.io;
  const mio = spesa ? mioPercento(spesa) : daMioPunto(D.percentoPredefinito, D.io);
  F = { chi: spesa?.pagatoDa ?? pagatore, per: mio, altra: mio !== null && ![0, 50, 100].includes(mio), toccata: false };
  let importo = partenza.importo;
  if (rimborso) {
    importo = Math.abs(s);
    F.chi = s > 0 ? 1 - D.io : D.io;
  }

  $('dt').textContent = aperta.rimborso ? 'Rimborso' : spesa ? 'Modifica spesa' : pagamento ? 'Conferma pagamento' : 'Nuova spesa';
  $('imp').value = importo ? (importo / 100).toFixed(2).replace('.', ',') : '';
  $('des').value = spesa?.descrizione || pagamento?.negozio || '';
  $('not').value = spesa?.note || '';
  $('dat').value = partenza.data || iso(new Date());
  for (const id of ['ldes', 'lcat', 'fdiv', 'lnot']) $(id).hidden = aperta.rimborso;
  $('del').hidden = !spesa;
  $('err').hidden = true;
  $('gia').innerHTML = [...new Set(soloSpese(ordinate()).map((e) => e.descrizione).filter(Boolean))].slice(0, 200)
    .map((d) => `<option value="${esc(d)}">`).join('');

  const frequenti = categorieFrequenti(D, 6);
  const simile = pagamento && spesaSimile(D.spese, pagamento.negozio);
  const prima = D.categorie[0] || { macro: 'Altro', categoria: 'Varie' };
  const [macro, categoria] = spesa ? [spesa.macro, spesa.categoria]
    : simile ? [simile.macro, simile.categoria] : frequenti[0] || [prima.macro, prima.categoria];
  $('fre').innerHTML = frequenti.map((c) => `<button type="button" data-freq="${esc(JSON.stringify(c))}">${esc(c[1] || c[0])}</button>`).join('');
  $('ffre').hidden = aperta.rimborso || !frequenti.length;
  aperta.partenza = { macro, categoria, per: F.per, altra: F.altra };
  scegliCategoria(macro, categoria);
  disegnaScheda();
  apriPagina();
  // Aprendo una spesa già scritta la tastiera coprirebbe metà pagina senza motivo.
  if (!spesa && !(pagamento?.importo)) $('imp').focus();
  if (rimborso) $('imp').select();
}

function apriPagina() {
  if (!$('scheda').hidden) return;
  aperta.scorrimento = scrollY;
  $('scheda').hidden = false;
  document.body.classList.add('inscheda');
  $('msg').hidden = true;
  // Una voce nella cronologia, così il tasto Indietro del browser chiude la pagina e non l'app.
  history.pushState({ scheda: true }, '');
  scrollTo(0, 0);
}

function chiudiPagina() {
  if ($('scheda').hidden) return;
  $('scheda').hidden = true;
  document.body.classList.remove('inscheda');
  scrollTo(0, aperta.scorrimento);
  if (history.state?.scheda) history.back();
}

/** Una categoria eliminata resta selezionabile nella spesa che la usa. */
function scegliCategoria(macro, categoria) {
  const elenco = gruppi(D.categorie);
  let voci = elenco.find(([m]) => m === macro)?.[1];
  if (!voci) elenco.push([macro, voci = []]);
  if (categoria && !voci.includes(categoria)) voci.push(categoria);
  const scelta = JSON.stringify([macro, categoria]);
  const voce = (m, c, testo) => {
    const valore = JSON.stringify([m, c]);
    return `<option value="${esc(valore)}"${valore === scelta ? ' selected' : ''}>${esc(testo)}</option>`;
  };
  $('cat').innerHTML = elenco.map(([m, cc]) =>
    `<optgroup label="${esc(m)}">${voce(m, '', `${m}, in generale`)}${cc.map((c) => voce(m, c, c)).join('')}</optgroup>`).join('');
  segnaCategoria();
}

function segnaCategoria() {
  const [macro, categoria] = JSON.parse($('cat').value);
  $('tcat').textContent = categoria ? `Categoria, in ${macro}` : 'Categoria';
  for (const b of $('fre').children) b.setAttribute('aria-pressed', b.dataset.freq === $('cat').value);
}

function disegnaScheda() {
  $('chi').innerHTML = [D.io, 1 - D.io].map((p) =>
    `<button type="button" data-chi="${p}" aria-pressed="${F.chi === p}">${esc(chi(p))}</button>`).join('');
  const scelte = [['100', 'Solo tu'], ['0', `Solo ${altro()}`], ['50', '50/50'], ['x', 'Altro %']];
  if (aperta.spesa?.percento === null) scelte.push(['fisse', 'Quote del foglio']);
  const attiva = F.per === null ? 'fisse' : F.altra ? 'x' : String(F.per);
  $('div').innerHTML = scelte.map(([k, t]) =>
    `<button type="button" data-div="${k}" aria-pressed="${k === attiva}">${esc(t)}</button>`).join('');
  $('pl').hidden = !F.altra;
  $('per').value = F.per ?? 50;
  disegnaQuote();
}

/** Le quote scritte a mano nel foglio valgono solo per il loro importo: se cambia, si usa la divisione predefinita. */
const perScelto = (importo) => (F.per === null && importo !== aperta.spesa.importo
  ? daMioPunto(D.percentoPredefinito, D.io) : F.per);

function quoteScheda() {
  const importo = leggiImporto($('imp').value);
  const per = perScelto(importo);
  return per === null ? aperta.spesa.quote : dividi(importo, daMioPunto(per, D.io));
}

function disegnaQuote() {
  const quote = quoteScheda();
  $('pv').textContent = `${F.per}%`;
  $('q1').textContent = `Tu ${eur(quote[D.io])}`;
  $('q2').textContent = `${altro()} ${eur(quote[1 - D.io])}`;
}

async function salvaScheda(e) {
  e.preventDefault();
  const importo = leggiImporto($('imp').value);
  if (!importo) {
    $('err').textContent = 'Scrivi un importo, per esempio 12,50';
    $('err').hidden = false;
    $('imp').focus();
    return;
  }
  const { spesa, pagamento, rimborso } = aperta;
  const per = perScelto(importo);
  const percento = rimborso ? (F.chi === 0 ? 0 : 100) : per === null ? null : daMioPunto(per, D.io);
  const [macro, categoria] = JSON.parse($('cat').value);
  const nuova = {
    // Se entrambi confermano lo stesso pagamento, la spesa resta una sola.
    id: spesa?.id || pagamento?.id || crypto.randomUUID(),
    data: $('dat').value,
    descrizione: rimborso ? spesa?.descrizione || 'Rimborso' : $('des').value.trim(),
    macro: rimborso ? spesa?.macro || 'Altro' : macro,
    categoria: rimborso ? spesa?.categoria || 'Rimborso' : categoria,
    importo,
    pagatoDa: F.chi,
    percento,
    quote: percento === null ? spesa.quote : dividi(importo, percento),
    genere: rimborso ? 'rimborso' : 'spesa',
    note: $('not').value.trim(),
  };
  const operazioni = [{ tipo: 'salva', spesa: nuova }];
  if (pagamento) operazioni.push({ tipo: 'pagamento', id: pagamento.id, stato: 'confermato' });
  // La pagina si chiude solo quando la spesa è al sicuro sul dispositivo; un doppio tocco non la ripete.
  const pulsante = $('scheda').querySelector('.pri');
  pulsante.disabled = true;
  try {
    await archivio.modifica(operazioni);
  } catch {
    $('err').textContent = 'Non riesco a salvare su questo dispositivo. Controlla lo spazio libero e riprova.';
    $('err').hidden = false;
    return;
  } finally {
    pulsante.disabled = false;
  }
  chiudiPagina();
  messaggio(rimborso ? 'Rimborso salvato' : 'Spesa salvata');
}

// ---- Categorie

let C = null; // { macro, categoria }: vuoti se nuovi; categoria undefined per una macrocategoria

function apriCategoria(macro, categoria) {
  C = { macro, categoria };
  const voce = categoria !== undefined;
  const nome = voce ? categoria : macro;
  $('ct').textContent = `${nome ? 'Modifica' : 'Nuova'} ${voce ? `categoria in ${macro}` : 'macrocategoria'}`;
  $('cn').value = nome;
  $('cx').hidden = !nome;
  $('ce').hidden = true;
  $('dc').showModal();
}

function erroreCategoria(testo) {
  $('ce').textContent = testo;
  $('ce').hidden = false;
}

async function salvaCategoria(e) {
  e.preventDefault();
  const { macro, categoria } = C;
  const voce = categoria !== undefined;
  const nome = $('cn').value.trim();
  const mappa = new Map(gruppi(D.categorie));
  const esistenti = voce ? mappa.get(macro) || [] : [...mappa.keys()];
  const vecchio = voce ? categoria : macro;
  if (!nome) return erroreCategoria('Scrivi un nome.');
  if (esistenti.some((x) => x !== vecchio && x.toLowerCase() === nome.toLowerCase())) return erroreCategoria('Questo nome esiste già.');
  $('dc').close();
  if (nome === vecchio) return;
  let op;
  if (vecchio) {
    op = { tipo: 'rinominaCategoria', da: voce ? { macro, categoria } : { macro }, a: voce ? { macro, categoria: nome } : { macro: nome } };
  } else {
    const nuova = voce ? { macro, categoria: nome } : { macro: nome, categoria: 'Varie' };
    const posto = voce ? D.categorie.findLastIndex((c) => c.macro === macro) + 1 : D.categorie.length;
    op = { tipo: 'categorie', categorie: D.categorie.toSpliced(posto, 0, nuova) };
  }
  vista.filtro = '';
  await archivio.modifica([op]);
}

async function eliminaCategoria() {
  const { macro, categoria } = C;
  const resto = D.categorie.filter((c) => c.macro !== macro || (categoria !== undefined && c.categoria !== categoria));
  if (!resto.length || (categoria !== undefined && !resto.some((c) => c.macro === macro))) {
    return erroreCategoria('Deve restarne almeno una. Rinominala, oppure aggiungine prima un\'altra.');
  }
  $('dc').close();
  vista.filtro = '';
  const annulla = await archivio.modifica([{ tipo: 'categorie', categorie: resto }], true);
  messaggio('Eliminata. Le spese già inserite la conservano.', annulla);
}

// ---- Eventi

const AZIONI = {
  pagina: (v) => vai(v),
  nuova: () => apriScheda({}),
  rimborso: () => apriScheda({ rimborso: true }),
  spesa: (id) => apriScheda({ spesa: D.spese.find((e) => e.id === id) }),
  conferma: (id) => apriScheda({ pagamento: D.pagamenti.find((p) => p.id === id) }),
  scarta: async (id) => messaggio('Pagamento scartato', await archivio.modifica([{ tipo: 'pagamento', id, stato: 'scartato' }], true)),
  macro: (m) => {
    vista.cerca = '';
    vista.filtro = JSON.stringify([m]);
    vai('spese');
  },
  mese: (m) => { vista.mese = m; disegna(); },
  indietro: (n) => { vista.indietro += Number(n); disegna(); },
  apri: (m) => { vista.aperta = vista.aperta === m ? '' : m; disegna(); },
  altre: () => { vista.quante += 200; disegnaLista(); },
  cmacro: (m) => apriCategoria(m, undefined),
  cvoce: (v) => apriCategoria(...JSON.parse(v)),
  chi: (v) => { F.chi = Number(v); disegnaScheda(); },
  div: (v) => {
    F.toccata = true;
    if (v === 'x' && F.altra) return;
    F.altra = v === 'x';
    if (v === 'fisse') F.per = null;
    else if (v !== 'x') F.per = Number(v);
    else {
      const mio = daMioPunto(D.percentoPredefinito, D.io);
      F.per = [0, 50, 100].includes(mio) ? 70 : mio;
    }
    disegnaScheda();
  },
  freq: (v) => { F.toccata = true; scegliCategoria(...JSON.parse(v)); },
  copia: async () => {
    const link = (telefono ? PAGINA_PUBBLICA : location.href.split('#')[0]) + PREFISSO + scriviCodice(archivio.datiCollegamento());
    try {
      if (telefono) telefono.copia(link);
      else await navigator.clipboard.writeText(link);
      messaggio('Copiato. Aprilo o incollalo sull\'altro dispositivo.');
    } catch {
      messaggio('Il browser non permette di copiare.');
    }
  },
  telefono: (nome) => {
    telefono[nome]();
    ridisegnaPagamenti();
  },
  scollega: () => {
    const { inAttesa } = archivio.sync();
    $('sp').textContent = `Le spese restano nel foglio e potrai ricollegarti con indirizzo e chiave.${
      inAttesa ? ` Attenzione: ${inAttesa === 1 ? 'una modifica non ancora inviata andrà persa' : `${inAttesa} modifiche non ancora inviate andranno perse`}.` : ''}`;
    $('ds').showModal();
  },
};

document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  for (const [nome, valore] of Object.entries(b.dataset)) if (AZIONI[nome]) AZIONI[nome](valore);
});
document.addEventListener('input', ({ target }) => {
  if (target.id === 'cerca') { vista.cerca = target.value; disegnaLista(); }
  if (target.id === 'filtro') { vista.filtro = target.value; disegnaLista(); }
  if (target.id === 'pre') {
    $('dv').textContent = `${target.value}%`;
    $('d1').textContent = `Tu ${target.value}%`;
    $('d2').textContent = `${altro()} ${100 - target.value}%`;
  }
});
document.addEventListener('change', ({ target }) => {
  if (target.id === 'pre') {
    archivio.modifica([{ tipo: 'impostazioni', percentoPredefinito: daMioPunto(Number(target.value), D.io) }]);
  }
});
document.addEventListener('toggle', (e) => { if (e.target.id === 'saldo') vista.saldoAperto = e.target.open; }, true);

$('stato').onclick = () => archivio.sincronizza();
$('scheda').onsubmit = salvaScheda;
$('ann').onclick = chiudiPagina;
addEventListener('popstate', () => {
  if (!history.state?.scheda) {
    if (!location.hash) chiudiPagina();
  } else if ($('scheda').hidden) {
    // Il tasto Avanti riporta alla voce di una pagina già chiusa: da qui in poi non vale più.
    history.replaceState(null, '');
  }
});
$('del').onclick = async () => {
  const { id } = aperta.spesa;
  chiudiPagina();
  messaggio('Spesa eliminata', await archivio.modifica([{ tipo: 'elimina', id }], true));
};
$('imp').oninput = disegnaQuote;
$('per').oninput = () => { F.toccata = true; F.per = Number($('per').value); disegnaQuote(); };
$('cat').onchange = () => { F.toccata = true; segnaCategoria(); };
$('des').oninput = () => {
  // Una descrizione già usata propone la sua categoria e la sua divisione, se non sono già state scelte.
  if (aperta.spesa || F.toccata || aperta.rimborso) return;
  const simile = spesaSimile(D.spese, $('des').value);
  // Continuando a scrivere la descrizione può non essere più quella: "Bar", poi "Barbiere".
  const { macro, categoria, per, altra } = aperta.partenza;
  scegliCategoria(simile?.macro ?? macro, simile?.categoria ?? categoria);
  const mio = simile ? mioPercento(simile) : null;
  F.per = mio ?? per;
  F.altra = mio === null ? altra : ![0, 50, 100].includes(mio);
  disegnaScheda();
};
$('fcat').onsubmit = salvaCategoria;
$('ca').onclick = () => $('dc').close();
$('cx').onclick = eliminaCategoria;
$('sa').onclick = () => $('ds').close();
$('fs').onsubmit = (e) => {
  e.preventDefault();
  $('ds').close();
  vista.pagina = 'casa';
  archivio.scollega();
};

/** La chiama il tasto Indietro di Android; restituisce false se non c'è nulla da chiudere. */
window.tornaIndietro = () => {
  const scheda = document.querySelector('dialog[open]');
  if (scheda) scheda.close();
  else if (!$('scheda').hidden) chiudiPagina();
  else if (archivio.collegato() && vista.pagina !== 'casa') vai('casa');
  else return false;
  return true;
};

// ---- Avvio

let disegnato = '';
function aggiorna() {
  disegnaStato();
  // Si ridisegna solo se i dati sono cambiati, per non disturbare chi sta usando la pagina.
  const firma = archivio.firma();
  if (firma === disegnato) return;
  disegnato = firma;
  const dati = archivio.datiCollegamento();
  telefono?.collegamento(dati?.indirizzo || '', dati?.chiave || '');
  disegna();
}

function leggiHash() {
  const codice = codiceIn(location.hash);
  const nuova = location.hash === '#nuova';
  if (location.hash || history.state?.scheda && $('scheda').hidden) history.replaceState($('scheda').hidden ? null : { scheda: true }, '', location.pathname + location.search);
  if (codice && !archivio.collegato()) paginaCollega(codice);
  else if (codice) messaggio('Questo dispositivo è già collegato. Per cambiarlo, prima scollegalo da Impostazioni.');
  if (nuova && archivio.collegato() && $('scheda').hidden) apriScheda({});
}

await archivio.apri(aggiorna);
aggiorna();
leggiHash();
archivio.sincronizza();
addEventListener('hashchange', leggiHash);
addEventListener('online', () => archivio.sincronizza());
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  ridisegnaPagamenti();
  if (!document.activeElement?.closest('main')) disegna();
  archivio.sincronizza();
});
setInterval(() => { if (!document.hidden) archivio.sincronizza(); }, 60_000);
// Nell'app Android i file sono già sul telefono.
if ('serviceWorker' in navigator && !telefono) navigator.serviceWorker.register('sw.js');
