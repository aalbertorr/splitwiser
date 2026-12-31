// Calcoli e regole, senza schermo né rete. Gli importi sono in centesimi interi.
// Lo stato ha la stessa forma della risposta dello script del foglio (foglio-google/Codice.gs):
// "percento" indica sempre la parte a carico della prima persona (persone[0]).

export const STATO_VUOTO = {
  persone: ['', ''], io: 0, percentoPredefinito: 50, categorie: [], spese: [], pagamenti: [], daCorreggere: [],
};

const due = (n) => String(n).padStart(2, '0');
export const iso = (d) => `${d.getFullYear()}-${due(d.getMonth() + 1)}-${due(d.getDate())}`;
export const daIso = (testo) => new Date(`${testo}T12:00`);
export const piuGiorni = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** Converte la percentuale tra il punto di vista di chi usa l'app e quello del foglio, nei due sensi. */
export const daMioPunto = (percento, io) => (io === 0 ? percento : 100 - percento);

/** Stesso arrotondamento dello script: si arrotonda la prima quota, la seconda è il resto. */
export function dividi(centesimi, percento) {
  const prima = Math.round((centesimi * percento) / 100);
  return [prima, centesimi - prima];
}

/** Legge "12,50", "12.50", "1.234,56" o "1234"; restituisce i centesimi, o 0 se non è un importo. */
export function leggiImporto(testo) {
  const pulito = String(testo).replace(/\s/g, '').replace(/^€|€$/g, '');
  if (!/^\d[\d.,]*$/.test(pulito)) return 0;
  const ultimo = Math.max(pulito.lastIndexOf(','), pulito.lastIndexOf('.'));
  const decimali = ultimo < 0 ? 0 : pulito.length - ultimo - 1;
  const numero = ultimo >= 0 && decimali <= 2
    ? `${pulito.slice(0, ultimo).replace(/[.,]/g, '')}.${pulito.slice(ultimo + 1)}`
    : pulito.replace(/[.,]/g, '');
  const centesimi = Math.round(Number(numero) * 100);
  return Number.isSafeInteger(centesimi) && centesimi > 0 ? centesimi : 0;
}

/** Applica una modifica non ancora arrivata al foglio, come farà lo script. Non cambia lo stato ricevuto. */
export function applica(stato, op) {
  if (op.tipo === 'salva') {
    const spesa = { ...op.spesa };
    spesa.quote = spesa.percento === null ? spesa.quote : dividi(spesa.importo, spesa.percento);
    return { ...stato, spese: [...stato.spese.filter((e) => e.id !== spesa.id), spesa] };
  }
  if (op.tipo === 'elimina') return { ...stato, spese: stato.spese.filter((e) => e.id !== op.id) };
  if (op.tipo === 'pagamento') return { ...stato, pagamenti: stato.pagamenti.filter((p) => p.id !== op.id) };
  if (op.tipo === 'impostazioni') return { ...stato, percentoPredefinito: op.percentoPredefinito };
  if (op.tipo === 'categorie') return { ...stato, categorie: op.categorie };
  if (op.tipo === 'rinominaCategoria') {
    const { da, a } = op;
    const cambia = (v) => {
      if (v.macro !== da.macro || (da.categoria && v.categoria !== da.categoria)) return v;
      return { ...v, macro: a.macro, categoria: da.categoria ? a.categoria : v.categoria };
    };
    return { ...stato, categorie: stato.categorie.map(cambia), spese: stato.spese.map(cambia) };
  }
  return stato;
}

/** [['Casa', ['Affitto', ...]], ...] nell'ordine del foglio. */
export function gruppi(categorie) {
  const mappa = new Map();
  for (const { macro, categoria } of categorie) {
    if (!mappa.has(macro)) mappa.set(macro, []);
    mappa.get(macro).push(categoria);
  }
  return [...mappa];
}

/** Positivo se l'altra persona deve dei soldi a chi usa l'app. */
export function saldo({ spese, io }) {
  return spese.reduce((t, e) => t + (e.pagatoDa === io ? e.importo : 0) - e.quote[io], 0);
}

/** I rimborsi spostano il saldo ma non sono spese. */
export const soloSpese = (spese) => spese.filter((e) => e.genere !== 'rimborso');

export const somma = (spese) => spese.reduce((t, e) => t + e.importo, 0);

export function perCampo(spese, campo) {
  const totali = new Map();
  for (const e of spese) totali.set(e[campo], (totali.get(e[campo]) || 0) + e.importo);
  return [...totali].sort((a, b) => b[1] - a[1]);
}

/** Lo stesso giorno di n mesi prima, o l'ultimo del mese se quel giorno non c'è. */
function mesiPrima(d, n) {
  const ultimo = new Date(d.getFullYear(), d.getMonth() - n + 1, 0);
  return new Date(ultimo.getFullYear(), ultimo.getMonth(), Math.min(d.getDate(), ultimo.getDate()));
}

/**
 * Confronta l'ultimo mese, da oggi all'indietro, con quello precedente. Sono circa 30 giorni, ma
 * contati per data: così una spesa mensile come l'affitto capita sempre una volta per periodo.
 */
export function andamento(tutte, adesso) {
  const oggi = piuGiorni(adesso, 0);
  const confine = iso(mesiPrima(oggi, 1));
  const limite = iso(mesiPrima(oggi, 2));
  const fine = iso(oggi);
  const macro = new Map();
  let totale = 0;
  let prima = 0;
  for (const e of soloSpese(tutte)) {
    if (e.data > fine || e.data <= limite) continue;
    const recente = e.data > confine;
    if (recente) totale += e.importo;
    else prima += e.importo;
    macro.set(e.macro, (macro.get(e.macro) || 0) + (recente ? e.importo : -e.importo));
  }
  return {
    dal: iso(piuGiorni(mesiPrima(oggi, 1), 1)),
    totale,
    prima,
    variazioni: [...macro].filter(([, v]) => v).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])),
  };
}

/**
 * Le coppie macrocategoria e categoria usate più spesso di recente, tra quelle ancora esistenti.
 * La categoria è vuota quando ci si è fermati alla macrocategoria.
 */
export function categorieFrequenti(stato, quante) {
  const esiste = new Set(stato.categorie.flatMap((c) =>
    [JSON.stringify([c.macro, c.categoria]), JSON.stringify([c.macro, ''])]));
  const conta = new Map();
  soloSpese(stato.spese)
    .sort((a, b) => b.data.localeCompare(a.data))
    .slice(0, 60)
    .forEach((e) => {
      const chiave = JSON.stringify([e.macro, e.categoria]);
      if (esiste.has(chiave)) conta.set(chiave, (conta.get(chiave) || 0) + 1);
    });
  return [...conta].sort((a, b) => b[1] - a[1]).slice(0, quante).map(([chiave]) => JSON.parse(chiave));
}

/** Media dei mesi già finiti in cui si è speso qualcosa, o null: il mese in corso la falserebbe. */
export function mediaMesi(mesi, totali, meseInCorso) {
  const finiti = totali.filter((t, i) => t > 0 && mesi[i] < meseInCorso);
  return finiti.length ? Math.round(finiti.reduce((a, b) => a + b, 0) / finiti.length) : null;
}

/** L'ultima spesa con la stessa descrizione, per proporre categoria e divisione. */
export function spesaSimile(spese, descrizione) {
  const nome = descrizione.trim().toLowerCase();
  if (!nome) return null;
  return soloSpese(spese)
    .filter((e) => e.descrizione.toLowerCase() === nome)
    .sort((a, b) => b.data.localeCompare(a.data))[0] || null;
}
