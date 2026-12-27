import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import '../js/logic.js';

const L = globalThis.Logic;
const raw = JSON.parse(readFileSync(new URL('../data/quesiti.json', import.meta.url)));
const bank = L.validate(raw);
const all = (items, f) => Object.fromEntries(items.map((q, i) => [i, f(q)]));
const wrong = q => (q.correct + 1) % q.options.length;

test('la banca dati è completa e valida', () => {
  assert.equal(raw.length, 1720);
  assert.equal(bank.length, 1720);
});
test('esame: 45 + 5 + 5 + 5, massimo 30 punti', () => {
  for (const items of [bank, bank.filter(q => L.profile(q) === 'funzionario')]) {
    const e = L.buildExam(items);
    assert.equal(e.length, 60);
    assert.equal(new Set(e.map(q => q.id)).size, 60);
    assert.deepEqual(L.countGroups(e), { materie: 45, situazionali: 5, inglese: 5, informatica: 5, logica: 0 });
    const r = L.grade(e, all(e, q => q.correct), 'Esame');
    assert.equal(r.score, '30,00/30');
    assert.deepEqual(r.sub.inglese, { right: 5, n: 5 });
  }
});
test('esame: errore -0,15, omessa 0, situazionale non preferibile 0', () => {
  const e = L.buildExam(bank);
  assert.equal(L.grade(e, all(e, wrong), 'Esame').total, -6.75);
  assert.equal(L.grade(e, {}, 'Esame').total, 0);
  assert.equal(L.grade(e, {}, 'Esame').omitted, 60);
});
test('preselettiva: 40 quesiti, +0,75 e -0,375', () => {
  const p = L.buildPre(bank);
  assert.equal(p.length, 40);
  assert.equal(L.grade(p, all(p, q => q.correct), 'Preselettiva').total, 30);
  assert.equal(L.grade(p, all(p, wrong), 'Preselettiva').total, -15);
});
test('ordine delle risposte: nessuna persa, quelle di chiusura in fondo', () => {
  for (const q of bank) assert.deepEqual(L.optionOrder(q).sort(), q.options.map((_, i) => i));
  const q = { options: ['Nessuna delle risposte è corretta', 'a', 'b'] };
  for (let i = 0; i < 20; i++) assert.equal(L.optionOrder(q)[2], 0);
});
test('ordine originale a partire dal quesito n', () => {
  assert.deepEqual(L.pick([1, 2, 3, 4, 5], 2, 'originale', 3), [3, 4]);
  assert.deepEqual(L.pick([1, 2, 3], 5, 'originale', 99), [3]);
});
test('filtri per materia, errori e segnati', () => {
  const s = { attempts: { [bank[0].id]: { lastCorrect: false } }, flags: [bank[1].id] };
  assert.equal(L.filter(bank, { status: 'errori' }, s).length, 1);
  assert.equal(L.filter(bank, { status: 'segnati' }, s)[0].id, bank[1].id);
  assert.equal(L.filter(bank, { status: 'nuovi' }, s).length, 1719);
});
test('scala: 142 gradini, quesiti mancanti coerenti', () => {
  const at = n => L.climb(bank, Object.fromEntries(bank.slice(0, n).map(q => [q.id, { lastCorrect: true }])));
  assert.equal(at(0).step, 0);
  assert.equal(at(1720).step, 142);
  for (const n of [0, 5, 12, 700, 1719]) assert.equal(at(n + at(n).next).step, at(n).step + 1);
});
test('indirizzi delle materie tutti diversi', () => {
  const t = [...new Set(bank.map(q => q.topic))];
  assert.equal(new Set(t.map(L.slug)).size, t.length);
});
