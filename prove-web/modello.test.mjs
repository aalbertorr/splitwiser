import test from 'node:test';
import assert from 'node:assert/strict';
import { andamento, applica, categorieFrequenti, daMioPunto, dividi, gruppi, leggiImporto, mediaMesi, saldo, STATO_VUOTO } from '../web/modello.js';

const spesa = (id, data, importo, pagatoDa, percento, altro = {}) => ({
  id, data, importo, pagatoDa, percento, quote: dividi(importo, percento),
  descrizione: id, macro: 'Casa', categoria: 'Affitto', genere: 'spesa', note: '', ...altro,
});

test('legge gli importi scritti in modi diversi', () => {
  const casi = { '12,50': 1250, '12.5': 1250, '1.234,56': 123456, '1.200': 120000, '7': 700, '3 €': 300, '': 0, 'abc': 0, '-5': 0, '0': 0, '0,00': 0, '10€50': 0, '€ 1.200,5': 120050, '12,3,4': 12340 };
  for (const [testo, atteso] of Object.entries(casi)) assert.equal(leggiImporto(testo), atteso, testo);
});

test('le quote sommano sempre all\'importo', () => {
  for (const p of [0, 5, 33, 50, 70, 100]) for (const c of [1, 99, 1251]) {
    const [a, b] = dividi(c, p);
    assert.equal(a + b, c);
  }
  assert.equal(daMioPunto(70, 1), 30);
});

test('il saldo è opposto per le due persone e il rimborso lo azzera', () => {
  let s = { ...STATO_VUOTO, spese: [spesa('a', '2026-12-01', 10000, 0, 50), spesa('b', '2026-12-02', 3001, 1, 70)] };
  const mio = saldo({ ...s, io: 0 });
  assert.equal(mio, 5000 - 2101);
  assert.equal(saldo({ ...s, io: 1 }), -mio);
  s = applica(s, { tipo: 'salva', spesa: spesa('r', '2026-12-03', mio, 1, 100, { genere: 'rimborso' }) });
  assert.equal(saldo({ ...s, io: 0 }), 0);
});

test('confronta l\'ultimo mese con il precedente e ignora rimborsi e spese future', () => {
  const spese = [
    spesa('a', '2026-12-05', 1000, 0, 50), spesa('b', '2026-12-29', 9999, 0, 50),
    spesa('c', '2026-11-28', 400, 0, 50), spesa('d', '2026-11-29', 5000, 0, 50, { macro: 'Svago' }),
    spesa('e', '2026-10-28', 7777, 0, 50),
    spesa('r', '2026-12-06', 7000, 0, 0, { genere: 'rimborso' }),
  ];
  const a = andamento(spese, new Date(2026, 11, 28, 22));
  assert.deepEqual(a, { dal: '2026-11-29', totale: 6000, prima: 400, variazioni: [['Svago', 5000], ['Casa', 600]] });
});

test('l\'affitto capita una volta per periodo in ogni giorno dell\'anno', () => {
  for (const g of [1, 5, 28]) {
    const affitti = [];
    for (let m = 0; m < 40; m++) affitti.push(spesa(`m${m}`, `${2025 + Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, '0')}-${String(g).padStart(2, '0')}`, 100, 0, 50));
    for (let n = 0; n < 800; n++) {
      const a = andamento(affitti, new Date(2025, 3, 1 + n));
      assert.deepEqual([a.totale, a.prima], [100, 100], `giorno ${g}, dopo ${n}`);
    }
  }
});

test('rinomina categorie e macrocategorie anche nelle spese', () => {
  let s = { ...STATO_VUOTO, categorie: [{ macro: 'Casa', categoria: 'Affitto' }, { macro: 'Casa', categoria: 'Internet' }], spese: [spesa('a', '2026-12-01', 100, 0, 50)] };
  s = applica(s, { tipo: 'rinominaCategoria', da: { macro: 'Casa', categoria: 'Affitto' }, a: { macro: 'Casa', categoria: 'Mutuo' } });
  s = applica(s, { tipo: 'rinominaCategoria', da: { macro: 'Casa' }, a: { macro: 'Abitazione' } });
  assert.deepEqual(gruppi(s.categorie), [['Abitazione', ['Mutuo', 'Internet']]]);
  assert.deepEqual([s.spese[0].macro, s.spese[0].categoria], ['Abitazione', 'Mutuo']);
  assert.deepEqual(categorieFrequenti(s, 3), [['Abitazione', 'Mutuo']]);
});

test('la media ignora il mese in corso e i mesi vuoti', () => {
  assert.equal(mediaMesi(['2026-10', '2026-11', '2026-12'], [0, 300, 50], '2026-12'), 300);
  assert.equal(mediaMesi(['2026-12'], [50], '2026-12'), null);
});
