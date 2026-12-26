// Cube-state engine. Every sticker has an id (its slot in the solved cube).
// State = array of 54 ids: state[slot] = id of the sticker currently in that slot.
// Faces order: U R F D L B -> 0..5. Solved colours: U yellow, R red, F green, D white, L orange, B blue.
const Engine = (() => {
  const FACE_NORMALS = [[0,1,0],[1,0,0],[0,0,1],[0,-1,0],[-1,0,0],[0,0,-1]];
  const FACE_LETTERS = 'URFDLB';
  const COLOR_NAMES = ['Yellow','Red','Green','White','Orange','Blue'];
  const COLOR_LETTERS = ['Y','R','G','W','O','B'];
  const SLOTS = [], SLOT_INDEX = {};
  const key = (p, n) => p.join(',') + '|' + n.join(',');
  for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
    if (!x && !y && !z) continue;
    const p = [x, y, z];
    for (let a = 0; a < 3; a++) if (p[a]) { const n = [0,0,0]; n[a] = p[a]; SLOT_INDEX[key(p, n)] = SLOTS.length; SLOTS.push({ pos: p, normal: n }); }
  }
  const faceOfNormal = n => FACE_NORMALS.findIndex(f => f[0]===n[0] && f[1]===n[1] && f[2]===n[2]);
  const colorOfId = id => faceOfNormal(SLOTS[id].normal);           // colour index of a sticker id
  const slotAt = (p, n) => SLOT_INDEX[key(p, n)];
  const rotVec = (v, n, th) => { const c = Math.round(Math.cos(th)), s = Math.round(Math.sin(th));
    const d = n[0]*v[0]+n[1]*v[1]+n[2]*v[2];
    const cr = [n[1]*v[2]-n[2]*v[1], n[2]*v[0]-n[0]*v[2], n[0]*v[1]-n[1]*v[0]];
    return v.map((x,j) => Math.round(x*c + cr[j]*s + n[j]*d*(1-c))); };
  // ---- moves ----
  const BASE = { U:[0,1,0,'y',1], D:[0,-1,0,'y',-1], R:[1,0,0,'x',1], L:[-1,0,0,'x',-1], F:[0,0,1,'z',1], B:[0,0,-1,'z',-1],
                 x:[1,0,0,null,0], y:[0,1,0,null,0], z:[0,0,1,null,0] };
  const AXIS = { x:0, y:1, z:2 };
  const PERMS = {}, MOVE_LIST = [];
  for (const m of Object.keys(BASE)) {
    const [nx,ny,nz,ax,sgn] = BASE[m], n = [nx,ny,nz];
    const axis = nx ? 0 : ny ? 1 : 2, whole = ax === null;
    for (const [suffix, th] of [['', -Math.PI/2], ["'", Math.PI/2], ['2', Math.PI]]) {
      const perm = new Array(54);
      for (let i = 0; i < 54; i++) { const s = SLOTS[i];
        if (whole || s.pos[axis] === (nx+ny+nz)) { perm[i] = slotAt(rotVec(s.pos, n, th), rotVec(s.normal, n, th)); } else perm[i] = i; }
      PERMS[m+suffix] = perm; MOVE_LIST.push(m+suffix);
    }
  }
  const solved = () => Array.from({length:54}, (_, i) => i);
  const applyMove = (st, m) => { const p = PERMS[m]; const r = new Array(54); for (let i = 0; i < 54; i++) r[p[i]] = st[i]; return r; };
  const applySeq = (st, moves) => moves.reduce(applyMove, st);
  const normMove = t => { t = t.replace("2'", '2'); return t; };
  const parse = (str) => { const toks = String(str).trim().split(/\s+/).filter(Boolean).map(normMove);
    for (const t of toks) if (!PERMS[t]) throw new Error('Unknown move: ' + t); return toks; };
  const invMove = m => m.length === 1 ? m + "'" : m[1] === '2' ? m : m[0];
  const invert = moves => moves.slice().reverse().map(invMove);
  const isRotation = m => 'xyz'.includes(m[0]);
  // ---- orientation ----
  const ROTS = (() => { const list = [solved()], seen = new Set([list[0].join()]);
    for (let k = 0; k < list.length; k++) for (const m of ['x','y']) { const r = applyMove(list[k], m); const s = r.join(); if (!seen.has(s)) { seen.add(s); list.push(r); } }
    return list; })();
  const CENTRE_SLOTS = FACE_NORMALS.map(n => slotAt(n, n));
  // rotation perm (as a state-permutation array 'rot': new[rot[i]] = old[i]) that brings centres home
  const homeRotation = (st) => { for (const R of ROTS) { // R is a state: R[slot] = id that ends up in slot, so as perm: for each i, slot R^-1
      // simpler: apply whole-cube rotations by sequences found via BFS
    } return null; };
  // BFS over whole-cube rotation move sequences
  const ROT_SEQ = (() => { const res = [{ seq: [], perm: solved() }]; const seen = new Set([solved().join()]);
    for (let k = 0; k < res.length; k++) for (const m of ['x','y']) { const p = applyMove(res[k].perm, m); const s = p.join();
      if (!seen.has(s)) { seen.add(s); res.push({ seq: res[k].seq.concat(m), perm: p }); } }
    return res; })();
  const normalize = (st) => { for (const r of ROT_SEQ) { const t = applySeq(st, r.seq);
      if (CENTRE_SLOTS.every(s => t[s] === s)) return { state: t, rotSeq: r.seq }; } return null; };
  // map from current slot -> home slot under the normalising rotation
  const currentToHome = (rotSeq) => { let s = solved(); s = applySeq(s, rotSeq); // s[slot] = id => id came from slot id, now at slot
    const map = new Array(54); for (let slot = 0; slot < 54; slot++) map[s[slot]] = slot; return map; }; // original slot -> new slot
  // ---- pieces ----
  const cubieSlots = (pos) => SLOTS.map((s, i) => s.pos.join() === pos.join() ? i : -1).filter(i => i >= 0);
  const SLOT_DEFS = { FR:{corner:[1,-1,1],edge:[1,0,1]}, FL:{corner:[-1,-1,1],edge:[-1,0,1]}, BR:{corner:[1,-1,-1],edge:[1,0,-1]}, BL:{corner:[-1,-1,-1],edge:[-1,0,-1]} };
  const pieceName = p => (p[1]>0?'U':p[1]<0?'D':'') + (p[2]>0?'F':p[2]<0?'B':'') + (p[0]>0?'R':p[0]<0?'L':'');
  const CROSS = [[0,-1,1],[0,-1,-1],[1,-1,0],[-1,-1,0]];
  const ALL_DE = [...CROSS, ...Object.values(SLOT_DEFS).flatMap(d => [d.corner, d.edge])];
  const pieceSolved = (st, pos) => cubieSlots(pos).every(s => st[s] === s);
  const unsolvedDE = (st) => ALL_DE.filter(p => !pieceSolved(st, p)).map(pieceName);
  // locate piece (home cubie `pos`) in a state: returns {pos, stickers:[{slot,id,normal,colour}]}
  const locate = (st, homePos) => { const ids = cubieSlots(homePos); const out = [];
    for (let s = 0; s < 54; s++) if (ids.includes(st[s])) out.push({ slot: s, id: st[s], normal: SLOTS[s].normal, color: colorOfId(st[s]) });
    return { pos: SLOTS[out[0].slot].pos, stickers: out, ids }; };
  const layerOf = p => p[1] > 0 ? 'top' : p[1] < 0 ? 'bottom' : 'middle';
  const EDGE_RING = [[0,1,1],[1,1,0],[0,1,-1],[-1,1,0]];         // UF UR UB UL, clockwise from above
  const CORNER_RING = [[1,1,1],[1,1,-1],[-1,1,-1],[-1,1,1]];     // UFR UBR UBL UFL
  const same = (a,b) => a[0]===b[0]&&a[1]===b[1]&&a[2]===b[2];
  // facts about the pair of a slot in the *current physical orientation*
  function facts(st, slotKey) {
    const d = SLOT_DEFS[slotKey], c = locate(st, d.corner), e = locate(st, d.edge);
    const white = c.stickers.find(s => s.color === 3);
    const f = { cornerPos: c.pos, edgePos: e.pos, cornerName: pieceName(c.pos), edgeName: pieceName(e.pos),
      cornerLayer: layerOf(c.pos), edgeLayer: layerOf(e.pos), cornerColors: c.stickers.map(s => s.color), edgeColors: e.stickers.map(s => s.color) };
    f.whiteDir = white.normal[1] > 0 ? 'up' : white.normal[1] < 0 ? 'down' : 'side';
    f.bothTop = f.cornerLayer === 'top' && f.edgeLayer === 'top';
    // connected = adjacent cubies and matching colours on the shared faces
    const diff = c.pos.map((v, i) => Math.abs(v - e.pos[i]));
    const adjacent = diff.filter(v => v).length === 1 && diff.reduce((a,b) => a+b) === 1;
    let matched = adjacent;
    if (adjacent) for (const es of e.stickers) { const cs = c.stickers.find(s => same(s.normal, es.normal)); if (!cs || cs.color !== es.color) matched = false; }
    f.connected = matched;
    f.adjacent = adjacent;
    // edge left/right of corner (top layer only)
    f.side = 'none';
    if (f.bothTop) { const ci = CORNER_RING.findIndex(p => same(p, c.pos)), ei = EDGE_RING.findIndex(p => same(p, e.pos));
      if (ei === ci) f.side = 'left'; else if (ei === (ci + 1) % 4) f.side = 'right'; }
    const cTop = c.stickers.find(s => s.normal[1] > 0), eTop = e.stickers.find(s => s.normal[1] > 0);
    f.topColors = (f.bothTop && cTop && eTop && f.whiteDir !== 'up') ? (cTop.color === eTop.color ? 'same' : 'different') : null;
    f.inSlotSolved = pieceSolved(st, d.corner) && pieceSolved(st, d.edge);
    return f;
  }
  // goal: cross + every F2L pair solved after turning the cube so centres are home
  function isGoal(st) { const n = normalize(st); return !!n && unsolvedDE(n.state).length === 0; }
  // which pair is unsolved in the (normalised) state?  returns slot key or null
  function targetSlot(st) { const n = normalize(st); if (!n) return null; const bad = unsolvedDE(n.state);
    for (const k of Object.keys(SLOT_DEFS)) { const names = [pieceName(SLOT_DEFS[k].corner), pieceName(SLOT_DEFS[k].edge)];
      if (bad.length && bad.every(x => names.includes(x))) return k; } return null; }
  // current-frame slot positions of the target (for highlighting)
  function targetPositions(st, slotKey) { const n = normalize(st); const map = currentToHome(n.rotSeq); const d = SLOT_DEFS[slotKey];
    const home = new Set([...cubieSlots(d.corner), ...cubieSlots(d.edge)]);
    // current slot i holds a sticker that, after normalising, sits at map[i]
    const out = []; for (let i = 0; i < 54; i++) if (home.has(map[i])) out.push(i); return out; }
  return { SLOTS, PERMS, MOVE_LIST, FACE_LETTERS, FACE_NORMALS, COLOR_NAMES, COLOR_LETTERS, SLOT_DEFS, CROSS,
    solved, applyMove, applySeq, parse, invert, invMove, isRotation, normalize, isGoal, unsolvedDE, targetSlot, targetPositions,
    locate, facts, pieceName, colorOfId, slotAt, cubieSlots, layerOf, same };
})();
if (typeof module !== 'undefined') module.exports = Engine;
