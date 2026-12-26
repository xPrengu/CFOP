// Learning logic: storage, mastery, smart practice, explanations, recognition questions. No DOM here.
const Logic = (() => {
  const E = (typeof Engine !== 'undefined') ? Engine : require('./engine.js');
  const RAW = (typeof F2L_CASES !== 'undefined') ? F2L_CASES : require('./cases.js');
  // ---------- case database (re-verified on load) ----------
  const CASES = RAW.map(c => {
    const out = Object.assign({}, c);
    try { out.verified = E.isGoal(E.applySeq(c.start, c.alg)) && E.targetSlot(c.start) === c.slot;
      out.algs = [{ name: 'Reference', moves: c.alg, ref: true }].concat((c.algs || []).filter(a => E.isGoal(E.applySeq(c.start, a.moves)))); }
    catch (e) { out.verified = false; out.algs = []; }
    out.moves = c.alg.length;
    return out; });
  const byId = id => CASES.find(c => c.id === id);
  const verifiedCases = () => CASES.filter(c => c.verified);
  const CATEGORIES = { A: 'Finding and preparing a pair', B: 'Setting up the pair', C: 'Inserting the pair' };

  // ---------- storage ----------
  const KEY = 'f2l-trainer.v1';
  const DEFAULTS = { v: 1, settings: { speed: 'normal', view: 'focus', sound: false, timer: false, difficulty: 'All', hints: true,
      mastery: { successes: 3, noHint: 3, accuracy: 0, window: 5 }, livePreview: true, turnMin: 30, guideSeen: false, unlockAll: false, levelsV2: true }, attempts: [], recog: [], seen: {}, cards: {} };
  let mem = null; const store = (() => { try { const t = '__t'; localStorage.setItem(t, t); localStorage.removeItem(t); return localStorage; } catch (e) { return null; } })();
  function load() { if (mem) return mem; let d = null;
    try { d = JSON.parse(store && store.getItem(KEY)); } catch (e) { d = null; }
    mem = Object.assign({}, JSON.parse(JSON.stringify(DEFAULTS)), d || {});
    mem.settings = Object.assign({}, DEFAULTS.settings, mem.settings || {}); mem.settings.mastery = Object.assign({}, DEFAULTS.settings.mastery, mem.settings.mastery || {});
    // levels update: the old default mastery rule (3 solves, 2 without hints, 80%) becomes "3 solves without hints"; custom rules are kept
    if (!mem.settings.levelsV2) { const m = mem.settings.mastery; if (m.successes === 3 && m.noHint === 2 && m.accuracy === 80 && m.window === 5) mem.settings.mastery = Object.assign({}, DEFAULTS.settings.mastery); mem.settings.levelsV2 = true; }
    return mem; }
  function save() { try { store && store.setItem(KEY, JSON.stringify(mem)); } catch (e) { /* storage full or blocked: keep in memory */ } }
  const db = () => load();
  const settings = () => load().settings;
  function addAttempt(a) { const d = load(); d.attempts.push(a); save(); }
  function markSeen(id) { const d = load(); if (!d.seen[id]) { d.seen[id] = Date.now(); save(); } }
  function addRecog(r) { const d = load(); d.recog.push(r); save(); }
  function resetAll() { mem = JSON.parse(JSON.stringify(DEFAULTS)); save(); }
  function exportJSON() { return JSON.stringify(load(), null, 2); }

  // ---------- self-rating cards (Anki style) ----------
  const STEPS_DAYS = [1, 3, 7, 14, 30], AGAIN_MS = 10 * 60 * 1000;
  const cardOf = id => load().cards[id] || null;
  // ctx = { hints, revealed, failed }: a solve that needed hints or earlier misses comes back sooner and does not lengthen the gap
  function nextDue(id, r, ctx) { ctx = ctx || {}; const c = cardOf(id), reps = c ? c.reps : 0;
    if (r !== 'mastered') return { ms: AGAIN_MS, reps: 0 };
    const base = STEPS_DAYS[Math.min(reps, STEPS_DAYS.length - 1)] * 864e5;
    if (ctx.revealed) return { ms: AGAIN_MS * 6, reps: 0, short: 'You revealed the solution' };
    if (ctx.hints > 0 || ctx.failed > 0) return { ms: Math.min(base, 12 * 36e5), reps, short: ctx.hints > 0 ? 'Sooner because you used hints' : 'Sooner because of earlier misses' };
    return { ms: base, reps: reps + 1 }; }
  function intervalLabel(ms) { const m = Math.round(ms / 6e4); if (m < 60) return m + ' min'; const h = Math.round(ms / 36e5); if (h < 24) return h + ' hour' + (h > 1 ? 's' : ''); const d = Math.round(ms / 864e5); return d <= 1 ? '1 day' : d + ' days'; }
  function rateCard(id, r, ctx) { const n = nextDue(id, r, ctx), d = load(); d.cards[id] = { rating: r, reps: n.reps, ts: Date.now(), due: Date.now() + n.ms }; save(); return d.cards[id]; }
  const isDue = id => { const c = cardOf(id); return !!c && c.due <= Date.now(); };
  const dueCases = () => verifiedCases().filter(c => isDue(c.id));

  // ---------- statistics ----------
  const attemptsFor = id => load().attempts.filter(a => a.caseId === id);
  function caseStats(id) {
    const at = attemptsFor(id), m = settings().mastery;
    const ok = at.filter(a => a.success), win = at.slice(-m.window);
    const timed = ok.filter(a => a.time != null).map(a => a.time);
    const s = { attempts: at.length, successes: ok.length, failures: at.length - ok.length,
      noHintSuccesses: ok.filter(a => !a.hints && !a.revealed).length,
      accuracy: at.length ? ok.length / at.length : null,
      recentAccuracy: win.length ? win.filter(a => a.success).length / win.length : null,
      hints: at.reduce((n, a) => n + (a.hints || 0), 0),
      avgTime: timed.length ? timed.reduce((a, b) => a + b, 0) / timed.length : null,
      bestTime: timed.length ? Math.min(...timed) : null,
      last: at.length ? at[at.length - 1].ts : (load().seen[id] || null) };
    s.mastery = masteryOf(s, id); return s; }
  function masteryOf(s, id) { const m = settings().mastery;
    if (s.successes >= m.successes && s.noHintSuccesses >= m.noHint && (s.recentAccuracy || 0) * 100 >= m.accuracy) return 'Mastered';
    if (s.successes >= 1) return 'Practicing';
    if (s.attempts > 0 || load().seen[id]) return 'Learning';
    return 'Not Started'; }
  const masteryStatus = id => caseStats(id).mastery;
  // ---------- levels ----------
  const LEVELS = [
    { n: 1, name: 'Fundamentals', blurb: 'Basic inserts and simple pairing. Both pieces are on top and the moves are short and intuitive.' },
    { n: 2, name: 'Pair Formation', blurb: 'Connected and separated pairs on top, in different orientations, joined before they go in.' },
    { n: 3, name: 'Trapped Pieces', blurb: 'One piece is already inside the slot. Extract it, pair up, and put it back.' },
    { n: 4, name: 'Advanced Recovery', blurb: 'Both pieces in the slot, and long or awkward pair formations.' },
    { n: 5, name: 'F2L Mastery', blurb: 'All 41 standard cases mixed together, with random, weak-case and timed practice.' }];
  const needPct = 0.8;
  const coreCases = () => verifiedCases().filter(c => c.core);
  const isMasteredCase = id => caseStats(id).mastery === 'Mastered';
  // gating cases of a level: the 41 standard cases whose home level it is (level 5 = all 41)
  const levelCases = n => n >= 5 ? coreCases() : coreCases().filter(c => c.level === n);
  const levelExtras = n => verifiedCases().filter(c => !c.core && (n >= 5 ? false : c.level === n));
  function levelProgress(n) { const cs = levelCases(n), done = cs.filter(c => isMasteredCase(c.id)).length, need = Math.ceil(cs.length * needPct - 1e-9);
    return { n, total: cs.length, mastered: done, need, pct: cs.length ? done / cs.length : 0, complete: cs.length > 0 && done >= need }; }
  const levelUnlocked = n => n <= 1 || settings().unlockAll || levelProgress(n - 1).complete;
  const caseUnlocked = c => levelUnlocked(Math.min(4, c.level || 1));
  const unlockedCases = () => verifiedCases().filter(caseUnlocked);
  // the level the learner is working on: the highest unlocked level that is not complete yet
  function currentLevel() { for (let n = 1; n <= 4; n++) if (!levelProgress(n).complete) return n; return 5; }
  function recentPerformance(n = 10) { const at = load().attempts.slice(-n); return { n: at.length, ok: at.filter(a => a.success).length, noHint: at.filter(a => a.success && !a.hints && !a.revealed).length }; }
  function weakestCases(k = 5) { return verifiedCases().map(c => ({ c, s: caseStats(c.id) })).filter(x => x.s.attempts >= 1 && x.s.mastery !== 'Mastered')
      .map(x => ({ ...x, score: (x.s.accuracy ?? 1) - Math.min(.4, x.s.hints / (x.s.attempts * 6)) })).sort((a, b) => a.score - b.score).slice(0, k); }
  function summary() { const d = load(), cs = verifiedCases().map(c => ({ c, s: caseStats(c.id) }));
    const att = d.attempts, ok = att.filter(a => a.success), times = ok.filter(a => a.time != null).map(a => a.time);
    const rc = d.recog, rok = rc.filter(r => r.correct);
    const core = cs.filter(x => x.c.core), mastered = core.filter(x => x.s.mastery === 'Mastered').length;
    return { attempts: att.length, successes: ok.length, failures: att.length - ok.length, accuracy: att.length ? ok.length / att.length : null,
      avgTime: times.length ? times.reduce((a, b) => a + b, 0) / times.length : null, bestTime: times.length ? Math.min(...times) : null,
      hints: att.reduce((n, a) => n + (a.hints || 0), 0), mastered, total: core.length, completion: core.length ? mastered / core.length : 0,
      practicing: cs.filter(x => ['Learning', 'Practicing'].includes(x.s.mastery)).length,
      weak: cs.filter(x => isWeak(x.s)).map(x => x.c),
      firstTry: firstTry(att), okNoHint: ok.filter(a => !a.hints && !a.revealed).length, okHint: ok.filter(a => a.hints || a.revealed).length, due: dueCases().length,
      level: currentLevel(), coreMastered: coreCases().filter(c => isMasteredCase(c.id)).length, coreTotal: coreCases().length, recent: recentPerformance(10), weakest: weakestCases(5), recogTotal: rc.length, recogAccuracy: rc.length ? rok.length / rc.length : null, streak: streak() }; }
  function firstTry(att) { const seen = new Set(); let n = 0, k = 0;
    for (const a of att) { const key = a.session || ('t' + a.ts); if (seen.has(key)) continue; seen.add(key); n++; if (a.success) k++; } return { n, ok: k }; }
  const isWeak = s => s.attempts >= 2 && ((s.accuracy !== null && s.accuracy < 0.7) || (s.attempts >= 3 && s.hints / s.attempts >= 1.5));
  const dayKey = t => { const d = new Date(t); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };
  function streak() { const days = new Set(load().attempts.concat(load().recog).map(a => dayKey(a.ts))); let n = 0, t = Date.now();
    if (!days.has(dayKey(t))) t -= 864e5; while (days.has(dayKey(t))) { n++; t -= 864e5; } return n; }
  // rolling accuracy series for the chart
  function history() { const at = load().attempts, out = [];
    for (let i = 0; i < at.length; i++) { const w = at.slice(Math.max(0, i - 4), i + 1); out.push({ i: i + 1, acc: w.filter(a => a.success).length / w.length, ts: at[i].ts }); } return out; }
  function achievements() { const d = load(), s = summary(), out = [];
    if (s.successes >= 1) out.push('First case solved');
    if (d.attempts.some(a => a.success && !a.hints && !a.revealed)) out.push('Solved a case with no hints');
    if (s.mastered >= 1) out.push(s.mastered + ' case' + (s.mastered > 1 ? 's' : '') + ' mastered');
    if (s.streak >= 2) out.push(s.streak + '-day practice streak');
    if (d.recog.length >= 10) out.push('10 recognition questions answered');
    if (d.attempts.some(a => a.timed && a.success)) out.push('First timed challenge completed');
    return out.slice(-5).reverse(); }

  // ---------- mistake analysis ----------
  function mistakeReport() { const d = load(), cs = verifiedCases().map(c => ({ c, s: caseStats(c.id) })).filter(x => x.s.attempts > 0);
    const fails = cs.filter(x => x.s.failures > 0);
    const confusions = {}; // U vs U' style mix-ups
    d.attempts.filter(a => !a.success && a.firstWrong != null).forEach(a => { const got = a.submitted[a.firstWrong], exp = a.expected[a.firstWrong];
      if (got && exp && got[0] === exp[0]) { const k = [exp, got].sort().join(' / '); confusions[k] = (confusions[k] || 0) + 1; } });
    const patterns = Object.entries(confusions).sort((a, b) => b[1] - a[1]).map(([k, n]) => ({ pair: k, n }));
    return { frequent: fails.slice().sort((a, b) => b.s.failures - a.s.failures).slice(0, 5),
      lowAcc: fails.slice().sort((a, b) => a.s.accuracy - b.s.accuracy).slice(0, 5),
      slow: cs.filter(x => x.s.avgTime).sort((a, b) => b.s.avgTime - a.s.avgTime).slice(0, 5),
      hinted: cs.filter(x => x.s.hints > 0).sort((a, b) => b.s.hints - a.s.hints).slice(0, 5),
      recent: d.attempts.filter(a => !a.success).slice(-5).reverse().map(a => ({ a, c: byId(a.caseId) })).filter(x => x.c),
      patterns, any: d.attempts.length > 0 }; }

  // ---------- smart practice ----------
  const INTERVAL_H = { 'Not Started': 0, Learning: 0, Practicing: 24, Mastered: 24 * 4 };
  function recommend(rand = Math.random, poolIn) {
    const pool = poolIn || unlockedCases(), now = Date.now(), cl = Math.min(4, currentLevel()); const scored = pool.map(c => { const s = caseStats(c.id); let score = 0, why = '';
      const reasons = [];
      if (s.attempts === 0 && !load().seen[c.id]) { score = 1 + (c.difficulty === 'Beginner' ? 1.2 : c.difficulty === 'Intermediate' ? .5 : 0); reasons.push([score, 'New case: a good next one to meet (' + c.difficulty.toLowerCase() + ')']); }
      else if (s.attempts === 0) { score = 6; reasons.push([6, 'You looked at this case but have not practised it yet. Reviewing soon helps it stick']); }
      else { const acc = s.recentAccuracy; const miss = (1 - acc) * 5; if (miss > 0) reasons.push([miss, 'Recommended because your accuracy for this case is ' + Math.round(acc * 100) + '%']);
        const hint = Math.min(3, s.hints / s.attempts) * 1.2; if (hint > .6) reasons.push([hint, 'Recommended because you used hints on this case ' + s.hints + ' time' + (s.hints > 1 ? 's' : '')]);
        const slow = s.avgTime ? Math.min(2, Math.max(0, (s.avgTime - 20000) / 20000)) : 0; if (slow > .3) reasons.push([slow * 1.5, 'It takes you about ' + Math.round(s.avgTime / 1000) + ' seconds on average']);
        const since = (now - s.last) / 36e5, due = since / Math.max(1, INTERVAL_H[s.mastery] || 1); const overdue = s.mastery === 'Learning' ? 3 : Math.min(3, due) * 1.6;
        if (overdue > 1.3) reasons.push([overdue, s.mastery === 'Mastered' ? 'Mastered earlier, but it has been a while. A quick refresh prevents forgetting' : s.mastery === 'Learning' ? 'You are still learning this case. Reviewing it soon fixes it in memory' : 'Due for review: you have not practised it recently']);
        if (s.mastery === 'Mastered') score -= 2.5;
        score += miss + hint + slow * 1.5 + (overdue > 1.3 ? overdue : 0);
        if (!reasons.length) reasons.push([0, 'A steady refresh of a case you know well']); }
      const card = cardOf(c.id);
      if (card) { if (card.due <= now) { score += card.rating === 'again' ? 5 : 3.5; reasons.push([card.rating === 'again' ? 5 : 3.5, card.rating === 'again' ? 'You rated this case "not confident" and it is due again' : 'Your review for this case is due']); }
        else if (card.rating === 'mastered') score -= 2; }
      if (!isMasteredCase(c.id) && Math.min(4, c.level || 1) === cl) { score += 1.2; reasons.push([.9, 'A good next case: it is part of Level ' + cl + ', the level you are working on']); }
      reasons.sort((a, b) => b[0] - a[0]); score += rand() * .25; return { c, score, why: reasons[0][1] + '.' }; });
    scored.sort((a, b) => b.score - a.score); return scored[0]; }

  // ---------- state-based answer checking ----------
  const FACE_Q = { '': 1, "'": 3, '2': 2 };
  function normalizeMoves(list) { const out = [];
    for (const m of list) { const top = out[out.length - 1];
      if (top && top[0] === m[0]) { const q = (FACE_Q[top.slice(1)] + FACE_Q[m.slice(1)]) % 4; out.pop(); if (q) out.push(m[0] + (q === 1 ? '' : q === 2 ? '2' : "'")); }
      else out.push(m); } return out; }
  const SLOT_LABEL = { FR: 'front-right pair', FL: 'front-left pair', BR: 'back-right pair', BL: 'back-left pair' };
  // Judges the learner's ACTUAL final cube, not their notation.
  function evaluate(c, entered) { const final = E.applySeq(c.start, entered), n = E.normalize(final), d = E.SLOT_DEFS[c.slot];
    const out = { final, ok: false, exact: null, alt: false, diag: [], disturbed: [], moves: entered.length, merged: normalizeMoves(entered).length, ref: c.alg.length };
    if (!n) { out.diag.push('The cube ended in an impossible state.'); return out; }
    const st = n.state, home = p => E.locate(st, p), side = (label, p) => { const loc = home(p), placed = E.same(loc.pos, p), oriented = E.cubieSlots(p).every(s => st[s] === s);
      if (oriented) return null; return placed ? `The ${label} is in the slot but twisted the wrong way (orientation).` : `The ${label} is not in the target slot yet (it is at ${posWords(E.pieceName(loc.pos)).toLowerCase()}).`; };
    const cd = side('corner', d.corner), ed = side('edge', d.edge); if (cd) out.diag.push(cd); if (ed) out.diag.push(ed);
    const sn = E.normalize(c.start).state, names = E.unsolvedDE(st), startBad = E.unsolvedDE(sn), pairNames = [E.pieceName(d.corner), E.pieceName(d.edge)];
    const label = nm => { for (const k of Object.keys(E.SLOT_DEFS)) if (nm === E.pieceName(E.SLOT_DEFS[k].corner) || nm === E.pieceName(E.SLOT_DEFS[k].edge)) return SLOT_LABEL[k]; return 'cross'; };
    out.disturbed = [...new Set(names.filter(x => !startBad.includes(x) && !pairNames.includes(x)).map(label))];
    if (out.disturbed.length) out.diag.push('You disturbed something that was already solved: the ' + out.disturbed.join(' and the ') + '.');
    out.ok = E.isGoal(final);
    const algs = c.algs || [{ moves: c.alg }]; out.exact = out.ok && algs.some(a => a.moves.join(' ') === entered.join(' '));
    out.alt = out.ok && !out.exact;
    out.firstWrong = null; if (!out.ok) { const exp = c.alg; let k = 0; while (k < entered.length && k < exp.length && entered[k] === exp[k]) k++; out.firstWrong = k; }
    if (!out.ok && !out.diag.length) out.diag.push('The pair is not fully inserted yet.');
    return out; }

  // ---------- explanations (data-driven) ----------
  const moveWords = m => { const f = m[0], q = m.slice(1); const turn = q === "'" ? 'anticlockwise' : q === '2' ? 'a half turn' : 'clockwise';
    if ('xyz'.includes(f)) return `Turn the whole cube ${q === '2' ? 'a half turn' : turn + ' like ' + ({ x: 'R', y: 'U', z: 'F' })[f]} (no layer changes)`;
    const L = { U: 'top layer', D: 'bottom layer', R: 'right face', L: 'left face', F: 'front face', B: 'back face' }[f];
    return q === '2' ? `Turn the ${L} 180 degrees` : `Turn the ${L} ${turn}`; };
  const LAYER_OF = { U: 'Top layer', D: 'Bottom layer', R: 'Right layer', L: 'Left layer', F: 'Front layer', B: 'Back layer' };
  function describeStep(c, i, before, after) { // purpose + what changed
    const m = c.alg === undefined ? null : null; return null; }
  function explainMove(c, moves, i, algIndexMatches) {
    // returns {why, changed}
    let st = c.start; for (let k = 0; k < i; k++) st = E.applyMove(st, moves[k]);
    const nx = E.applyMove(st, moves[i]), a = E.facts(st, c.slot), b = E.facts(nx, c.slot), mv = moves[i];
    const parts = [];
    if (a.cornerName !== b.cornerName) parts.push(`Corner ${a.cornerName} → ${b.cornerName}`); if (a.edgeName !== b.edgeName) parts.push(`edge ${a.edgeName} → ${b.edgeName}`);
    if (!parts.length) parts.push(E.isRotation(mv) ? 'The pieces keep their places relative to each other' : 'Corner and edge stay where they are');
    let changed = parts.join(', ') + (a.connected !== b.connected ? (b.connected ? '. They are now connected' : '. They are now separated') : b.connected ? '. Still connected' : '. Still apart') + '.';
    let why;
    if (algIndexMatches && c.why && c.why[i]) why = c.why[i];
    else if (b.inSlotSolved) why = 'Inserts the pair: both pieces are now in the target slot.';
    else if (E.isRotation(mv)) why = 'Re-orients the whole cube so the next turns act on the right side. Nothing is separated or joined.';
    else if (!a.connected && b.connected) why = 'Joins the corner and the edge into a connected pair.';
    else if (a.connected && !b.connected) why = 'Separates the pair on purpose, so each piece can be placed correctly.';
    else if (a.cornerLayer !== 'top' && b.cornerLayer === 'top' || a.edgeLayer !== 'top' && b.edgeLayer === 'top') why = 'Lifts a piece out of the lower layers into the top layer.';
    else if (mv[0] === 'U') { const edgeUp = nx && E.locate(nx, E.SLOT_DEFS[c.slot].edge).stickers.find(s => s.normal[1] === 0 && !E.isRotation(mv)); why = 'Turns the top layer to line the pieces up for the next move.'; }
    else if (a.cornerLayer === 'top' && b.cornerLayer !== 'top' || a.edgeLayer === 'top' && b.edgeLayer !== 'top') why = 'Moves a piece down, out of the top layer.';
    else why = 'Moves the ' + LAYER_OF[mv[0]].toLowerCase() + ' to make room for the pair.';
    return { why, changed }; }
  const POS_WORD = { U: 'upper', D: 'lower', F: 'front', B: 'back', R: 'right', L: 'left' };
  const posWords = n => { const w = n.split('').map(ch => POS_WORD[ch]); w[0] = w[0][0].toUpperCase() + w[0].slice(1); return w.join('-'); };
  // Everything below is computed from the real cube state before and after the move.
  function stepInfo(c, moves, i, matches) {
    let st = c.start; for (let k = 0; k < i; k++) st = E.applyMove(st, moves[k]);
    const nx = E.applyMove(st, moves[i]), a = E.facts(st, c.slot), b = E.facts(nx, c.slot), mv = moves[i], ex = explainMove(c, moves, i, matches);
    const slotC = E.pieceName(E.SLOT_DEFS[c.slot].corner), slotE = E.pieceName(E.SLOT_DEFS[c.slot].edge);
    const line = (label, from, to, home) => from === to ? `${label} stays at ${posWords(to)}${to === home && b.inSlotSolved ? ' (target slot)' : ''}` : `${label}: ${posWords(from)} \u2192 ${posWords(to)}${to === home && b.inSlotSolved ? ' (target slot)' : ''}`;
    const cm = a.cornerName !== b.cornerName, em = a.edgeName !== b.edgeName;
    let what = moveWords(mv);
    if (E.isRotation(mv)) what += '. Every piece moves with it, so positions are read from your new viewpoint';
    else what += cm && em ? ', carrying both the corner and the edge' : cm ? ', carrying the corner' : em ? ', carrying the edge' : ', without moving your corner or edge';
    if (b.connected && !a.connected) what += '. They end up connected'; else if (a.connected && !b.connected) what += '. They end up separated';
    return { what: what + '.', why: ex.why, changed: ex.changed, corner: line('Corner', a.cornerName, b.cornerName, slotC), edge: line('Edge', a.edgeName, b.edgeName, slotE),
      cornerFrom: a.cornerName, cornerTo: b.cornerName, edgeFrom: a.edgeName, edgeTo: b.edgeName, before: a, after: b }; }
  // three progressive hints per move: the goal, the move itself, then what it does and why
  function hintTexts(c, moves, i, matches) {
    let st = c.start; for (let k = 0; k < i; k++) st = E.applyMove(st, moves[k]);
    const nx = E.applyMove(st, moves[i]), a = E.facts(st, c.slot), b = E.facts(nx, c.slot), mv = moves[i], info = stepInfo(c, moves, i, matches);
    let goal;
    if (b.inSlotSolved) goal = 'Finish the job: slide the pair into its slot.';
    else if (E.isRotation(mv)) goal = 'Turn the whole cube so the next turns act on the right side.';
    else if (!a.connected && b.connected) goal = 'Join the corner and the edge into one connected pair.';
    else if (a.connected && !b.connected) goal = 'Pull the connected pair apart so each piece can be placed.';
    else if (mv[0] === 'U') goal = 'Turn the top layer to line the pair up above its slot.';
    else if (a.cornerLayer === 'top' && b.cornerLayer !== 'top' || a.edgeLayer === 'top' && b.edgeLayer !== 'top') goal = 'Move a piece down towards the slot.';
    else goal = 'Make room in the slot for the pair.';
    return [`Right now the corner is at ${posWords(a.cornerName)} and the edge at ${posWords(a.edgeName)}. ${goal}`, moveWords(mv) + '.', `${info.why} ${info.corner}. ${info.edge}.`]; }
  const colourName = i => E.COLOR_NAMES[i];
  function describeSituation(c, st) { st = st || c.start; const f = E.facts(st, c.slot); const out = [];
    out.push(`Corner at ${f.cornerName}, edge at ${f.edgeName}.`);
    out.push(f.bothTop ? 'Both pieces are in the top layer.' : f.cornerLayer !== 'top' && f.edgeLayer !== 'top' ? 'Neither piece is in the top layer.' : `Only the ${f.cornerLayer === 'top' ? 'edge' : 'corner'} is below the top layer.`);
    out.push(f.connected ? 'They are connected: touching, with matching colours.' : 'They are not connected.');
    out.push(f.whiteDir === 'up' ? 'The corner\u2019s white sticker faces up.' : f.whiteDir === 'down' ? 'The corner\u2019s white sticker faces down.' : 'The corner\u2019s white sticker faces sideways.');
    if (f.topColors) out.push(`Top colours: ${f.topColors}.`);
    return out; }

  // ---------- recognition ----------
  function statePool() { const pool = []; verifiedCases().forEach(c => { let st = c.start; c.alg.forEach((m, i) => { pool.push({ c, st, step: i }); st = E.applyMove(st, m); }); }); return pool; }
  const YN = [['yes', 'Yes'], ['no', 'No']];
  const QTYPES = [
    { id: 'both-top', level: 1, text: 'Are the corner and the edge both in the top layer?', opts: () => YN, ans: f => f.bothTop ? 'yes' : 'no',
      why: f => f.bothTop ? `Yes: the corner is at ${f.cornerName} and the edge at ${f.edgeName}, both on the top layer.` : `No: the corner is at ${f.cornerName} and the edge at ${f.edgeName}, so at least one is lower down.` },
    { id: 'white', level: 1, text: 'Which way does the corner\u2019s white sticker face?', opts: () => [['up', 'Up'], ['side', 'Sideways'], ['down', 'Down']], ans: f => f.whiteDir,
      why: f => `The white sticker faces ${f.whiteDir === 'side' ? 'sideways' : f.whiteDir}.` },
    { id: 'connected', level: 2, text: 'Are the corner and the edge connected (touching, with matching colours)?', opts: () => YN, ans: f => f.connected ? 'yes' : 'no',
      why: f => f.connected ? 'Yes: they touch, and the colours on the shared sides match, so they already form a pair.' : f.adjacent ? 'No: they touch, but the colours on the shared sides do not match.' : 'No: they are not next to each other.' },
    { id: 'top-colors', level: 2, text: 'Look at the top stickers of the corner and the edge. Are the colours the same or different?', ok: f => !!f.topColors, opts: () => [['same', 'Same'], ['different', 'Different']], ans: f => f.topColors,
      why: f => f.topColors === 'same' ? 'Same colour on top. Flowchart: this is the connected pair, ready for Insert #1.' : 'Different colours on top. Flowchart: the pieces start apart, and Insert #2 joins them.' },
    { id: 'side', level: 3, text: 'Is the edge to the left or right of the corner?', ok: f => f.bothTop, opts: () => [['left', 'Left of the corner'], ['right', 'Right of the corner'], ['none', 'Not next to it']], ans: f => f.side,
      why: f => f.side === 'none' ? 'The edge is not next to the corner. It is on the far side.' : `The edge is on the ${f.side} of the corner, looking at the corner from outside.` },
    { id: 'method', level: 3, text: 'What is the right first idea for this pair?', opts: () => [['insert', 'Insert the connected pair'], ['join', 'Join the two pieces into a pair'], ['lift', 'Lift a piece up to the top layer']],
      ans: f => !f.bothTop ? 'lift' : f.connected ? 'insert' : 'join',
      why: f => !f.bothTop ? 'A piece is still below the top layer, so bring it up first.' : f.connected ? 'The pair is already connected in the top layer, so line it up and insert it.' : 'Both pieces are in the top layer but apart. Join them into a pair before inserting.' } ];
  function makeQuestion(level, rand = Math.random) {
    const types = QTYPES.filter(t => t.level <= level); const pool = statePool();
    for (let tries = 0; tries < 60; tries++) { const t = types[Math.floor(rand() * types.length)], p = pool[Math.floor(rand() * pool.length)], f = E.facts(p.st, p.c.slot);
      if (t.ok && !t.ok(f)) continue; const opts = t.opts(f);
      return { type: t.id, text: t.text, level: t.level, state: p.st, slot: p.c.slot, caseId: p.c.id, options: opts, answer: t.ans(f), explanation: t.why(f) }; }
    return null; }
  function recogLevel() { const r = load().recog.slice(-12); if (r.length < 6) return 1; const acc = r.filter(x => x.correct).length / r.length; const lvl = settings().recogLevel || 1;
    return Math.max(1, Math.min(3, acc >= .8 ? Math.max(lvl, Math.min(3, Math.floor(r.length / 6) + 1)) : lvl)); }

  const fmtTime = ms => ms == null ? '–' : (ms / 1000).toFixed(1) + 's';
  return { CASES, byId, verifiedCases, CATEGORIES, db, settings, save, addAttempt, markSeen, addRecog, resetAll, exportJSON, caseStats, masteryStatus, summary, isWeak, history, achievements,
    mistakeReport, attemptsFor, evaluate, normalizeMoves, recommend, cardOf, rateCard, nextDue, intervalLabel, isDue, dueCases, explainMove, stepInfo, hintTexts, posWords, describeSituation, moveWords, LAYER_OF, LEVELS, levelCases, levelExtras, levelProgress, levelUnlocked, caseUnlocked, unlockedCases, currentLevel, recentPerformance, weakestCases, coreCases, makeQuestion, recogLevel, QTYPES, fmtTime, statePool };
})();
if (typeof module !== 'undefined') module.exports = Logic;
