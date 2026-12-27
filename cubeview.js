// Focus Cube renderer (CSS 3D). Pure view: draws whatever state it is given; all moves come from Engine.
const CubeView = (() => {
  const FL = Engine.FACE_LETTERS, SL = Engine.SLOTS;
  const CENTRES = new Set(Engine.FACE_NORMALS.map(n => Engine.slotAt(n, n)));
  const NORMAL_BY_MOVE = m => { const f = m[0]; return ({ U:[0,1,0], D:[0,-1,0], R:[1,0,0], L:[-1,0,0], F:[0,0,1], B:[0,0,-1], x:[1,0,0], y:[0,1,0], z:[0,0,1] })[f]; };
  const layerCubies = (cubies, m) => { const n = NORMAL_BY_MOVE(m); const ax = n[0] ? 0 : n[1] ? 1 : 2;
    return Object.values(cubies).filter(c => 'xyz'.includes(m[0]) || c.pos[ax] === n[ax]); };
  class View {
    constructor(root, opts = {}) {
      this.root = root; this.orient = {}; this.cubies = {}; this.stick = []; this.rx = -28; this.ry = opts.yaw ?? -38; this.zoom = 1; this.home = opts.yaw ?? -38; this.locked = false; this.turnOn = false; this.animating = false; this.snapping = false; this.camCb = null; this.refFace = 'F'; this.camAnim = false; this.frontMode = false; this.halfNext = false; this.tapCb = null; this.turnCb = null; this.gestureCb = null; this.msgCb = null; this.thresh = { min: 30, half: 125 }; this.state = Engine.solved();
      this.decor = { mode: 'focus', corner: true, edge: true, slot: true, labels: false, orient: true, cornerIds: new Set(), edgeIds: new Set(), slotSlots: new Set() };
      for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) { if (!x && !y && !z) continue;
        const el = document.createElement('div'); el.className = 'cubie'; el.style.setProperty('--x', x); el.style.setProperty('--y', y); el.style.setProperty('--z', z);
        for (const L of FL) { const f = document.createElement('div'); const nn = Engine.FACE_NORMALS[FL.indexOf(L)]; const inner = [0,1,2].every(a => Math.abs([x,y,z][a] + nn[a]) <= 1); f.className = 'f ' + L + (inner ? ' int' : ''); f._pos = [x, y, z]; f._L = L; const i = document.createElement('i'); f.appendChild(i); el.appendChild(f); (el._i ||= {})[L] = i; }
        root.appendChild(el); this.cubies[[x, y, z]] = { el, pos: [x, y, z] }; }
      this.arrowEl = document.createElement('div'); this.arrowEl.className = 'arrow'; this.arrowEl.style.display = 'none'; root.appendChild(this.arrowEl);
      SL.forEach((s, i) => { this.stick[i] = this.cubies[s.pos].el._i[FL[Engine.colorOfId(i)]]; });
      this.apply();
      if (opts.drag) this.enableDrag(opts.drag);
    }
    apply() { this.root.style.transform = `rotateX(${this.rx}deg) rotateY(${this.ry}deg) scale(${this.zoom})`; }
    lookAt(side) { const P = { U: [-38, -28], F: [-38, -28], R: [-38, -28], L: [38, -28], B: [142, -28], D: [-38, 40] }[side] || [this.home, -28]; this.ry = P[0]; this.rx = P[1]; this.apply(); this.camCb && this.camCb(); }
    static REF_CAM = { F: [-38, -28], R: [-128, -28], B: [-218, -28], L: [-308, -28], U: [-38, -62], D: [-38, 62] };
    // smoothly turn the whole view (never the cube state) so face `f` looks at the viewer
    orientTo(f, ms = 450) { const [ry, rx] = CubeView.REF_CAM[f] || CubeView.REF_CAM.F, y0 = this.ry, x0 = this.rx, z0 = this.zoom, dy = ((ry - y0) % 360 + 540) % 360 - 180, t0 = performance.now(); this.camAnim = true;
      return new Promise(res => { const step = now => { const t = Math.min(1, (now - t0) / ms), e = t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
        this.ry = y0 + dy * e; this.rx = x0 + (rx - x0) * e; this.zoom = z0 + (1 - z0) * e; this.apply(); if (t < 1) requestAnimationFrame(step); else { this.ry = ((y0 + dy) % 360 + 360) % 360 - 360 * (y0 + dy < 0 && ((y0 + dy) % 360 === 0) ? 0 : 0); this.ry = ry + 360 * Math.round((y0 + dy - ry) / 360); this.rx = rx; this.zoom = 1; this.apply(); this.camAnim = false; res(); } }; requestAnimationFrame(step); }); }
    faceVisible(L) { const n = Engine.FACE_NORMALS[Engine.FACE_LETTERS.indexOf(L)], a = this.ry * Math.PI / 180, b = this.rx * Math.PI / 180, x = n[0], y = -n[1], z = n[2];
      const z1 = -x * Math.sin(a) + z * Math.cos(a), z2 = y * Math.sin(b) + z1 * Math.cos(b); return z2 > 0.2; }
    resetView() { this.ry = this.home; this.rx = -28; this.zoom = 1; this.apply(); this.camCb && this.camCb(); }
    setOrient(side) { const mk = n => Engine.slotAt(n, n); this.orient = {}; for (const L of 'UDFBLR') this.orient[mk(Engine.FACE_NORMALS[Engine.FACE_LETTERS.indexOf(L)])] = L; return this.render();
      if (side === 'left') this.orient[mk([-1,0,0])] = 'L'; else this.orient[mk([1,0,0])] = 'R'; this.render(); }
    showArrow(m) { const a = this.arrowEl; if (!m) { a.style.display = 'none'; return; }
      const f = 'xyz'.includes(m[0]) ? ({ x: 'R', y: 'U', z: 'F' })[m[0]] : m[0], q = m.slice(1);
      const arc = '<path d="M26 66 A30 30 0 1 1 74 66" fill="none" stroke="#000" stroke-opacity=".55" stroke-width="11" stroke-linecap="round"/><path d="M26 66 A30 30 0 1 1 74 66" fill="none" stroke="#22d3ee" stroke-width="6" stroke-linecap="round" marker-end="url(#ah)"/>';
      a.className = 'arrow ' + f; a.style.display = 'block';
      a.innerHTML = `<svg viewBox="0 0 100 100" width="100%" height="100%" style="${q === "'" ? 'transform:scaleX(-1)' : ''}"><defs><marker id="ah" viewBox="0 0 6 6" refX="3" refY="3" markerWidth="3.4" markerHeight="3.4" orient="auto"><path d="M0 0L6 3L0 6z" fill="#22d3ee"/></marker></defs>${arc}</svg>${q === '2' ? '<b class="arrow2">2</b>' : ''}`; }
    pulse(ms = 3000) { this.root.classList.add('pulse'); clearTimeout(this._pt); this._pt = setTimeout(() => this.root.classList.remove('pulse'), ms); }
    setYaw(y, tilt = -28) { this.ry = y; this.rx = tilt; this.apply(); }
    // ---- screen projection of cube-frame vectors (direction only), matching the CSS transform ----
    proj(w) { const a = this.rx * Math.PI / 180, b = this.ry * Math.PI / 180, cx = w[0], cy = -w[1], cz = w[2];
      const x1 = cx * Math.cos(b) + cz * Math.sin(b), z1 = -cx * Math.sin(b) + cz * Math.cos(b), y2 = cy * Math.cos(a) - z1 * Math.sin(a); return [x1, y2]; }
    cubieSize() { const cubie = this.cubies[Object.keys(this.cubies)[0]]?.el;
      const renderedSize = cubie ? parseFloat(getComputedStyle(cubie).width) : 0;
      return (renderedSize || parseFloat(getComputedStyle(this.root).getPropertyValue('--s')) || 60) * this.zoom; }
    snapOf(u) { const a = Math.abs(u); return a < this.thresh.min ? 0 : a < this.thresh.half ? Math.sign(u) : 2; }
    enableDrag(scene) { this.scene = scene; const ptrs = new Map(); let g = null, cam = null, pinch = null;
      const badge = document.createElement('div'); badge.className = 'turnbadge'; badge.style.display = 'none'; scene.appendChild(badge);
      const notify = on => this.gestureCb && this.gestureCb(on);
      const NAMES = { U: 'UPPER', D: 'DOWN', R: 'RIGHT', L: 'LEFT', F: 'FRONT', B: 'BACK' };
      const place = (x, y, txt, cls, ms) => { badge.textContent = txt; badge.className = 'turnbadge ' + (cls || ''); badge.style.display = 'block'; const r = scene.getBoundingClientRect();
        badge.style.left = Math.max(6, Math.min(r.width - badge.offsetWidth - 6, x - r.left - badge.offsetWidth / 2)) + 'px'; badge.style.top = Math.max(6, y - r.top - 58) + 'px'; clearTimeout(this._bt); if (ms) this._bt = setTimeout(() => { if (!g || g.phase !== 'turn') badge.style.display = 'none'; }, ms); };
      const say = t => { if (g) { this.highlight(null); place(g.cx, g.cy, t, 'warn', 2600); } this.msgCb && this.msgCb(t); };
      const setU = (g, u) => { g.u = u; const n = g.n; for (const c of g.layer) { const [x, y, z] = c.pos; c.el.style.transform = `rotate3d(${n[0]},${-n[1]},${n[2]},${u}deg) translate3d(${g.S * x}px,${-g.S * y}px,${g.S * z}px)`; } };
      const clearLayer = g => { for (const c of g.layer) { c.el.style.transform = ''; c.el.classList.remove('rot'); } this.highlight(null); this.showArrow(null); badge.style.display = 'none'; };
      // finish a gesture: animate to the nearest valid angle, then commit (or restore)
      const settle = (g, q) => { g.phase = 'snap'; this.snapping = true; const from = g.u, t0 = performance.now(), dur = 150;
        const target = q === 0 ? 0 : (q === 2 ? (from < 0 ? -180 : 180) : (from < 0 ? -90 : 90));
        const step = now => { const t = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - t, 3); setU(g, from + (target - from) * e);
          if (t < 1) return requestAnimationFrame(step);
          clearLayer(g); this.snapping = false; g.phase = 'done';
          if (q !== 0) { const m = g.letter + (q === 2 ? '2' : target < 0 ? "'" : ''); this.commit(m); }
          notify(false); };
        requestAnimationFrame(step); };
      const abort = () => { if (g && g.phase === 'turn') settle(g, 0); else if (g && g.phase === 'pending') { g = null; notify(false); } };
      this.abortGesture = abort;
      // Dragging on a face twists THAT face's layer (the sticker follows the finger around the face centre).
      const letterOf = N => FL[Engine.FACE_NORMALS.findIndex(f => f[0] === N[0] && f[1] === N[1] && f[2] === N[2])];
      const beginFront = (g, dx, dy) => { const p = g.pos, Nr = Engine.FACE_NORMALS[FL.indexOf(this.refFace)], cands = [];
        for (let i = 0; i < 3; i++) if (!Nr[i]) for (const sg of [1, -1]) { const e = [0, 0, 0]; e[i] = sg; cands.push({ e, i, s: this.proj(e) }); }
        const R = cands.reduce((m, c) => c.s[0] > m.s[0] ? c : m), U = cands.filter(c => c.i !== R.i).reduce((m, c) => c.s[1] < m.s[1] ? c : m), er = R.e, eu = U.e, ex = R.s, ey = U.s, det = ex[0] * ey[1] - ex[1] * ey[0];
        if (Math.abs(det) < 1e-3) { say('Rotate the view so the locked face is visible.'); return false; }
        const a = (dx * ey[1] - dy * ey[0]) / det, b = (ex[0] * dy - ex[1] * dx) / det, horiz = Math.abs(a) >= Math.abs(b);   // drag measured along this face's own right / up axes
        const pa = p[0] * er[0] + p[1] * er[1] + p[2] * er[2], pb = p[0] * eu[0] + p[1] * eu[1] + p[2] * eu[2];
        let N = null;
        if (horiz) { if (pb === 1) N = eu; else if (pb === -1) N = eu.map(x => -x); } else { if (pa === 1) N = er; else if (pa === -1) N = er.map(x => -x); }
        if (!N) { say(horiz ? 'Drag the top or bottom row sideways.' : 'Drag the left or right column up or down.'); return false; }
        const letter = letterOf(N), d = p[0] * N[0] + p[1] * N[1] + p[2] * N[2], rt = [p[0] - N[0] * d, p[1] - N[1] * d, p[2] - N[2] * d], rl = Math.hypot(rt[0], rt[1], rt[2]);
        const vv = [N[1] * rt[2] - N[2] * rt[1], N[2] * rt[0] - N[0] * rt[2], N[0] * rt[1] - N[1] * rt[0]].map(x => x / rl), s = this.proj(vv), sl = Math.hypot(s[0], s[1]);
        if (sl < 0.2) { say('That layer is edge-on from here. Use Look at to change the view.'); return false; }
        g.letter = letter; g.n = N; g.s = s; g.sl2 = sl * sl; g.k = -57.2958 / rl; g.S = this.cubieSize() / this.zoom; g.layer = layerCubies(this.cubies, letter);
        for (const c of g.layer) c.el.classList.add('rot'); this.highlight(letter); g.phase = 'turn'; return true; };
      const begin = (g, dx, dy) => { if (this.frontMode) return beginFront(g, dx, dy); const N = g.n, D = [dx, dy], rt = g.pos.map((p, i) => N[i] ? 0 : p), rl = Math.hypot(rt[0], rt[1], rt[2]);
        if (!rl) { say('Start on a corner or edge piece of the face, not its centre.'); return false; }
        const v = [N[1] * rt[2] - N[2] * rt[1], N[2] * rt[0] - N[0] * rt[2], N[0] * rt[1] - N[1] * rt[0]].map(x => x / rl), s = this.proj(v), sl = Math.hypot(s[0], s[1]), dl = Math.hypot(dx, dy);
        if (sl < 0.3) { say('This face is too edge-on to turn. Rotate the view first.'); return false; }
        if (Math.abs(D[0] * s[0] + D[1] * s[1]) / (dl * sl) < 0.18) { say('Drag along the edge of the face, around its centre.'); return false; }
        g.letter = g.letter0; g.s = s; g.sl2 = sl * sl; g.k = -57.2958 / rl; g.S = this.cubieSize() / this.zoom; g.layer = layerCubies(this.cubies, g.letter);
        for (const c of g.layer) c.el.classList.add('rot'); this.highlight(g.letter); g.phase = 'turn'; return true; };
      const update = (g, dx, dy) => { const w = (dx * g.s[0] + dy * g.s[1]) / g.sl2 / this.cubieSize(); let raw = Math.max(-180, Math.min(180, g.k * w)), u = raw, q;
        if (this.frontMode) { if (this.halfNext) { u = Math.sign(raw) * Math.min(180, Math.abs(raw) * 2); q = Math.abs(u) >= 90 ? 2 : 0; } else { u = Math.max(-90, Math.min(90, raw)); q = Math.abs(raw) < this.thresh.min ? 0 : 1; } } else q = this.snapOf(u);
        g.q = q; setU(g, u); const m = g.letter + (q === 2 ? '2' : u < 0 ? "'" : '');
        this.showArrow(g.letter + (u < 0 ? "'" : '')); place(g.cx, g.cy, q === 0 ? NAMES[g.letter] + ' FACE \u2014 ' + g.letter + (u < 0 ? "'" : '') + ' ?' : m.replace("'", '\u2032'), q === 0 ? '' : 'ok'); };
      scene.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && e.button !== 0) return; ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (ptrs.size === 2) { abort(); cam = null; const [p, q] = [...ptrs.values()]; pinch = { d: Math.hypot(p.x - q.x, p.y - q.y) || 1, z: this.zoom }; try { scene.setPointerCapture(e.pointerId); } catch (x) { /* synthetic */ } return; }
        if (ptrs.size > 2) return;
        if (this.camAnim) return;
        const refHit = (() => { const h = e.target.closest && e.target.closest('.f'); return !!(h && !h.classList.contains('int') && h._pos && h._L === this.refFace); })();
        if (this.turnOn && (this.locked || this.frontMode) && !(this.frontMode && !refHit)) { if (this.animating || this.snapping) return;
          const hit = e.target.closest && e.target.closest('.f'), ok = hit && !hit.classList.contains('int') && hit._pos;
          if (!ok) return;   // empty space: the page may scroll
          const centre = hit._pos.filter(x => x).length === 1;
          if (this.frontMode && hit._L !== this.refFace && !centre) return;   // orientation lock: only the reference face turns; other centres can be tapped to re-aim
          g = { id: e.pointerId, x0: e.clientX, y0: e.clientY, cx: e.clientX, cy: e.clientY, pos: hit._pos, n: Engine.FACE_NORMALS[FL.indexOf(hit._L)], letter0: hit._L, phase: 'pending' };
          if (this.frontMode && hit._L !== this.refFace) { g.tapOnly = true; try { scene.setPointerCapture(e.pointerId); } catch (x) { /* synthetic */ } notify(true); return; }
          try { scene.setPointerCapture(e.pointerId); } catch (x) { /* synthetic */ } this.highlight(hit._L); place(e.clientX, e.clientY, NAMES[hit._L] + ' FACE \u2014 ' + hit._L + ' / ' + hit._L + '\u2032', '', 0); notify(true); return; }
        if (!this.turnOn || !this.locked || this.frontMode) { const h2 = e.target.closest && e.target.closest('.f'); cam = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, tap: h2 && !h2.classList.contains('int') && h2._pos && h2._pos.filter(x => x).length === 1 ? h2._L : null }; try { scene.setPointerCapture(e.pointerId); } catch (x) { /* synthetic */ } } });
      scene.addEventListener('pointermove', e => { if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pinch && ptrs.size === 2) { const [p, q] = [...ptrs.values()]; this.zoom = Math.max(.6, Math.min(1.7, pinch.z * Math.hypot(p.x - q.x, p.y - q.y) / pinch.d)); this.apply(); return; }
        if (g && g.id === e.pointerId) { const dx = e.clientX - g.x0, dy = e.clientY - g.y0; g.cx = e.clientX; g.cy = e.clientY;
          if (g.phase === 'pending') { if (Math.hypot(dx, dy) < 9) return; if (g.tapOnly || !begin(g, dx, dy)) { g.phase = 'dead'; return; } }
          if (g.phase === 'turn') update(g, dx, dy); return; }
        if (cam && ptrs.size === 1) { this.ry += (e.clientX - cam.x) * .5; this.rx = Math.max(-88, Math.min(88, this.rx - (e.clientY - cam.y) * .5)); cam = { x: e.clientX, y: e.clientY, x0: cam.x0, y0: cam.y0, tap: cam.tap }; this.apply(); } });
      const up = e => { if (cam && cam.tap && Math.hypot(e.clientX - cam.x0, e.clientY - cam.y0) <= 14 && ptrs.size === 1 && this.tapCb) { const L0 = cam.tap; cam = null; ptrs.delete(e.pointerId); this.tapCb(L0); return; } const moved = !!cam || !!pinch; ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch = null; if (!ptrs.size) cam = null; if (moved && !ptrs.size && this.camCb) this.camCb();
        if (g && g.id === e.pointerId) { const gg = g; g = null; if (gg.phase === 'turn') settle(gg, gg.q || 0); else { if (gg.phase === 'pending' && gg.pos.filter(x => x).length === 1 && this.tapCb) this.tapCb(gg.letter0); if (gg.phase === 'pending') { this.highlight(null); badge.style.display = 'none'; } notify(false); } } };
      scene.addEventListener('pointerup', up); scene.addEventListener('pointercancel', e => { ptrs.delete(e.pointerId); pinch = null; cam = null; if (g && g.id === e.pointerId) { const gg = g; g = null; if (gg.phase === 'turn') settle(gg, 0); else notify(false); } });
      const lose = () => { if (!this.root.isConnected) { window.removeEventListener('blur', lose); document.removeEventListener('visibilitychange', lose); return; } if (g) { const gg = g; g = null; if (gg.phase === 'turn') settle(gg, 0); else notify(false); } ptrs.clear(); pinch = null; cam = null; };
      window.addEventListener('blur', lose); document.addEventListener('visibilitychange', lose); }
    // the one place a completed face turn changes the cube: authoritative state first, then the view, then the listener
    commit(m) { const ns = Engine.applyMove(this.state, m); if (this.caseRef) this.decor.slotSlots = new Set(Engine.targetPositions(ns, this.caseRef.slot)); this.setState(ns); if (this.turnCb) this.turnCb(m); }
    setDecor(o) { Object.assign(this.decor, o); this.render(); }
    setState(st) { this.state = st.slice(); this.render(); }
    render() { const d = this.decor, st = this.state;
      for (let i = 0; i < 54; i++) { const id = st[i], col = Engine.colorOfId(id), el = this.stick[i];
        const isC = d.cornerIds.has(id), isE = d.edgeIds.has(id), isCentre = CENTRES.has(id);
        const blank = !!d.blank;
        let show = blank ? ((isC && d.corner) || (isE && d.edge)) : d.mode === 'full' ? true : (isCentre || (isC && d.corner) || (isE && d.edge));
        let cls = 'on'; cls += (d.mode === 'full' || show) ? ' lit' : ' dim';
        if (isC && d.corner) cls += ' corner'; if (isE && d.edge) cls += ' edge';
        if (d.slot && d.slotSlots.has(i)) cls += ' slot';
        el.className = cls; el.style.background = show ? ((d.colorMap && d.colorMap[id]) || `var(--c${col})`) : ''; el.dataset.o = (d.orient && this.orient[i]) || '';
        el.textContent = (d.labels && show) ? Engine.COLOR_LETTERS[col] : ''; } }
    highlight(m) { for (const c of Object.values(this.cubies)) c.el.classList.remove('lay');
      if (m) for (const c of layerCubies(this.cubies, m)) c.el.classList.add('lay'); }
    flash(m, ms = 1400) { this.highlight(m); clearTimeout(this._ft); this._ft = setTimeout(() => this.highlight(null), ms); }
    move(m, ms) { this.animating = true; return new Promise(res => { const n = NORMAL_BY_MOVE(m), q = m.slice(1), ang = q === "'" ? -90 : q === '2' ? 180 : 90;
      const layer = layerCubies(this.cubies, m);
      // Read the resolved cubie width. A root CSS custom property may contain clamp()/calc(),
      // for which parseFloat() returns only the first number rather than the rendered size.
      const cubie = layer[0]?.el || this.cubies[Object.keys(this.cubies)[0]]?.el;
      const S = (cubie ? parseFloat(getComputedStyle(cubie).width) : 0) ||
        parseFloat(getComputedStyle(this.root).getPropertyValue('--s')) || 60;
      const done = () => { this.showArrow(null); for (const c of layer) { c.el.style.transform = ''; c.el.classList.remove('rot'); } this.highlight(null); const ns = Engine.applyMove(this.state, m); if (this.caseRef) this.decor.slotSlots = new Set(Engine.targetPositions(ns, this.caseRef.slot)); this.setState(ns); this.animating = false; res(); };
      this.showArrow(this.arrows ? m : null); this.highlight(m); if (!ms) return done(); for (const c of layer) c.el.classList.add('rot');
      const t0 = performance.now(), step = now => { const t = Math.min(1, (now - t0) / ms), e = t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
        for (const c of layer) { const [x, y, z] = c.pos; c.el.style.transform = `rotate3d(${n[0]},${-n[1]},${n[2]},${ang * e}deg) translate3d(${x * S}px,${-y * S}px,${z * S}px)`; }
        if (t < 1) requestAnimationFrame(step); else done(); };
      requestAnimationFrame(step); }); }
  }
  return View;
})();
