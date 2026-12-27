(() => {
  'use strict';
  const L = Logic, { state, save, record, readProgress } = Store;
  const $ = id => document.getElementById(id);
  const main = $('main');
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const nf = n => n.toLocaleString('it-IT', { useGrouping: 'always' });
  const many = (n, one, more) => nf(n) + ' ' + (n === 1 ? one : more);
  const domande = n => many(n, 'domanda', 'domande');
  const safeUrl = u => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : ''; } catch { return ''; } };
  // Nella pagina ospitata stampa e download diretto sono bloccati dal riquadro.
  const HOSTED = typeof window.claude?.use === 'function';

  const PATHS = {
    casa: '<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>',
    libro: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11"/>',
    grafico: '<path d="M4 20h16M7 16v-4M12 16V5M17 16V9"/>',
    fonti: '<path d="M7 3h7l4 4v14H7zM14 3v4h4M10 12h5M10 16h5"/>',
    avanti: '<path d="M9 5l7 7-7 7"/>', indietro: '<path d="M15 5l-7 7 7 7"/>',
    chiudi: '<path d="M6 6l12 12M18 6L6 18"/>', si: '<path d="M5 12.5l4.5 4.5L19 7"/>',
    segna: '<path d="M7 4h10v16l-5-4-5 4z"/>', cerca: '<circle cx="11" cy="11" r="6"/><path d="M16 16l4 4"/>',
    vuoto: '<circle cx="12" cy="12" r="7"/>',
  };
  const icon = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${PATHS[n]}</svg>`;

  let bank = [], sources = [], topics = [], numberOf = new Map();
  let result = null, tick = null, list = null, resultTab = 'errate';
  const prefs = Object.assign({ order: 'casuale', from: 1, status: '', profile: '', kind: '', year: '' }, state.prefs);

  /* ---------- finestre ---------- */
  const box = $('finestra');
  function ask(title, body, buttons) {
    return new Promise(done => {
      box.innerHTML = `<h2 id="finestra-titolo">${esc(title)}</h2>${body}<div class="fila">${buttons.map(([v, t, c]) => `<button class="btn ${c || ''}" data-v="${v}">${esc(t)}</button>`).join('')}</div>`;
      box.returnValue = '';
      box.onclick = e => { const b = e.target.closest('[data-v]'); if (b) box.close(b.dataset.v); };
      box.onclose = () => done(box.returnValue);
      box.showModal();
    });
  }
  const say = (title, text) => ask(title, `<p>${esc(text)}</p>`, [['ok', 'Ho capito', 'pieno']]);

  /* ---------- pezzi comuni ---------- */
  const heading = t => `<h1 tabindex="-1">${esc(t)}</h1>`;
  const bar = pct => `<span class="barra"><i style="width:${pct}%"></i></span>`;
  const kindText = q => q.kind === 'official' ? 'Quesito da fonte ufficiale storica' : 'Quesito adattato o di esercitazione';
  const profileText = q => L.profile(q) === 'affine' ? 'Profilo affine: Agente o Istruttore'
    : q.kind === 'adapted' ? 'Esercitazione per Funzionario' : 'Profilo Funzionario o direttivo';
  const sourceText = q => [q.entity || 'Ente non indicato', q.year, q.sourceLabel].filter(Boolean).join(', ');
  const sourceLink = q => safeUrl(q.sourceUrl) ? `<a href="${esc(safeUrl(q.sourceUrl))}" target="_blank" rel="noopener noreferrer">${esc(sourceText(q))}</a>` : esc(sourceText(q));
  const sourceNote = q => `<details class="fonte no-stampa"><summary>Spiegazione e fonte</summary>${q.explanation ? `<p>${esc(q.explanation)}</p>` : ''}<p class="quieto">${esc(kindText(q))}. ${esc(profileText(q))}.</p><p class="quieto">${sourceLink(q)}</p>${q.kind === 'official' ? '<p class="quieto">Quesito storico: verifica eventuali modifiche normative.</p>' : ''}</details>`;
  const flagButton = (q, k) => { const on = state.flags.includes(q.id); return `<button class="icona no-stampa" data-act="flag" data-id="${esc(q.id)}" data-k="${k}" aria-pressed="${on}" aria-label="Segna questo quesito" title="Segna per dopo">${icon('segna')}</button>`; };
  const seen = items => items.filter(q => state.attempts[q.id]).length;
  const errorsOf = items => items.filter(q => state.attempts[q.id]?.lastCorrect === false);
  const flagged = () => bank.filter(q => state.flags.includes(q.id));

  function stairs(step) {
    // Vista frontale: 142 alzate, più strette verso la chiesa.
    const W = 300, base = 318, top = 58, colors = ['#163f96', '#f6c02c', '#1b7a4b', '#3f74d6', '#d9772b'];
    const y = i => base - (base - top) * (1 - Math.pow(1 - i / L.STEPS, 1.35));
    const half = i => 132 - 84 * (1 - Math.pow(1 - i / L.STEPS, 1.35));
    let s = '';
    for (let i = 0; i < L.STEPS; i++) {
      const h = Math.max(.9, (y(i) - y(i + 1)) * .74), yy = y(i).toFixed(2), w = half(i), done = i < step;
      const line = (c, dash) => `<path d="M${(W / 2 - w).toFixed(1)} ${yy}h${(2 * w).toFixed(1)}" ${c} stroke-width="${h.toFixed(2)}" ${dash || ''}/>`;
      s += done ? line(`stroke="${colors[Math.floor(i / 5) % 5]}"`) + line(`stroke="${i % 2 ? '#fff' : '#f6c02c'}"`, `stroke-dasharray="${2 + i % 3} ${4 + i % 4}"`) : line('class="vuoto"');
    }
    const my = y(step), mx = W / 2 + half(step) + 4;
    return `<svg class="scala" viewBox="0 0 ${W} 326" role="img" aria-label="Scala di Santa Maria del Monte: ${step} gradini colorati su ${L.STEPS}">
      <path class="muro" d="M0 326V120l34-14v-22l30-10v-14l38 0V58h96v2l38 0v14l30 10v22l34 14v206z"/>
      <path class="chiesa" stroke-width="1.5" d="M116 58V30l10-8h12V10l12-8 12 8v12h12l10 8v28zM143 58V44a7 7 0 0 1 14 0v14"/>
      ${s}<path class="segno" d="M${mx.toFixed(1)} ${(my - 1).toFixed(1)}l9-5v10z"/></svg>`;
  }

  /* ---------- inizio ---------- */
  function home() {
    const c = L.climb(bank, state.attempts), s = state.session, focal = bank.filter(q => L.profile(q) === 'funzionario');
    const err = errorsOf(bank).length, fl = flagged().length, g = L.countGroups(bank);
    const resume = s ? `<section class="riprendi"><div><strong>${esc(s.label)} in corso</strong><br><span>${Object.keys(s.answers).length} risposte su ${s.ids.length}${L.timed(s.mode) ? ', il tempo sta scorrendo' : ''}</span></div><a class="btn" href="#prova">Riprendi</a></section>` : '';
    main.innerHTML = `${resume}
      <section class="apertura"><div>
        ${heading(c.step ? `Sei al gradino ${c.step} di ${L.STEPS}` : 'Studia con metodo, Francesca')}
        <p>${c.step >= L.STEPS ? 'Hai risposto bene a tutti i quesiti: sei in cima.' : c.known ? `${many(c.next, 'risposta giusta', 'risposte giuste')} e sali al prossimo.` : 'Rispondi bene ai quesiti e colora i 142 gradini della Scala di Santa Maria del Monte.'}</p>
        <button class="btn pieno" data-act="quick">${c.known || err ? 'Continua a studiare' : 'Inizia con 15 domande'}</button>
      </div>${stairs(c.step)}</section>

      <section class="blocco"><h2>Simula la prova</h2><div class="prove">
        <div><h3>Prova scritta</h3>
          <p>60 domande in 60 minuti: 45 di materie, 5 situazionali, 5 di inglese e 5 di informatica. Si passa con 21/30.</p>
          <div class="fila"><button class="btn pieno" data-act="exam" ${L.canExam(bank) ? '' : 'disabled'}>Avvia prova scritta</button>
          <button class="btn" data-act="exam-focus" ${L.canExam(focal) ? '' : 'disabled'}>Solo quesiti da Funzionario</button></div>
          <p class="quieto">Situazionali (${g.situazionali}), inglese (${g.inglese}) e informatica (${g.informatica}) sono poche: da una prova all’altra si ripetono.</p></div>
        <div><h3>Preselettiva</h3>
          <p>40 domande in 60 minuti tra logica e materie del bando. Si passa con 21/30. È eventuale (art. 10) e la proporzione tra logica e materie è indicativa.</p>
          <div class="fila"><button class="btn pieno" data-act="pre" ${L.canPre(bank) ? '' : 'disabled'}>Avvia preselettiva</button></div></div>
      </div></section>

      <section class="blocco"><h2>Ripassa</h2>
        ${err || fl ? `<div class="fila"><button class="btn" data-act="errors" ${err ? '' : 'disabled'}>Errori da rifare (${nf(err)})</button><button class="btn" data-act="flags" ${fl ? '' : 'disabled'}>Quesiti segnati (${nf(fl)})</button></div>`
        : '<p class="quieto">Qui trovi i quesiti che sbagli e quelli che segni con il segnalibro.</p>'}</section>

      <section class="blocco"><h2>Studia per materia</h2>${topicList(true)}</section>
      <section class="blocco"><p class="avviso">Il bando non prevede la pubblicazione anticipata della banca dati: questa è una preparazione indipendente, non la prova ufficiale. Le risposte storiche sono quelle pubblicate dagli enti e potrebbero non essere aggiornate alle norme vigenti nel 2027.</p>
      <p class="blocco"><a href="https://www.inpa.gov.it/bandi-e-avvisi/dettaglio-bando-avviso/?concorso_id=26f31f8a385a435ea8a0eaf215a267bd" target="_blank" rel="noopener noreferrer">Leggi il bando originale su InPA</a></p></section>`;
  }
  function topicList(short) {
    const rows = topics.map(t => ({ t, items: bank.filter(q => q.topic === t) })).sort((a, b) => b.items.length - a.items.length);
    const cut = short ? rows.slice(0, 6) : rows;
    const row = (name, href, items) => {
      const n = seen(items), known = items.filter(q => state.attempts[q.id]?.lastCorrect).length;
      return `<li><a href="${href}"><strong>${esc(name)}</strong><span class="quieto num">${n ? `${nf(n)} di ${nf(items.length)}` : nf(items.length)}</span>${icon('avanti')}${bar(items.length ? 100 * known / items.length : 0)}</a></li>`;
    };
    return `<ul class="materie due">${row('Tutte le materie insieme', '#materia-tutte', bank)}${cut.map(r => row(r.t, '#materia-' + L.slug(r.t), r.items)).join('')}</ul>${short ? `<p><a class="btn piano" href="#materie">Tutte le ${topics.length} materie</a></p>` : ''}`;
  }
  function subjects() {
    main.innerHTML = `${heading('Materie')}<p>Scegli una materia, poi quante domande vuoi. La barra mostra i quesiti che sai.</p><div class="blocco">${topicList(false)}</div>`;
  }

  /* ---------- pagina di una materia ---------- */
  const topicFrom = s => s === 'tutte' ? '' : topics.find(t => L.slug(t) === s);
  const TRAINER = '<svg viewBox="0 0 44 44" aria-hidden="true"><rect x="2" y="2" width="40" height="40" rx="8" fill="#163f96"/><path d="M12 23l7 7 14-16" fill="none" stroke="#f6c02c" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const FORM = '<svg viewBox="0 0 44 44" aria-hidden="true"><rect x="2" y="2" width="40" height="40" rx="8" fill="#163f96"/><path d="M20 13h14M20 22h14M20 31h14" stroke="#fff" stroke-width="3" stroke-linecap="round"/><path d="M10 13h3M10 22h3M10 31h3" stroke="#f6c02c" stroke-width="5" stroke-linecap="round"/></svg>';
  const selection = topic => L.filter(bank, { ...prefs, topic }, state);
  const STATUS = { '': 'Tutti', nuovi: 'Mai fatti', errori: 'Sbagliati l’ultima volta', segnati: 'Segnati da me' };
  const options = (o, v) => Object.entries(o).map(([k, t]) => `<option value="${esc(k)}" ${k === String(v) ? 'selected' : ''}>${esc(t)}</option>`).join('');

  function subject(name) {
    const topic = topicFrom(name);
    if (topic === undefined) return go('materie');
    const total = bank.filter(q => !topic || q.topic === topic).length, n = selection(topic).length;
    const yearOptions = `<option value="">Tutti gli anni</option>` + [...new Set(bank.map(q => String(q.year || '')).filter(Boolean))].sort().reverse().map(y => `<option ${y === prefs.year ? 'selected' : ''}>${esc(y)}</option>`).join('');
    const sizes = (mode, a) => {
      const l = [...a.filter(x => x < n), ...(n ? [n] : [])].slice(0, 6);
      if (!l.length) return '<p class="quieto">Nessuna domanda con questi filtri.</p>';
      return `<div class="quanti">${l.map(x => `<button class="num" data-act="start" data-mode="${mode}" data-n="${x}" data-topic="${esc(topic)}" aria-label="${mode}, ${x === n ? 'tutte, ' : ''}${domande(x)}">${nf(x)}</button>`).join('')}</div>`;
    };
    const filters = !!(prefs.status || prefs.profile || prefs.kind || prefs.year);
    main.innerHTML = `<a class="indietro" href="#materie">${icon('indietro')}Materie</a>${heading(topic || 'Tutte le materie')}
      <p class="quieto" role="status">${filters ? `${domande(n)} su ${nf(total)} con i filtri scelti` : `${domande(total)}, ${nf(seen(bank.filter(q => !topic || q.topic === topic)))} già affrontate`}</p>
      <div class="modi">
        <section class="modo"><div>${TRAINER}<div><h2>Trainer</h2><p>Vedi la soluzione dopo ogni risposta.</p></div></div>${sizes('Trainer', [15, 30, 50, 100, 250])}</section>
        <section class="modo"><div>${FORM}<div><h2>Questionario</h2><p>Rispondi a tutto, poi consegni e leggi la correzione.</p></div></div>${sizes('Questionario', [10, 30, 60, 90])}</section>
      </div>
      <section class="blocco"><h2>Quali domande</h2><div class="scelte">
        <div><span class="etichetta" id="et-ordine">Ordine</span><div class="coppia" role="group" aria-labelledby="et-ordine">${[['casuale', 'Casuale'], ['originale', 'Originale']].map(([v, t]) => `<button data-act="order" data-v="${v}" data-k="o-${v}" aria-pressed="${prefs.order === v}">${t}</button>`).join('')}</div></div>
        ${prefs.order === 'originale' ? `<div><label for="from">A partire dalla domanda n.</label><input id="from" type="number" inputmode="numeric" min="1" max="${n || 1}" value="${Math.min(prefs.from, n || 1)}"></div>` : ''}
        <div><label for="status">Stato</label><select id="status" data-pref="status">${options(STATUS, prefs.status)}</select></div>
        <div><label for="profile">Profilo</label><select id="profile" data-pref="profile">${options({ '': 'Tutti i profili', funzionario: 'Funzionario o direttivo', affine: 'Agente o Istruttore (affine)' }, prefs.profile)}</select></div>
        <div><label for="kind">Provenienza</label><select id="kind" data-pref="kind">${options({ '': 'Tutte', official: 'Fonti ufficiali storiche', adapted: 'Esercitazioni adattate' }, prefs.kind)}</select></div>
        <div><label for="year">Anno della fonte</label><select id="year" data-pref="year">${yearOptions}</select></div>
      </div>${filters ? '<p><button class="btn piano" data-act="clear-filters">Togli i filtri</button></p>' : ''}</section>
      <section class="blocco"><h2>Leggi senza rispondere</h2><p>Tutte le domande in fila, con la risposta giusta e la ricerca per parola.</p><p class="blocco" style="margin-top:14px"><a class="btn" href="#elenco-${esc(name)}">Apri l’elenco delle domande</a></p></section>`;
  }

  /* ---------- elenco ---------- */
  function catalogue(name) {
    const topic = topicFrom(name);
    if (topic === undefined) return go('materie');
    if (list?.name !== name) list = { name, topic, text: '', status: '', answers: true, shown: 30 };
    main.innerHTML = `<div class="no-stampa"><a class="indietro" href="#materia-${esc(name)}">${icon('indietro')}${esc(topic || 'Tutte le materie')}</a></div>${heading('Elenco: ' + (topic || 'tutte le materie'))}
      <div class="no-stampa"><div class="cerca"><label class="solo-lettori" for="search">Cerca nelle domande</label>${icon('cerca')}<input id="search" type="search" placeholder="Cerca una parola o un articolo" value="${esc(list.text)}" autocomplete="off"></div>
      <div class="scelte"><div><label for="list-status">Stato</label><select id="list-status">${options(STATUS, list.status)}</select></div>
      <div class="fila" style="align-items:end"><button class="btn" data-act="toggle-answers" data-k="ans" aria-pressed="${list.answers}">${list.answers ? 'Nascondi le risposte giuste' : 'Mostra le risposte giuste'}</button>${HOSTED ? '' : '<button class="btn" data-act="print">Stampa o salva PDF</button>'}</div></div></div>
      <div id="righe"></div>`;
    rows();
  }
  function rows() {
    const words = L.norm(list.text).split(/\s+/).filter(Boolean);
    const items = L.filter(bank, { topic: list.topic, status: list.status }, state)
      .filter(q => { if (!words.length) return true; const t = L.norm(q.question + ' ' + q.options.join(' ')); return words.every(w => t.includes(w)); });
    $('righe').innerHTML = `<p class="quieto blocco" role="status" style="margin-top:18px">${items.length ? domande(items.length) : list.status || words.length ? 'Nessuna domanda trovata. Prova con un’altra parola o cambia lo stato.' : 'Nessuna domanda.'}</p>
      <ul class="quesiti">${items.slice(0, list.shown).map(q => `<li><div class="capo"><p class="testo">${numberOf.get(q.id)}. ${esc(q.question)}</p>${flagButton(q, 'f-' + esc(q.id))}</div>
        <ol>${q.options.map((o, i) => { const ok = list.answers && i === q.correct; return `<li class="${ok ? 'vera' : ''}">${ok ? icon('si') : `<span>${String.fromCharCode(97 + i)})</span>`}<span>${esc(o)}${ok ? '<span class="solo-lettori"> (risposta giusta)</span>' : ''}</span></li>`; }).join('')}</ol>${list.answers ? sourceNote(q) : ''}</li>`).join('')}</ul>
      ${items.length > list.shown ? `<p class="blocco no-stampa"><button class="btn" data-act="more" data-k="more">Mostra altre ${Math.min(30, items.length - list.shown)}</button></p>` : ''}`;
  }

  /* ---------- prova ---------- */
  async function start(items, mode, label) {
    if (!items.length) return say('Nessuna domanda', 'Con questi filtri non ci sono domande. Cambiali e riprova.');
    if (state.session && await ask('C’è già una prova in corso', `<p>${esc(state.session.label)}: se ne inizi un’altra, quella viene scartata.</p>`, [['', 'Annulla', 'piano'], ['ok', 'Inizia la nuova', 'pieno']]) !== 'ok') return;
    const now = Date.now();
    state.session = { ids: items.map(q => q.id), orders: items.map(L.optionOrder), answers: {}, position: 0, mode, label, start: now, end: now + 3600000, from: L.climb(bank, state.attempts).step };
    save();
    go('prova');
  }
  const byIdMap = () => new Map(bank.map(q => [q.id, q]));
  function sessionItems() {
    const s = state.session, m = byIdMap(), items = s.ids.map(id => m.get(id));
    return items.every(Boolean) ? items : null;
  }
  function clock() {
    const s = state.session;
    if (!s || !L.timed(s.mode)) return clearInterval(tick);
    const left = Math.max(0, Math.ceil((s.end - Date.now()) / 1000)), el = $('clock');
    if (el) {
      el.textContent = String(Math.floor(left / 60)).padStart(2, '0') + ':' + String(left % 60).padStart(2, '0');
      el.classList.toggle('poco', left <= 300);
    }
    if (!left) { if (box.open) box.close(''); finish(true); }
  }
  let cached = null;
  function quiz() {
    const s = state.session;
    if (!s) return go('inizio');
    if (cached?.s !== s) cached = { s, items: sessionItems() };
    const items = cached.items;
    if (!items) { state.session = null; save(); return go('inizio'); }
    const i = s.position, q = items[i], a = s.answers[i], trainer = s.mode === 'Trainer', show = trainer && a !== undefined;
    const given = Object.keys(s.answers).length, last = i === items.length - 1;
    main.innerHTML = `<div class="prova"><div class="prova-testa">
        <button class="icona" data-act="leave" data-k="leave" aria-label="Esci dalla prova">${icon('chiudi')}</button>
        <div><strong>${esc(s.label)}</strong><span class="quieto num">Domanda ${i + 1} di ${items.length}</span></div>
        ${L.timed(s.mode) ? '<span class="orologio num" id="clock" role="timer" aria-label="Tempo rimasto">60:00</span>' : trainer ? `<span class="quieto num">${items.filter((x, j) => s.answers[j] === x.correct).length} giuste su ${given}</span>` : `<span class="quieto num">${given} ${given === 1 ? 'data' : 'date'}</span>`}
        ${bar(100 * (i + 1) / items.length)}</div>
      <div class="domanda-testa"><span class="quieto">${esc(q.topic)}</span>${flagButton(q, 'flag')}</div>
      <h1 class="domanda ${q.question.length > 260 ? 'lunga' : ''}" tabindex="-1">${esc(q.question)}</h1>
      ${s.orders[i].map((o, n) => {
        const good = show && o === q.correct, bad = show && o === a && !good;
        return `<button class="risposta ${good ? 'giusta' : bad ? 'errata' : a === o ? 'scelta' : ''}" data-act="answer" data-i="${o}" data-k="r-${o}" ${show ? 'disabled' : ''} ${trainer ? '' : `aria-pressed="${a === o}"`}><b>${String.fromCharCode(65 + n)}</b><span>${esc(q.options[o])}</span>${good ? icon('si') : bad ? icon('chiudi') : ''}</button>`;
      }).join('')}
      ${show ? `<section class="esito" role="status"><h3 class="${a === q.correct ? 'bene' : 'male'}">${a === q.correct ? 'Risposta giusta' : 'Risposta sbagliata'}</h3>${a === q.correct ? '' : `<p><strong>Quella giusta:</strong> ${esc(q.options[q.correct])}</p>`}${sourceNote(q)}</section>` : ''}
      ${!trainer && a !== undefined ? '<button class="btn piano" data-act="clear" data-k="clear">Togli la risposta</button>' : ''}</div>
      <div class="prova-piede"><div><button class="btn" data-act="prev" data-k="prev" aria-label="Domanda precedente" ${i ? '' : 'disabled'}>${icon('indietro')}</button>
        <button class="btn" data-act="grid" data-k="grid">Tutte</button>
        ${last ? `<button class="btn pieno" data-act="finish" data-k="next">${trainer ? 'Termina' : 'Consegna'}</button>` : `<button class="btn ${show || !trainer ? 'pieno' : ''}" data-act="next" data-k="next">${trainer && !show ? 'Salta' : 'Avanti'}</button>`}</div></div>`;
    clearInterval(tick);
    if (L.timed(s.mode)) { tick = setInterval(clock, 500); clock(); }
  }
  // Ridisegna la stessa domanda senza perdere il punto in cui si trova chi usa la tastiera.
  function keep(draw) {
    const k = document.activeElement?.dataset?.k, y = scrollY;
    draw();
    scrollTo(0, y);
    const el = k && [...main.querySelectorAll('[data-k]')].find(x => x.dataset.k === k && !x.disabled);
    if (el) el.focus({ preventScroll: true });
    else if (k?.startsWith('r-')) main.querySelector('[data-k=next]')?.focus({ preventScroll: true });
  }
  function move(to) {
    const s = state.session;
    if (to < 0 || to >= s.ids.length) return;
    s.position = to; save(); quiz(); scrollTo(0, 0);
    main.querySelector('h1').focus({ preventScroll: true });
  }
  function answer(o) {
    const s = state.session, i = s.position, q = cached.items[i];
    if (s.mode === 'Trainer') {
      if (s.answers[i] !== undefined) return;
      record(q.id, o === q.correct);
    }
    s.answers[i] = o; save(); keep(quiz);
    if (s.mode === 'Trainer') main.querySelector('.esito').scrollIntoView({ block: 'nearest' });
  }
  async function grid() {
    const s = state.session, items = cached.items, trainer = s.mode === 'Trainer';
    const cells = items.map((q, j) => {
      const a = s.answers[j], done = a !== undefined, c = !done ? '' : trainer ? (a === q.correct ? 'si' : 'no') : 'data', f = state.flags.includes(q.id);
      return `<button data-v="${j}" class="num ${c} ${f ? 'segnata' : ''}" ${j === s.position ? 'aria-current="true"' : ''} aria-label="Domanda ${j + 1}, ${!done ? 'senza risposta' : c === 'si' ? 'giusta' : c === 'no' ? 'sbagliata' : 'risposta data'}${f ? ', segnata' : ''}">${j + 1}</button>`;
    }).join('');
    const v = await ask('Vai a una domanda', `<p>${many(items.length - Object.keys(s.answers).length, 'domanda senza', 'domande senza')} risposta.</p><div class="quadro">${cells}</div>`, [['', 'Chiudi', 'piano'], ['end', trainer ? 'Termina' : 'Consegna', 'pieno']]);
    if (state.session !== s) return;
    if (v === 'end') finish(); else if (v !== '') move(Number(v));
  }
  async function leave() {
    const s = state.session;
    const v = await ask('Vuoi uscire?', `<p>${L.timed(s.mode) ? 'Puoi riprendere dalla pagina iniziale, ma il tempo continua a scorrere.' : 'La ritrovi nella pagina iniziale, al punto in cui sei.'}</p>`, [['drop', 'Scarta', 'piano'], ['', 'Resta', ''], ['ok', 'Esci', 'pieno']]);
    if (!v || state.session !== s) return;
    if (v === 'drop') { state.session = null; save(); }
    clearInterval(tick);
    go('inizio');
  }
  async function finish(auto = false) {
    const s = state.session;
    if (!s) return;
    if (cached?.s !== s) cached = { s, items: sessionItems() };
    const items = cached.items, left = items.length - Object.keys(s.answers).length;
    if (!auto && left && await ask(s.mode === 'Trainer' ? 'Vuoi terminare?' : 'Consegni adesso?', `<p>${many(left, 'domanda è', 'domande sono')} ancora senza risposta.</p>`, [['', 'Continua a rispondere', ''], ['ok', s.mode === 'Trainer' ? 'Termina' : 'Consegna', 'pieno']]) !== 'ok') return;
    if (state.session !== s) return;
    clearInterval(tick);
    if (s.mode !== 'Trainer') items.forEach((q, i) => { if (s.answers[i] !== undefined) record(q.id, s.answers[i] === q.correct); });
    const r = L.grade(items, s.answers, s.mode);
    state.sessions.push({ date: new Date().toISOString(), mode: s.label, result: r.score });
    state.sessions = state.sessions.slice(-200);
    state.session = null;
    const stored = save();
    result = { ...r, s, items, auto, stored, minutes: Math.max(1, Math.round((Math.min(Date.now(), L.timed(s.mode) ? s.end : Infinity) - s.start) / 60000)), climbed: L.climb(bank, state.attempts).step - s.from };
    resultTab = r.wrong ? 'errate' : r.omitted ? 'omesse' : 'tutte';
    go('esito');
  }
  function outcome() {
    const r = result;
    if (!r) return go('inizio');
    const { s } = r, exam = L.timed(s.mode), pass = r.total >= 21, [big, small] = r.score.split('/');
    const tabs = [['errate', 'Sbagliate', r.wrong], ['omesse', 'Senza risposta', r.omitted], ['tutte', 'Tutte', r.items.length]];
    main.innerHTML = `<div class="prova">${heading(r.auto ? 'Tempo scaduto' : exam ? (pass ? 'Prova superata' : 'Prova non superata') : 'Ecco com’è andata')}
      <p class="quieto">${esc(s.label)}, ${many(r.minutes, 'minuto', 'minuti')}</p>
      <p class="voto num ${exam ? (pass ? 'bene' : 'male') : ''}">${big}<small>/${small}</small></p>
      ${exam ? `<p>${pass ? 'Hai raggiunto' : 'Non hai raggiunto'} la soglia di 21/30. ${s.mode === 'Esame' ? 'Risposta giusta +0,60, sbagliata −0,15, senza risposta 0. Le situazionali non tolgono punti.' : 'Risposta giusta +0,75, sbagliata −0,375, senza risposta 0.'}</p>` : ''}
      <p class="numeri" style="margin-top:14px"><span><b class="num bene">${r.right}</b>giuste</span><span><b class="num male">${r.wrong}</b>sbagliate</span><span><b class="num">${r.omitted}</b>senza risposta</span></p>
      ${r.climbed > 0 ? `<p style="margin-top:14px"><strong>${r.climbed === 1 ? 'Hai colorato un gradino' : `Hai colorato ${r.climbed} gradini`} della scala.</strong></p>` : ''}
      ${r.stored ? '' : '<p class="avviso blocco">Questo browser non salva i dati: esporta i progressi dalla pagina Progressi prima di chiudere.</p>'}
      <div class="fila blocco" style="margin-top:20px">${r.wrong ? '<button class="btn pieno" data-act="retry">Rifai quelle sbagliate</button>' : ''}<a class="btn" href="#materie">Altra esercitazione</a></div>
      ${s.mode === 'Esame' ? `<section class="blocco"><h2>Accertamenti a parte</h2><p>Inglese ${r.sub.inglese.right} su ${r.sub.inglese.n}, informatica ${r.sub.informatica.right} su ${r.sub.informatica.n}. Non contano nei 30 punti e il bando non indica una soglia di idoneità.</p></section>` : ''}
      ${Object.keys(r.topics).length > 1 ? `<section class="blocco"><h2>Per materia</h2><ul class="per-materia">${Object.entries(r.topics).sort((a, b) => a[1].right / a[1].n - b[1].right / b[1].n).map(([t, x]) => `<li><span>${esc(t)}</span><span class="num quieto">${x.right} su ${x.n}</span>${bar(100 * x.right / x.n)}</li>`).join('')}</ul></section>` : ''}
      <section class="blocco"><h2>Correzione</h2><div class="linguette" role="group" aria-label="Quali domande mostrare">${tabs.map(([v, t, n]) => `<button data-act="tab" data-v="${v}" data-k="t-${v}" aria-pressed="${resultTab === v}">${t} (${n})</button>`).join('')}</div>
      <ul class="quesiti">${r.items.map((q, i) => {
        const a = s.answers[i], ok = a === q.correct;
        if (resultTab === 'errate' && (ok || a === undefined) || resultTab === 'omesse' && a !== undefined) return '';
        return `<li><div class="capo"><p class="testo">${i + 1}. ${esc(q.question)}</p>${flagButton(q, 'f-' + esc(q.id))}</div><ol>${a !== undefined && !ok ? `<li class="tua">${icon('chiudi')}<span>${esc(q.options[a])}<span class="solo-lettori"> (la tua risposta)</span></span></li>` : ''}<li class="vera">${icon('si')}<span>${esc(q.options[q.correct])}<span class="solo-lettori"> (risposta giusta)</span></span></li></ol>${a === undefined ? '<p class="quieto">Non hai risposto.</p>' : ''}${sourceNote(q)}</li>`;
      }).join('') || '<li class="quieto">Nessuna domanda qui.</li>'}</ul></section></div>`;
  }

  /* ---------- progressi ---------- */
  function progress() {
    const a = Object.values(state.attempts), tot = a.reduce((s, x) => s + x.total, 0), ok = a.reduce((s, x) => s + x.correct, 0), c = L.climb(bank, state.attempts);
    const started = topics.map(t => { const items = bank.filter(q => q.topic === t), x = items.map(q => state.attempts[q.id]).filter(Boolean); return { t, seen: x.length, n: items.length, tot: x.reduce((s, y) => s + y.total, 0), ok: x.reduce((s, y) => s + y.correct, 0) }; }).filter(x => x.seen).sort((p, q) => p.ok / p.tot - q.ok / q.tot);
    main.innerHTML = `${heading('I tuoi progressi')}
      ${tot ? `<p class="numeri" style="margin-top:14px"><span><b class="num">${nf(seen(bank))}</b>quesiti affrontati su ${nf(bank.length)}</span><span><b class="num">${Math.round(100 * ok / tot)}%</b>risposte giuste</span><span><b class="num">${nf(errorsOf(bank).length)}</b>da ripassare</span><span><b class="num">${c.step}</b>gradini su ${L.STEPS}</span></p>
      <section class="blocco"><h2>Dalla materia più debole</h2><ul class="per-materia">${started.map(x => `<li><a href="#materia-${L.slug(x.t)}">${esc(x.t)}</a><span class="num quieto">${Math.round(100 * x.ok / x.tot)}% giuste, ${x.seen} di ${x.n} viste</span>${bar(100 * x.ok / x.tot)}</li>`).join('')}</ul></section>`
      : '<p>Rispondi alle prime domande: qui vedrai le materie più deboli e l’elenco delle prove.</p><p class="blocco"><button class="btn pieno" data-act="quick">Inizia con 15 domande</button></p>'}
      ${state.sessions.length ? `<section class="blocco"><h2>Ultime prove</h2><ul class="storia">${state.sessions.slice(-12).reverse().map(x => `<li><span>${esc(x.mode)}<br><span class="quieto">${esc(new Date(x.date).toLocaleString('it-IT', { dateStyle: 'medium', timeStyle: 'short' }))}</span></span><strong class="num">${esc(x.result)}</strong></li>`).join('')}</ul></section>` : ''}
      <section class="blocco"><h2>Copia di sicurezza</h2><p>I progressi restano solo in questo browser. Esportali per non perderli o per portarli su un altro dispositivo.</p>
      <div class="fila" style="margin-top:14px"><button class="btn" data-act="backup">Esporta progressi</button><button class="btn" data-act="restore">Importa progressi</button><button class="btn piano" data-act="reset" ${tot || state.sessions.length ? '' : 'disabled'}>Azzera progressi</button></div>
      <input id="progress-file" type="file" accept=".json,application/json" hidden></section>`;
  }
  async function download(name, data) {
    const text = JSON.stringify(data);
    if (HOSTED) {
      const d = await window.claude.use('downloads').catch(() => null);
      if (d) { try { await d.save({ filename: name, data: text }); return; } catch { /* si passa alla copia */ } }
      if (text.length > 1e6) return say('Download non disponibile', 'Da questa pagina non si può scaricare la banca dati intera.');
      const v = await ask('Copia i dati', `<p>Copia il testo e salvalo in un file chiamato ${esc(name)}.</p><textarea id="copy" readonly aria-label="Dati da copiare">${esc(text)}</textarea>`, [['', 'Chiudi', 'piano'], ['copy', 'Copia', 'pieno']]);
      if (v === 'copy') navigator.clipboard.writeText(text).catch(() => say('Copia non riuscita', 'Seleziona il testo a mano e copialo.'));
      return;
    }
    const u = URL.createObjectURL(new Blob([text], { type: 'application/json' })), a = document.createElement('a');
    a.href = u; a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(u), 5000);
  }

  /* ---------- fonti ---------- */
  function origins() {
    const m = new Map();
    bank.forEach(q => { const k = [q.entity, q.year, q.sourceUrl, L.profile(q)].join('|'), v = m.get(k) || { q, n: 0 }; v.n++; m.set(k, v); });
    const rowsOf = [...m.values()].sort((a, b) => b.n - a.n);
    const off = bank.filter(q => q.kind === 'official').length;
    main.innerHTML = `${heading('Fonti e banca dati')}
      <p>${nf(bank.length)} quesiti: ${nf(off)} da fonti ufficiali storiche e ${nf(bank.length - off)} adattati o di esercitazione. ${nf(bank.filter(q => L.profile(q) === 'affine').length)} vengono da profili affini (Agente o Istruttore).</p>
      <p class="avviso" style="margin-top:14px">Le fonti documentano prove già svolte: non garantiscono che ogni risposta sia ancora aggiornata.</p>
      <section class="blocco"><h2>Da dove vengono i quesiti</h2><ul class="quesiti">${rowsOf.map(({ q, n }) => `<li>${sourceLink({ ...q, sourceLabel: (q.sourceLabel || '').split(' • ')[0] })}<p class="quieto">${many(n, 'quesito', 'quesiti')}. ${esc(kindText(q))}. ${esc(profileText(q))}.</p></li>`).join('')}</ul></section>
      <section class="blocco"><details class="altro"><summary>Inventario della ricerca (${sources.length} procedure censite)</summary><ul class="quesiti">${sources.map(x => `<li>${safeUrl(x.sourceUrl || x.url) ? `<a href="${esc(safeUrl(x.sourceUrl || x.url))}" target="_blank" rel="noopener noreferrer">${esc(x.entity || 'Fonte')} ${esc(x.year)}</a>` : `${esc(x.entity || 'Fonte')} ${esc(x.year)}`}<p class="quieto">${esc(x.status || x.notes)}</p></li>`).join('')}</ul></details></section>
      <section class="blocco"><h2>Aggiungi quesiti</h2><p>Importa un file JSON con lo stesso formato della banca dati. Le aggiunte restano solo in questo browser.</p><div class="fila" style="margin-top:14px"><button class="btn" data-act="import">Importa quesiti</button><button class="btn" data-act="export">Scarica la banca dati</button></div>
      <input id="bank-file" type="file" accept=".json,application/json" hidden>
      <p class="quieto" style="margin-top:18px">I quesiti pubblicati su InPA sono riusati con attribuzione, secondo le <a href="https://www.inpa.gov.it/note-legali-app/" target="_blank" rel="noopener noreferrer">note legali del portale</a>.</p></section>`;
  }
  function indexBank() {
    topics = [...new Set(bank.map(q => q.topic))].sort((a, b) => a.localeCompare(b, 'it'));
    const count = {};
    numberOf = new Map(bank.map(q => [q.id, count[q.topic] = (count[q.topic] || 0) + 1]));
  }

  /* ---------- percorso ---------- */
  const MENU = [['inizio', 'casa', 'Inizio'], ['materie', 'libro', 'Materie'], ['progressi', 'grafico', 'Progressi'], ['fonti', 'fonti', 'Fonti']];
  const go = h => { if (location.hash.slice(1) === h) route(); else location.hash = h; };
  function route() {
    const h = location.hash.slice(1) || 'inizio', [, kind, name] = h.match(/^(materia|elenco)-(.+)$/) || [];
    clearInterval(tick);
    if (box.open) box.close('');
    document.body.classList.toggle('in-prova', h === 'prova' && !!state.session);
    const here = kind ? 'materie' : h;
    document.querySelector('.menu').innerHTML = MENU.map(([id, i, t]) => `<a href="#${id}" ${here === id ? 'aria-current="page"' : ''}>${icon(i)}${t}</a>`).join('');
    // Una prova a tempo scaduta mentre l'app era chiusa si consegna da sola.
    const s = state.session;
    if (s && L.timed(s.mode) && Date.now() >= s.end) { if (sessionItems()) return finish(true); state.session = null; save(); }
    if (kind === 'materia') subject(name);
    else if (kind === 'elenco') catalogue(name);
    else ({ inizio: home, materie: subjects, progressi: progress, fonti: origins, prova: quiz, esito: outcome }[h] || home)();
    scrollTo(0, 0);
    main.querySelector('h1')?.focus({ preventScroll: true });
  }

  const ACTIONS = {
    quick() {
      // Prima i quesiti mai visti; finiti quelli, gli errori; poi tutto.
      const fresh = L.filter(bank, { status: 'nuovi' }, state), pool = fresh.length ? fresh : errorsOf(bank).length ? errorsOf(bank) : bank;
      start(L.pick(pool, 15, 'casuale'), 'Trainer', 'Trainer, 15 domande miste');
    },
    exam: () => start(L.buildExam(bank), 'Esame', 'Prova scritta'),
    'exam-focus': () => start(L.buildExam(bank.filter(q => L.profile(q) === 'funzionario')), 'Esame', 'Prova scritta, solo Funzionario'),
    pre: () => start(L.buildPre(bank), 'Preselettiva', 'Preselettiva'),
    errors: () => start(L.shuffle(errorsOf(bank)), 'Trainer', 'Ripasso degli errori'),
    flags: () => start(L.shuffle(flagged()), 'Trainer', 'Quesiti segnati'),
    retry: () => start(L.shuffle(result.items.filter((q, i) => result.s.answers[i] !== undefined && result.s.answers[i] !== q.correct)), 'Trainer', 'Domande sbagliate'),
    start: b => start(L.pick(selection(b.dataset.topic), Number(b.dataset.n), prefs.order, prefs.from), b.dataset.mode, `${b.dataset.mode}, ${b.dataset.topic || 'tutte le materie'}`),
    order(b) { setPref('order', b.dataset.v); },
    'clear-filters'() { Object.assign(prefs, { status: '', profile: '', kind: '', year: '' }); setPref('from', 1); },
    'toggle-answers'() { list.answers = !list.answers; keep(() => catalogue(list.name)); },
    more() { list.shown += 30; keep(rows); },
    print() { const n = list.shown; list.shown = Infinity; rows(); window.print(); list.shown = n; rows(); },
    flag(b) {
      const id = b.dataset.id, i = state.flags.indexOf(id);
      if (i < 0) state.flags.push(id); else state.flags.splice(i, 1);
      save(); b.setAttribute('aria-pressed', i < 0);
    },
    answer: b => answer(Number(b.dataset.i)),
    clear() { delete state.session.answers[state.session.position]; save(); keep(quiz); },
    prev: () => move(state.session.position - 1), next: () => move(state.session.position + 1),
    grid, leave, finish: () => finish(),
    tab(b) { resultTab = b.dataset.v; keep(outcome); },
    backup: () => download('progressi-vigilanza.json', { attempts: state.attempts, sessions: state.sessions, flags: state.flags }),
    restore: () => $('progress-file').click(),
    async reset() {
      if (await ask('Azzerare i progressi?', '<p>Cancelli risposte, prove e quesiti segnati. Non si può annullare: se vuoi una copia, esporta prima.</p>', [['', 'Annulla', ''], ['ok', 'Azzera', 'pieno']]) !== 'ok') return;
      Object.assign(state, { attempts: {}, sessions: [], flags: [], session: null }); save(); route();
    },
    import: () => $('bank-file').click(),
    export: () => download('banca-dati-vigilanza.json', bank),
  };
  function setPref(k, v) { prefs[k] = v; state.prefs = { ...prefs }; save(); const h = location.hash.slice(1); keep(() => subject(h.replace(/^materia-/, ''))); }

  document.addEventListener('click', e => {
    const b = e.target.closest('[data-act]');
    if (b && !b.disabled) ACTIONS[b.dataset.act](b);
  });
  document.addEventListener('input', e => {
    if (e.target.id === 'search') { list.text = e.target.value; list.shown = 30; rows(); }
    if (e.target.id === 'from') { prefs.from = Math.max(1, Math.floor(Number(e.target.value)) || 1); state.prefs = { ...prefs }; save(); }
  });
  document.addEventListener('change', async e => {
    const t = e.target;
    if (t.dataset.pref) { const id = t.id; setPref(t.dataset.pref, t.value); $(id)?.focus({ preventScroll: true }); }
    if (t.id === 'list-status') { list.status = t.value; list.shown = 30; rows(); }
    if (t.id === 'progress-file' && t.files[0]) {
      try {
        const x = readProgress(await t.files[0].text());
        if (await ask('Sostituire i progressi?', '<p>Quelli del file prendono il posto di quelli salvati qui.</p>', [['', 'Annulla', ''], ['ok', 'Sostituisci', 'pieno']]) === 'ok') { Object.assign(state, x); save(); route(); }
      } catch (err) { say('Importazione non riuscita', err instanceof SyntaxError ? 'Il file non è un JSON valido.' : err.message); }
      t.value = '';
    }
    if (t.id === 'bank-file' && t.files[0]) {
      try {
        const add = L.validate(JSON.parse(await t.files[0].text()));
        if (!add.length) throw Error('Nel file non c’è nessun quesito valido.');
        state.bank = L.combine(state.bank, add); bank = L.combine(bank, add); indexBank();
        const ok = save(); origins();
        say('Quesiti aggiunti', many(add.length, 'quesito importato', 'quesiti importati') + '.' + (ok ? '' : ' La memoria del browser è piena: valgono solo finché non chiudi la pagina.'));
      } catch (err) { say('Importazione non riuscita', err instanceof SyntaxError ? 'Il file non è un JSON valido.' : err.message); }
      t.value = '';
    }
  });
  document.addEventListener('keydown', e => {
    if (location.hash !== '#prova' || !state.session || box.open || e.ctrlKey || e.metaKey || e.altKey) return;
    const n = 'abcdefgh'.indexOf(e.key.toLowerCase()), d = n >= 0 && e.key.length === 1 ? n : /^[1-8]$/.test(e.key) ? e.key - 1 : -1;
    const o = state.session.orders[state.session.position][d];
    if (o !== undefined) answer(o);
    else if (e.key === 'ArrowRight') move(state.session.position + 1);
    else if (e.key === 'ArrowLeft') move(state.session.position - 1);
  });
  addEventListener('hashchange', route);

  (async () => {
    const get = u => fetch(u).then(r => { if (!r.ok) throw Error(r.status); return r.json(); });
    try {
      const [q, f] = window.DATI ? [window.DATI.quesiti, window.DATI.fonti] : await Promise.all([get('data/quesiti.json'), get('data/fonti.json')]);
      sources = f; bank = L.combine(L.validate(q), L.validate(Array.isArray(state.bank) ? state.bank : []));
      indexBank(); route();
    } catch {
      main.innerHTML = '<h1>La banca dati non si apre</h1><p>Controlla la connessione e ricarica la pagina.</p>';
    }
    if ('serviceWorker' in navigator && !HOSTED && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
  })();
})();
