// =================================================================
// PUNTOS DE BRIDOKU Y CUENTA DE LA WEB DE LA BODA
//
// Cada caso resuelto sin ayuda (sin pistas ni revisiones) da puntos según su dificultad.
// Los casos resueltos con ayuda cuentan como victoria asistida y no dan puntos.
//
// Cuando el juego se abre dentro de la web de la boda (mariaysabas.es/bridoku/), carga el
// /auth.js de la web para saber quién ha iniciado sesión y guardar sus puntos en su cuenta.
// En cualquier otro sitio (Netlify, local) los puntos solo se cuentan en este dispositivo.
// =================================================================

export const POINTS = { facil: 100, normal: 250, dificil: 500, experto: 1000 };

// Puntos de un caso resuelto (registro de stats.solved): 0 si se usó ayuda.
export function casePoints(rec) {
  if (!rec || rec.hints || rec.checks) return 0;
  return POINTS[rec.diff] || 0;
}

// id local "experto:D2026-12-18" → clave de la cuenta "2026-12-18_experto"
const ID_RE = /^(facil|normal|dificil|experto):D(\d{4}-\d\d-\d\d)$/;
function accountKey(id) {
  const m = ID_RE.exec(id);
  return m ? `${m[2]}_${m[1]}` : null;
}

// Casos con puntos, en el formato que guarda la cuenta: { "2026-12-18_experto": 1000, ... }
export function pointCases(stats) {
  const out = {};
  for (const [id, rec] of Object.entries(stats.solved || {})) {
    const k = accountKey(id), p = casePoints(rec);
    if (k && p) out[k] = p;
  }
  return out;
}
export function totalPoints(stats) {
  return Object.values(pointCases(stats)).reduce((a, b) => a + b, 0);
}

// ---------------------------------------------------------- cuenta
// state: 'off' (fuera de la web de la boda), 'loading', 'anon' (sin sesión),
// 'unverified', 'noprofile', 'pending' (cuenta sin aprobar), 'ready' (los puntos se guardan),
// 'old' (la web aún no tiene la función de Bridoku), 'error'.
export const account = { state: 'off', username: '', saved: null, lastError: null };
let site = null;
const listeners = new Set();
export function onAccount(cb) { listeners.add(cb); }
function emit() { listeners.forEach((cb) => { try { cb(account); } catch (e) { console.error(e); } }); }

export function onWeddingSite() {
  return typeof location !== 'undefined' && /^\/bridoku(\/|$)/.test(location.pathname) && location.protocol.startsWith('http');
}

let getStats = () => ({ solved: {} });
export function initAccount(statsGetter) {
  getStats = statsGetter;
  if (!onWeddingSite()) return;
  account.state = 'loading'; emit();
  import('/auth.js').then((m) => {
    site = m;
    if (!m.configured) { account.state = 'off'; emit(); return; }
    m.onSession((s) => {
      account.username = s.profile?.username || '';
      if (!s.user) account.state = 'anon';
      else if (s.needsVerification) account.state = 'unverified';
      else if (s.needsProfile) account.state = 'noprofile';
      else if (!s.approved) account.state = 'pending';
      else if (typeof m.syncBridokuCases !== 'function') account.state = 'old';
      else account.state = 'ready';
      emit();
      if (account.state === 'ready') syncScores();
    });
  }).catch((e) => { console.warn('Sin cuenta de la boda', e); account.state = 'off'; emit(); });
}

// Sube a la cuenta los casos con puntos que aún no estén guardados (no duplica nunca:
// la cuenta guarda cada caso una sola vez). Devuelve los casos nuevos guardados.
export async function syncScores() {
  if (account.state !== 'ready' || !site) return 0;
  const cases = pointCases(getStats());
  try {
    const r = await site.syncBridokuCases(cases);
    account.saved = r.total ?? account.saved;
    account.lastError = null;
    emit();
    return r.added || 0;
  } catch (e) {
    console.error('No se pudieron guardar los puntos', e);
    account.lastError = e?.code || 'error';
    emit();
    return -1;
  }
}
