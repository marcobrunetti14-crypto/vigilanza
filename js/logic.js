// Regole del simulatore, senza interfaccia: si provano con "npm test".
(() => {
  const norm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const slug = s => norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

  const group = q => {
    const t = norm(q.topic + ' ' + (q.section || ''));
    return /logic/.test(t) ? 'logica'
      : /situazional|situational/.test(t) ? 'situazionali'
      : /ingles|english|\bb1\b/.test(t) ? 'inglese'
      : /informat|computer|\bit\b/.test(t) ? 'informatica' : 'materie';
  };
  const profile = q => q.profile === 'affine' ? 'affine' : 'funzionario';

  function validate(items) {
    if (!Array.isArray(items)) throw Error('Il file deve contenere un elenco di quesiti.');
    const out = [], ids = new Set();
    for (const raw of items) {
      if (!raw || typeof raw.question !== 'string' || !raw.question.trim()
        || !Array.isArray(raw.options) || raw.options.length < 2
        || !raw.options.every(x => typeof x === 'string' && x.trim())
        || !Number.isInteger(raw.correct) || raw.correct < 0 || raw.correct >= raw.options.length) continue;
      const q = {
        ...raw,
        id: String(raw.id ?? ('import-' + norm(raw.question).slice(0, 100))),
        topic: String(raw.topic || 'Altro'),
        kind: raw.kind === 'official' ? 'official' : 'adapted',
      };
      if (ids.has(q.id)) continue;
      ids.add(q.id);
      out.push(q);
    }
    return out;
  }
  const combine = (...lists) => {
    const m = new Map();
    lists.flat().forEach(q => m.set(q.id, q));
    return [...m.values()];
  };
  function shuffle(list) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  // "Nessuna delle risposte è corretta" e simili hanno senso solo in fondo.
  const CLOSING = /^(nessuna|tutte)\s+((dell[ea]|le)\s+)?(altr[ea]\s+)?(rispost|opzion|alternativ|affermazion|precedent)/i;
  function optionOrder(q) {
    const all = q.options.map((_, i) => i), last = i => CLOSING.test(q.options[i].trim());
    return [...shuffle(all.filter(i => !last(i))), ...all.filter(last)];
  }

  const countGroups = items => items.reduce((a, q) => (a[group(q)]++, a),
    { materie: 0, situazionali: 0, inglese: 0, informatica: 0, logica: 0 });

  // Prova scritta: 60 quesiti in 60 minuti.
  const EXAM = { materie: 45, situazionali: 5, inglese: 5, informatica: 5 };
  const canExam = items => {
    const c = countGroups(items);
    return Object.entries(EXAM).every(([g, n]) => c[g] >= n);
  };
  const buildExam = items => canExam(items)
    ? shuffle(Object.entries(EXAM).flatMap(([g, n]) => shuffle(items.filter(q => group(q) === g)).slice(0, n))) : [];

  // Preselettiva: 40 quesiti di logica e materie; la proporzione è indicativa.
  const canPre = items => {
    const c = countGroups(items);
    return c.logica > 0 && c.materie > 0 && c.logica + c.materie >= 40;
  };
  function buildPre(items) {
    if (!canPre(items)) return [];
    const l = shuffle(items.filter(q => group(q) === 'logica')), m = shuffle(items.filter(q => group(q) === 'materie'));
    const n = Math.max(1, Math.min(39, Math.max(40 - m.length, Math.min(20, l.length))));
    return shuffle([...l.slice(0, n), ...m.slice(0, 40 - n)]);
  }

  const timed = mode => mode === 'Esame' || mode === 'Preselettiva';
  const neutralIndex = q => {
    const n = q.neutralIndex ?? q.neutral ?? q.neutral_index;
    return Number.isInteger(n) ? n : -1;
  };
  function points(q, a, mode = 'Esame') {
    if (a === undefined) return 0;
    if (mode === 'Preselettiva') return a === q.correct ? .75 : -.375;
    if (a === q.correct) return .60;
    if (group(q) === 'situazionali') return a === neutralIndex(q) ? .25 : 0;
    return -.15;
  }
  function grade(items, answers, mode) {
    const r = { total: 0, right: 0, wrong: 0, omitted: 0, topics: {}, sub: { inglese: { right: 0, n: 0 }, informatica: { right: 0, n: 0 } } };
    items.forEach((q, i) => {
      const a = answers[i], g = group(q), ok = a === q.correct;
      const t = r.topics[q.topic] ||= { right: 0, n: 0 };
      t.n++;
      if (ok) { r.right++; t.right++; } else if (a === undefined) r.omitted++; else r.wrong++;
      // Inglese e informatica sono accertamenti a parte: non entrano nei 30 punti.
      if (mode === 'Esame' && r.sub[g]) { r.sub[g].n++; if (ok) r.sub[g].right++; }
      else if (timed(mode)) r.total += points(q, a, mode);
    });
    r.total = Math.round(r.total * 1000) / 1000;
    r.score = timed(mode)
      ? r.total.toFixed(mode === 'Preselettiva' ? 3 : 2).replace('.', ',') + '/30'
      : r.right + '/' + items.length;
    return r;
  }

  // stato: '' tutti, 'nuovi', 'errori', 'segnati'
  function filter(items, f, state) {
    return items.filter(q => (!f.topic || q.topic === f.topic)
      && (!f.profile || profile(q) === f.profile)
      && (!f.kind || q.kind === f.kind)
      && (!f.year || String(q.year) === String(f.year))
      && (f.status !== 'nuovi' || !state.attempts[q.id])
      && (f.status !== 'errori' || state.attempts[q.id]?.lastCorrect === false)
      && (f.status !== 'segnati' || state.flags.includes(q.id)));
  }
  // Ordine originale: n quesiti a partire dal numero indicato.
  function pick(items, n, order, from = 1) {
    if (order !== 'originale') return shuffle(items).slice(0, n);
    const s = Math.min(Math.max(1, Math.floor(from) || 1), Math.max(1, items.length)) - 1;
    return items.slice(s, s + n);
  }

  // La Scala di Santa Maria del Monte ha 142 gradini: ogni quesito che l'ultima
  // volta è stato risposto bene porta un po' più in alto.
  const STEPS = 142;
  function climb(items, attempts) {
    const known = items.filter(q => attempts[q.id]?.lastCorrect === true).length;
    const step = items.length ? Math.floor(known * STEPS / items.length) : 0;
    const next = step >= STEPS ? 0 : Math.ceil((step + 1) * items.length / STEPS) - known;
    return { known, step, next };
  }

  globalThis.Logic = { norm, slug, group, profile, validate, combine, shuffle, optionOrder, countGroups, EXAM, canExam, buildExam,
    canPre, buildPre, timed, points, grade, filter, pick, STEPS, climb };
})();
