// Dati salvati nel browser. La chiave e il formato sono quelli della prima versione.
(() => {
  const KEY = 'vigilanza-v1';
  const empty = () => ({ attempts: {}, sessions: [], bank: [], flags: [], session: null, prefs: {} });
  let state = empty();
  try { state = { ...empty(), ...JSON.parse(localStorage.getItem(KEY)) }; } catch { /* memoria vuota o bloccata */ }
  if (!Array.isArray(state.flags)) state.flags = [];
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); return true; } catch { return false; } };
  function record(id, ok) {
    const a = state.attempts[id] || { total: 0, correct: 0 };
    a.total++;
    if (ok) a.correct++;
    a.lastCorrect = ok;
    state.attempts[id] = a;
  }
  function readProgress(text) {
    const x = JSON.parse(text);
    const good = x && x.attempts && typeof x.attempts === 'object' && Array.isArray(x.sessions)
      && Object.values(x.attempts).every(a => a && Number.isFinite(a.total) && Number.isFinite(a.correct));
    if (!good) throw Error('Non è un file di progressi di questa app.');
    return { attempts: x.attempts, sessions: x.sessions, flags: Array.isArray(x.flags) ? x.flags.map(String) : [] };
  }
  globalThis.Store = { state, save, record, readProgress };
})();
