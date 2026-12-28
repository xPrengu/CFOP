// F2L Trainer UI. All cube logic lives in Engine/Logic; this file only draws and wires things up.
(() => {
const L = Logic, E = Engine;
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const app = $('#app');
const SPEED = { slow: 900, normal: 520, fast: 240 };
const speedMs = () => SPEED[L.settings().speed] || 520;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const nice = m => m.replace("'", '\u2032');                       // display prime
const algText = a => a.map(nice).join(' ');
const pct = v => v == null ? '–' : Math.round(v * 100) + '%';
const fmt = L.fmtTime;
const rand = n => Math.floor(Math.random() * n);
const sleep = ms => new Promise(r => setTimeout(r, ms));
let cleanups = [];
let f2lOverviewScrollY = 0;
let lastRoute = null;
if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual';
const onLeave = fn => cleanups.push(fn);
let nextReason = '';
const MASTERY_CLASS = { 'Not Started': '', Learning: 'warn', Practicing: 'acc', Mastered: 'ok' };
const masteryChip = id => { const s = L.masteryStatus(id); return `<span class="chip ${MASTERY_CLASS[s]}">${s}</span>`; };
const diffChip = d => `<span class="chip ${d === 'Beginner' ? 'ok' : d === 'Intermediate' ? 'warn' : 'bad'}">${d}</span>`;

// ---------- sound ----------
let actx = null;
function tone(f, d = .12, delay = 0) { if (!L.settings().sound) return; try { actx = actx || new (window.AudioContext || window.webkitAudioContext)();
  const o = actx.createOscillator(), g = actx.createGain(); o.frequency.value = f; g.gain.value = .06; o.connect(g); g.connect(actx.destination);
  const t = actx.currentTime + delay; o.start(t); g.gain.exponentialRampToValueAtTime(.0001, t + d); o.stop(t + d); } catch (e) { /* audio blocked */ } }
const sfx = { ok: () => { tone(660, .12); tone(880, .18, .12); }, bad: () => tone(200, .25), tick: () => tone(440, .05) };
function toast(msg) { const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), 2600); }

// ---------- cube helper ----------
function mountCube(host, c, st, o = {}) {
  host.innerHTML = `<div class="scene ${o.small ? 'small' : ''} ${o.mini ? 'mini' : ''} ${o.oll ? 'oll-scene' : ''}"><div class="cube"></div></div>`;
  const scene = $('.scene', host), root = $('.cube', host);
  const view = new CubeView(root, { yaw: c.side === 'left' ? 38 : -38, drag: (o.mini || o.noDrag) ? null : scene });
  const d = c.slot ? E.SLOT_DEFS[c.slot] : null;
  const cornerIds = d ? new Set(E.cubieSlots(d.corner)) : (c.stage === 'oll' || c.stage === 'pll') ? new Set(OLL_DATA.topCornerIds) : new Set();
  const edgeIds = d ? new Set(E.cubieSlots(d.edge)) : (c.stage === 'oll' || c.stage === 'pll') ? new Set(OLL_DATA.topEdgeIds) : new Set();
  const slotSlots = d ? new Set(E.targetPositions(st, c.slot)) : new Set();
  view.setDecor({ mode: o.mode || 'focus', cornerIds, edgeIds, slotSlots, slot: !!d, labels: !!o.labels });
  view.setOrient(c.side === 'left' ? 'left' : 'right'); view.setState(st); view.caseRef = d ? c : null; if (o.mini && o.from) view.setYaw(o.from.ry, o.from.rx); return view; }
const setCube = (view, st) => { view.decor.slotSlots = view.caseRef && view.caseRef.slot ? new Set(E.targetPositions(st, view.caseRef.slot)) : new Set(); view.setState(st); };

// ---------- shared CFOP stage demo (uses the same verified cube engine) ----------
function buildCFOPDemoCycle() {
  const f2lCase = L.verifiedCases().find(c => c.core && c.alg && c.alg.length && c.start) ||
    L.verifiedCases().find(c => c.alg && c.alg.length && c.start);
  const ollCase = OLL_DATA.allVerified()[0] || null;
  const pllCase = PLL_DATA.allVerified()[0] || null;
  if (!f2lCase || !ollCase || !pllCase) return null;

  try {
    // Build a valid reverse-CFOP setup: PLL -> OLL -> F2L -> Cross scramble.
    // Reversing these exact setup sequences produces a genuine staged solve.
    const pllSetup = E.invert(pllCase.moves);
    const ollSetup = E.invert(ollCase.moves);
    const f2lSetup = E.invert(f2lCase.alg);
    const crossChallenge = CROSS_TRAINER.makeChallenge(18);
    const scrambleMoves = [...pllSetup, ...ollSetup, ...f2lSetup, ...crossChallenge.scramble];

    const scrambled = E.applySeq(E.solved(), scrambleMoves);
    const crossEntry = E.applySeq(scrambled, E.invert(crossChallenge.scramble));
    const f2lEntry = E.applySeq(crossEntry, E.invert(f2lSetup));
    const ollEntry = E.applySeq(f2lEntry, E.invert(ollSetup));

    // Finish with any AUF required by the selected verified PLL case.
    const pllFinish = pllCase.moves.slice();
    let final = E.applySeq(ollEntry, pllFinish);
    const aufOptions = [[], ['U'], ['U2'], ["U'"]];
    const alignment = aufOptions.find(moves => {
      const candidate = E.applySeq(final, moves);
      const normalized = E.normalize(candidate);
      return !!normalized && normalized.state.every((value, index) => value === index);
    });
    if (!alignment) return null;
    pllFinish.push(...alignment);
    final = E.applySeq(ollEntry, pllFinish);

    const normalizedFinal = E.normalize(final);
    const validFinal = !!normalizedFinal && normalizedFinal.state.every((value, index) => value === index);
    const validCross = CROSS_TRAINER.isSolved(crossEntry) && !E.isGoal(crossEntry);
    const validF2L = E.isGoal(f2lEntry);
    const validOLL = E.isGoal(f2lEntry) && !OLL_DATA.topOriented(f2lEntry);
    const validPLL = E.isGoal(ollEntry) && OLL_DATA.topOriented(ollEntry) && !PLL_DATA.isSolvedAfterAUF(ollEntry);
    if (!validFinal || !validCross || !validF2L || !validOLL || !validPLL) {
      console.warn('CFOP stage demo failed its state checks; using the safe non-animated preview.', {
        validFinal, validCross, validF2L, validOLL, validPLL
      });
      return null;
    }

    return {
      f2lCase, ollCase, pllCase, scrambleMoves,
      entries: [scrambled, crossEntry, f2lEntry, ollEntry],
      solutions: [E.invert(crossChallenge.scramble), f2lCase.alg.slice(), ollCase.moves.slice(), pllFinish],
      validation: { validFinal, validCross, validF2L, validOLL, validPLL }
    };
  } catch (error) {
    console.warn('Unable to build the CFOP stage demo:', error);
    return null;
  }
}

let headerCubeView = null;
let headerCubeStarted = false;
let headerCubeToken = 0;

function waitForHeaderVisibility() {
  if (!document.hidden) return Promise.resolve();
  return new Promise(resolve => {
    const resume = () => {
      if (document.hidden) return;
      document.removeEventListener('visibilitychange', resume);
      resolve();
    };
    document.addEventListener('visibilitychange', resume);
  });
}

function initHeaderCube() {
  if (headerCubeStarted) return;
  const host = $('#headerCubeHost');
  if (!host) return;
  headerCubeStarted = true;
  headerCubeView = mountCube(host, { stage: 'cross', slot: null, side: 'right' }, E.solved(), { mini: true, noDrag: true, mode: 'full' });
  headerCubeView.setYaw(-38, 58);
  const motionPreference = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  if (motionPreference && motionPreference.matches) {
    headerCubeView.setState(E.solved());
    return;
  }

  const token = ++headerCubeToken;
  const moveDuration = 130;
  async function play(moves) {
    for (const move of moves) {
      if (token !== headerCubeToken) return false;
      await waitForHeaderVisibility();
      if (token !== headerCubeToken) return false;
      await headerCubeView.move(move, moveDuration);
    }
    return true;
  }
  async function loop() {
    while (token === headerCubeToken) {
      const cycle = buildCFOPDemoCycle();
      if (!cycle) {
        headerCubeView.setState(E.solved());
        return;
      }
      headerCubeView.setState(E.solved());
      if (!(await play(cycle.scrambleMoves))) return;
      for (const stageMoves of cycle.solutions) {
        if (!(await play(stageMoves))) return;
        await sleep(250);
      }
      await sleep(900);
    }
  }
  loop().catch(error => console.warn('Header cube animation stopped:', error));

  if (motionPreference && motionPreference.addEventListener) {
    motionPreference.addEventListener('change', event => {
      if (!event.matches) return;
      headerCubeToken++;
      if (headerCubeView) headerCubeView.setState(E.solved());
    });
  }
}

const stateAfter = (c, moves, n) => E.applySeq(c.start, moves.slice(0, n));

let caseCubeObserver = null;
function hydrateCaseCubePreviews(root) {
  const nodes = $$('[data-cube-case]', root || document);
  const mountOne = node => {
    if (!node || !node.isConnected || node.dataset.mounted === '1') return;
    const c = L.byId(node.dataset.cubeCase);
    if (!c || !Array.isArray(c.start) || c.start.length !== 54) return;
    node.dataset.mounted = '1';
    mountCube(node, c, c.start, { mini: true, mode: 'focus' });
    node.classList.add('cube-ready');
  };
  if (typeof IntersectionObserver === 'undefined') { nodes.forEach(mountOne); return; }
  if (!caseCubeObserver) caseCubeObserver = new IntersectionObserver(entries => {
    entries.forEach(entry => { if (entry.isIntersecting) { caseCubeObserver.unobserve(entry.target); mountOne(entry.target); } });
  }, { rootMargin: '220px 0px' });
  nodes.forEach(node => { if (node.dataset.mounted !== '1') caseCubeObserver.observe(node); });
}
let ollCubeObserver = null;
function hydrateOLLCasePreviews(root) {
  const nodes = $$('[data-oll-cube]', root || document);
  const mountOne = node => {
    if (!node || !node.isConnected || node.dataset.mounted === '1') return;
    const c = OLL_DATA.byId(node.dataset.ollCube);
    if (!c || !c.verified) return;
    node.dataset.mounted = '1';
    mountCube(node, c, c.start, { mini: true, mode: 'focus', noDrag: true });
    node.classList.add('cube-ready');
  };
  if (typeof IntersectionObserver === 'undefined') { nodes.forEach(mountOne); return; }
  if (!ollCubeObserver) ollCubeObserver = new IntersectionObserver(entries => {
    entries.forEach(entry => { if (entry.isIntersecting) { ollCubeObserver.unobserve(entry.target); mountOne(entry.target); } });
  }, { rootMargin: '220px 0px' });
  nodes.forEach(node => { if (node.dataset.mounted !== '1') ollCubeObserver.observe(node); });
}
function ollPatternHTML(c) {
  return '<span class="oll-pattern" aria-label="Top face recognition pattern">' +
    c.pattern.split('').map(ch => '<i class="' + (ch === '#' ? 'yellow' : '') + '"></i>').join('') +
    '</span>';
}
function ollCaseCard(c) {
  const st = OLL_DATA.stats(c.id);
  return '<a class="casecard casecard-visual oll-library-card" href="#/learn/oll/' + c.id + '">' +
    '<div class="casecard-head"><strong>' + esc(c.name) + '</strong><span class="chip ' + (st.mastery === 'Mastered' ? 'ok' : st.attempts ? 'acc' : '') + '">' + st.mastery + '</span></div>' +
    '<div class="casecard-info">' + ollPatternHTML(c) +
      '<div class="alg">' + esc(algText(c.tokens)) + '</div>' +
      '<div class="muted small case-meta">' + c.moveCount + ' moves · ' + esc(c.groupLabel) + '</div>' +
      '<div class="chips">' + (c.twoLookStep ? '<span class="chip ok">2-Look OLL</span>' : '') +
        '<span class="chip acc">OLL ' + String(c.number).padStart(2,'0') + '</span>' +
      '</div></div>' +
    '<div class="casecard-preview"><div class="case-cube-host" data-oll-cube="' + c.id + '" aria-hidden="true"></div></div>' +
  '</a>';
}
let pllCubeObserver = null;
function hydratePLLCasePreviews(root) {
  const nodes=$$('[data-pll-cube]',root||document);
  const mountOne=node=>{
    if(!node||!node.isConnected||node.dataset.mounted==='1')return;
    const c=PLL_DATA.byId(node.dataset.pllCube);
    if(!c||!c.verified)return;
    node.dataset.mounted='1';
    mountCube(node,c,c.start,{mini:true,mode:'focus',noDrag:true});
    node.classList.add('cube-ready');
  };
  if(typeof IntersectionObserver==='undefined'){nodes.forEach(mountOne);return;}
  if(!pllCubeObserver)pllCubeObserver=new IntersectionObserver(entries=>{
    entries.forEach(entry=>{if(entry.isIntersecting){pllCubeObserver.unobserve(entry.target);mountOne(entry.target);}});
  },{rootMargin:'220px 0px'});
  nodes.forEach(node=>{if(node.dataset.mounted!=='1')pllCubeObserver.observe(node);});
}
function pllPatternHTML(c) {
  const pieces=String(c.pattern||'').split('|');
  return '<span class="pll-pattern" aria-label="Last-layer side-sticker pattern">'+pieces.map(piece=>
    '<i class="pll-piece">'+[...piece].map(color=>'<b class="pll-c'+color+'"></b>').join('')+'</i>'
  ).join('')+'</span>';
}
function pllCaseCard(c) {
  const st=PLL_DATA.stats(c.id);
  return '<a class="casecard casecard-visual oll-library-card pll-library-card" href="#/learn/pll/'+c.id+'">'+
    '<div class="casecard-head"><strong>'+esc(c.name)+'</strong><span class="chip '+(st.mastery==='Mastered'?'ok':st.attempts?'acc':'')+'">'+st.mastery+'</span></div>'+
    '<div class="casecard-info">'+pllPatternHTML(c)+
      '<div class="alg">'+esc(algText(c.tokens))+'</div>'+
      '<div class="muted small case-meta">'+c.moveCount+' moves · '+esc(c.groupLabel)+'</div>'+
      '<div class="chips">'+(c.twoLook?'<span class="chip ok">2-Look PLL</span>':'')+
        '<span class="chip acc">'+esc(c.shortName)+' Perm</span></div></div>'+
    '<div class="casecard-preview"><div class="case-cube-host" data-pll-cube="'+c.id+'" aria-hidden="true"></div></div></a>';
}
// ---------- notation guide ----------
const notationHTML = open => `<details class="fold nota" ${open ? 'open' : ''}><summary>How to read the moves</summary>
  <p class="small" style="margin-top:8px"><b>U D R L F B</b> are the faces: Up, Down, Right, Left, Front, Back. A letter on its own turns that face a quarter turn clockwise.</p>
  <div class="grid"><div><b>R</b> \u21bb clockwise</div><div><b>R\u2032</b> \u21ba anticlockwise</div><div><b>R2</b> half turn, 180\u00b0</div></div>
  <p class="small muted" style="margin-top:8px">Clockwise and anticlockwise are judged by looking straight at the face being turned. The cyan arrow on the cube shows the direction. <b>x y z</b> turn the whole cube like R, U and F.</p></details>`;

// ---------- router ----------
const NAV = [['home', 'Home'], ['library', 'Library'], ['learn', 'Learn'], ['levels', 'Levels'], ['practice', 'Practice'], ['real-cube', 'Real Cube'], ['progress', 'Progress'], ['settings', 'Settings']];
function buildHeader() { $('#nav').innerHTML = NAV.map(([k, t]) => `<a href="#/${k}" data-k="${k}">${t}</a>`).join('');
  $('#menuBtn').onclick = () => $('#nav').classList.toggle('open'); initHeaderCube(); }
function parseHash() { const h = location.hash.replace(/^#\/?/, '') || 'home'; const [path, q] = h.split('?'); return { parts: path.split('/'), q: new URLSearchParams(q || '') }; }
function route() { cleanups.forEach(f => { try { f(); } catch (e) { /* ignore */ } }); cleanups = [];
  const previous = lastRoute;
  const { parts, q } = parseHash(), top = parts[0];
  if (previous && previous.parts[0] === 'learn' && previous.parts[1] !== 'case' && (previous.q.get('stage') || 'f2l') === 'f2l') f2lOverviewScrollY = window.scrollY;
  const restoreF2LScroll = !!(previous && previous.parts[0] === 'learn' && previous.parts[1] === 'case' && top === 'learn' && parts[1] !== 'case' && (q.get('stage') || 'f2l') === 'f2l');
  lastRoute = { parts: parts.slice(), q: new URLSearchParams(q) };
  app.dataset.page=top; document.body.dataset.page=top; $('#nav').classList.remove('open');
  $$('#nav a').forEach(a => a.classList.toggle('on', a.dataset.k === top || (top === 'timed' && a.dataset.k === 'practice')));
  window.scrollTo(0, 0);
  try { ({ home: pHome, library: pLibrary, levels: pLevels, learn: pLearn, practice: pPractice, 'real-cube': pRealCube, progress: pProgress, settings: pSettings, timed: pTimed }[top] || pHome)(parts, q); if (restoreF2LScroll) requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo(0, f2lOverviewScrollY))); }
  catch (err) { console.error(err); app.innerHTML = `<div class="card"><h3>Something went wrong</h3><p class="muted">${esc(err.message)}</p><p style="margin-top:12px"><a class="btn" href="#/home">Back to home</a></p></div>`; } }
window.addEventListener('hashchange', route);
const go = h => { location.hash = h; };

// ---------- home ----------
function pHome(){
  const s=L.summary(), cross=CROSS_TRAINER.summary(), oll=OLL_DATA.summary(), pll=PLL_DATA.summary();
  const f2lCase=L.verifiedCases().find(c=>c.core)||L.verifiedCases()[0]||null;
  const ollCase=OLL_DATA.allVerified()[0]||null, pllCase=PLL_DATA.allVerified()[0]||null;
  const stageDefs=[
    {id:'cross',number:'01',name:'Cross',short:'Build the white cross',desc:'Place the four white edge pieces on the bottom, with every side sticker matched to its centre.',meta:'Intuitive solving · 4 edges',stats:cross.successes+' successful solves',tone:'cross'},
    {id:'f2l',number:'02',name:'F2L',short:'Pair and insert',desc:'Find the matching corner and edge, connect them, and insert the pair without breaking solved work.',meta:'58 verified cases',stats:s.coreMastered+'/'+s.coreTotal+' core cases mastered',tone:'f2l'},
    {id:'oll',number:'03',name:'OLL',short:'Orient the last layer',desc:'Make the top face one colour while keeping the Cross and all four F2L pairs solved.',meta:'2-Look + full OLL',stats:oll.mastered+'/'+oll.total+' algorithms mastered',tone:'oll'},
    {id:'pll',number:'04',name:'PLL',short:'Permute the last layer',desc:'Move the last-layer corners and edges into their matching positions to finish the solve.',meta:'2-Look + full PLL',stats:pll.mastered+'/'+pll.total+' algorithms mastered',tone:'pll'}
  ];
  const totalMastered=s.coreMastered+oll.mastered+pll.mastered, totalAlgorithms=s.coreTotal+oll.total+pll.total;
  const totalAttempts=s.attempts+cross.attempts+oll.attempts+pll.attempts;
  app.innerHTML=
    '<section class="home-hero">'+
      '<div class="home-intro">'+
        '<div class="home-eyebrow"><span></span> THE INTERACTIVE CFOP WORKSPACE</div>'+
        '<h1>Learn the cube.<br><em>Master CFOP.</em></h1>'+
        '<p class="home-lede">Build real solving skill through visual lessons, guided algorithms, and hands-on practice with a cube that responds to you.</p>'+
        '<div class="row home-intro-actions"><a class="btn primary" href="#/learn?stage=cross">Start learning <span aria-hidden="true">→</span></a><a class="btn" href="#/library">Explore library</a></div>'+
        '<div class="home-proof"><span><b>4</b> learning stages</span><i></i><span><b>57</b> OLL cases</span><i></i><span><b>21</b> PLL cases</span></div>'+
      '</div>'+
      '<section class="home-explorer" aria-label="Interactive CFOP cube explorer">'+
        '<div class="home-explorer-top"><div><span class="home-live-dot"></span><span>LIVE CUBE EXPLORER</span></div><span id="homeCubeBadge" class="home-stage-badge">01 · CROSS</span></div>'+
        '<div class="home-cube-viewport"><div id="homeCubeHost" class="home-cube-host" role="img" aria-label="Interactive three-dimensional Rubik’s Cube. Drag to rotate."></div><div class="home-cube-hint"><span class="home-drag-icon">↗</span> Drag to rotate <i></i> Select a stage to inspect pieces</div></div>'+
        '<div class="home-explorer-info"><div class="home-explorer-copy"><div class="home-mini-kicker" id="homeStageKicker">STAGE 01 · FOUNDATION</div><h2 id="homeStageTitle">Build the white cross</h2><p id="homeStageDescription">Place four white edge pieces on the bottom and align their side colours with the centres.</p><div class="home-stage-stat" id="homeStageStat">Intuitive solving · 4 edges</div></div></div>'+
        '<div class="home-explorer-actions"><a class="btn primary" id="homeLearnLink" href="#/learn?stage=cross">Learn Cross</a><a class="btn" id="homePracticeLink" href="#/practice?stage=cross">Practice</a><button class="btn home-preview-btn" id="homeReplay" type="button">Show target</button></div>'+
      '</section>'+
    '</section>'+
    '<section class="home-path-section">'+
      '<div class="home-section-heading"><div><div class="home-mini-kicker">YOUR SOLVING JOURNEY</div><h2>Four stages. One complete solve.</h2><p>Choose a stage to update the cube preview and see what you will learn.</p></div><span class="home-section-index">01 — 04</span></div>'+
      '<div class="home-stage-grid">'+stageDefs.map(st=>
        '<button class="home-stage-card '+st.tone+'" type="button" data-home-stage="'+st.id+'" aria-pressed="false">'+
          '<span class="home-stage-glyph '+st.tone+'" aria-hidden="true">'+Array.from({length:9},()=>'<i></i>').join('')+'</span>'+
          '<span class="home-stage-card-body"><span class="home-stage-number">'+st.number+' / '+st.id.toUpperCase()+'</span><b>'+st.name+'</b><small>'+st.short+'</small><em>'+st.meta+'</em></span>'+
          '<span class="home-stage-arrow" aria-hidden="true">↗</span>'+
        '</button>'
      ).join('')+'</div>'+
    '</section>'+
    '<section class="home-lower-grid">'+
      '<section class="home-smart-panel"><div class="home-smart-icon" aria-hidden="true"><span>✳</span></div><div class="home-smart-copy"><div class="home-mini-kicker">ADAPTIVE REVIEW</div><h2>Make your next practice count.</h2><p>Smart Practice selects an F2L case using your review history, accuracy, hints, and performance.</p><button class="btn primary" id="smartBtn" type="button">Start Smart F2L Review <span aria-hidden="true">→</span></button></div></section>'+
      '<section class="home-snapshot"><div class="home-mini-kicker">YOUR TRAINING SNAPSHOT</div><h2>Progress that matters.</h2><div class="home-snapshot-grid">'+
        '<a class="home-snapshot-item" href="#/progress"><span class="home-snapshot-label">F2L CORE</span><b>'+s.coreMastered+'<small> / '+s.coreTotal+'</small></b><span class="home-progress-track"><i style="width:'+(s.coreTotal?Math.round(s.coreMastered/s.coreTotal*100):0)+'%"></i></span><em>Cases mastered</em></a>'+
        '<a class="home-snapshot-item" href="#/progress"><span class="home-snapshot-label">OLL</span><b>'+oll.mastered+'<small> / '+oll.total+'</small></b><span class="home-progress-track"><i style="width:'+(oll.total?Math.round(oll.mastered/oll.total*100):0)+'%"></i></span><em>Algorithms mastered</em></a>'+
        '<a class="home-snapshot-item" href="#/progress"><span class="home-snapshot-label">PLL</span><b>'+pll.mastered+'<small> / '+pll.total+'</small></b><span class="home-progress-track"><i style="width:'+(pll.total?Math.round(pll.mastered/pll.total*100):0)+'%"></i></span><em>Algorithms mastered</em></a>'+
        '<a class="home-snapshot-item cross-snapshot" href="#/progress"><span class="home-snapshot-label">CROSS</span><b>'+cross.successes+'</b><em>Successful solves</em><small class="home-cross-note">'+cross.attempts+' attempts recorded</small></a>'+
      '</div><div class="home-snapshot-foot"><span>'+totalMastered+' / '+totalAlgorithms+' algorithm cases mastered</span><span>'+totalAttempts+' practice attempts</span></div></section>'+
    '</section>'+
    '<section class="home-footer-links"><a href="#/library"><span>▦</span><div><b>Algorithm Library</b><small>Browse every verified case</small></div><i>→</i></a><a href="#/progress"><span>↗</span><div><b>Full Progress Report</b><small>Review your practice history</small></div><i>→</i></a></section>';
  let cycle = buildCFOPDemoCycle();
  const fallbackF2L = L.verifiedCases().find(c => c.core) || L.verifiedCases()[0] || null;
  const fallbackOLL = OLL_DATA.allVerified()[0] || null;
  const fallbackPLL = PLL_DATA.allVerified()[0] || null;
  const view = mountCube($('#homeCubeHost'), { stage: 'cfop', slot: null, side: 'right' },
    E.solved(), { mode: 'full' });
  // Match the header icon's showcase camera while retaining the same CubeView drag interaction.
  view.setYaw(-38, 58); view.locked = false; view.turnOn = false;

  const stageInfo = [
    { id: 'cross', kicker: 'STAGE 01 · FOUNDATION', state: cycle ? cycle.entries[0] : E.solved(),
      solution: cycle ? cycle.solutions[0] : [], caseData: null,
      description: 'Start from a full scramble. Solve the four white edges on the bottom and match each side sticker to its centre.',
      stat: 'Intuitive solving · 4 edges' },
    { id: 'f2l', kicker: 'STAGE 02 · FIRST TWO LAYERS', state: cycle ? cycle.entries[1] : (fallbackF2L ? fallbackF2L.start : E.solved()),
      solution: cycle ? cycle.solutions[1] : [], caseData: cycle ? cycle.f2lCase : fallbackF2L,
      description: 'The white cross is complete. Pair each matching corner and edge, then insert all four pairs without breaking solved work.',
      stat: '58 verified cases' },
    { id: 'oll', kicker: 'STAGE 03 · ORIENT LAST LAYER', state: cycle ? cycle.entries[2] : (fallbackOLL ? fallbackOLL.start : E.solved()),
      solution: cycle ? cycle.solutions[2] : [], caseData: cycle ? cycle.ollCase : fallbackOLL,
      description: 'The cross and all four F2L pairs are solved. Orient every last-layer sticker to make the top face one colour.',
      stat: '2-Look + full OLL' },
    { id: 'pll', kicker: 'STAGE 04 · PERMUTE LAST LAYER', state: cycle ? cycle.entries[3] : (fallbackPLL ? fallbackPLL.start : E.solved()),
      solution: cycle ? cycle.solutions[3] : [], caseData: cycle ? cycle.pllCase : fallbackPLL,
      description: 'The first two layers and yellow face are complete. Permute the last-layer pieces to finish the cube.',
      stat: '2-Look + full PLL' }
  ];

  let activeIndex = -1, transitionToken = 0, previewBusy = false, homeDisposed = false;
  let idleScrambleToken = 0, idleMovePromise = null;
  let homePlan = [], homeCursor = 0;

  function updateStageCycle(nextCycle) {
    cycle = nextCycle;
    stageInfo[0].state = cycle.entries[0];
    stageInfo[0].solution = cycle.solutions[0].slice();
    stageInfo[0].caseData = null;
    stageInfo[1].state = cycle.entries[1];
    stageInfo[1].solution = cycle.solutions[1].slice();
    stageInfo[1].caseData = cycle.f2lCase;
    stageInfo[2].state = cycle.entries[2];
    stageInfo[2].solution = cycle.solutions[2].slice();
    stageInfo[2].caseData = cycle.ollCase;
    stageInfo[3].state = cycle.entries[3];
    stageInfo[3].solution = cycle.solutions[3].slice();
    stageInfo[3].caseData = cycle.pllCase;
  }

  function decorateFullCube() {
    view.caseRef = null;
    view.setDecor({
      mode: 'full', corner: false, edge: false, slot: false,
      cornerIds: new Set(), edgeIds: new Set(), slotSlots: new Set(), labels: false
    });
  }

  function decorateStage(index) {
    const info = stageInfo[index];
    const caseData = info.caseData;
    view.caseRef = null;
    if (index === 0) {
      view.setDecor({ mode: 'focus', corner: false, edge: true, slot: false,
        cornerIds: new Set(), edgeIds: new Set(E.CROSS.flatMap(pos => E.cubieSlots(pos))),
        slotSlots: new Set(), labels: false });
    } else if (index === 1 && caseData && caseData.slot) {
      const def = E.SLOT_DEFS[caseData.slot];
      view.caseRef = caseData;
      view.setDecor({ mode: 'focus', corner: true, edge: true, slot: true,
        cornerIds: new Set(E.cubieSlots(def.corner)), edgeIds: new Set(E.cubieSlots(def.edge)),
        slotSlots: new Set(E.targetPositions(info.state, caseData.slot)), labels: false });
    } else {
      view.setDecor({ mode: 'focus', corner: true, edge: true, slot: false,
        cornerIds: new Set(OLL_DATA.topCornerIds), edgeIds: new Set(OLL_DATA.topEdgeIds),
        slotSlots: new Set(), labels: false });
    }
  }

  function renderStage(index) {
    const info = stageInfo[index];
    const stage = stageDefs[index];
    activeIndex = index;
    decorateStage(index);
    $('#homeCubeBadge').textContent = stage.number + ' · ' + stage.name.toUpperCase();
    $('#homeStageKicker').textContent = info.kicker;
    $('#homeStageTitle').textContent = stage.short;
    $('#homeStageDescription').textContent = info.description;
    $('#homeStageStat').textContent = info.stat;
    $('#homeLearnLink').href = '#/learn?stage=' + stage.id;
    $('#homeLearnLink').textContent = 'Learn ' + stage.name;
    $('#homePracticeLink').href = '#/practice?stage=' + stage.id;
    $('#homeReplay').textContent = cycle ? 'Preview solution' : 'Preview unavailable';
    $('#homeReplay').disabled = !cycle || !info.solution.length;
    $('#homeCubeHost').setAttribute('aria-label', stage.name + ' entry state. Drag to rotate the cube.');
    $$('[data-home-stage]').forEach(button => {
      const selected = button.dataset.homeStage === stage.id;
      button.classList.toggle('active', selected);
      button.setAttribute('aria-pressed', String(selected));
    });
  }

  function setControlsDisabled(disabled) {
    $$('[data-home-stage]').forEach(button => { button.disabled = disabled; });
    $('#homeReplay').disabled = disabled || activeIndex < 0 || !cycle || !stageInfo[activeIndex].solution.length;
  }

  async function moveThrough(moves, token, duration = 130) {
    for (const move of moves) {
      if (token !== transitionToken || homeDisposed) return false;
      await view.move(move, duration);
    }
    return token === transitionToken && !homeDisposed;
  }

  async function selectStage(index) {
    if (previewBusy || homeDisposed || index < 0 || index >= stageInfo.length) return;
    if (index === activeIndex) return;
    if (!cycle) {
      toast('The verified CFOP stage sequence is unavailable.');
      return;
    }

    const token = ++transitionToken;
    idleScrambleToken++;
    previewBusy = true;
    setControlsDisabled(true);

    // Remove the focus presentation first. Keep every cubie visible during both transitions.
    decorateFullCube();
    const stage = stageDefs[index];
    $('#homeCubeBadge').textContent = 'FULL CUBE · TRANSITION';
    $('#homeStageKicker').textContent = 'BUILDING STAGE ' + stage.number;
    $('#homeStageTitle').textContent = 'Scrambling into ' + stage.name;
    $('#homeStageDescription').textContent = 'The full cube is completing its current CFOP cycle, then scrambling into the selected stage.';
    $('#homeStageStat').textContent = 'Full-cube sequence · animated turns';
    $('#homeCubeHost').setAttribute('aria-label', 'Full cube transitioning into the ' + stage.name + ' entry state.');
    $$('[data-home-stage]').forEach(button => {
      const selected = button.dataset.homeStage === stage.id;
      button.classList.toggle('active', selected);
      button.setAttribute('aria-pressed', String(selected));
    });

    try {
      // Let any turn already in progress finish so the move cursor remains exact.
      if (idleMovePromise) await idleMovePromise;
      if (token !== transitionToken || homeDisposed) return;

      // Finish the current icon-style CFOP cycle to a genuinely solved cube.
      // This makes switching away from a focused stage visibly return to a full cube first.
      while (homeCursor < homePlan.length) {
        if (token !== transitionToken || homeDisposed) return;
        const move = homePlan[homeCursor];
        const pending = view.move(move, 130);
        idleMovePromise = pending;
        await pending;
        if (idleMovePromise === pending) idleMovePromise = null;
        homeCursor++;
      }
      if (token !== transitionToken || homeDisposed) return;

      // Build a fresh verified scramble, then solve only the stages that precede the
      // selected one. The target is reached by legal animated moves, never by setState().
      const nextCycle = buildCFOPDemoCycle();
      if (!nextCycle) throw new Error('Unable to build a verified CFOP stage scramble.');
      updateStageCycle(nextCycle);
      homePlan = [...nextCycle.scrambleMoves, ...nextCycle.solutions.flat()];
      homeCursor = 0;
      const targetCursor = nextCycle.scrambleMoves.length +
        nextCycle.solutions.slice(0, index).reduce((total, moves) => total + moves.length, 0);
      const expectedState = nextCycle.entries[index];
      const reachedState = E.applySeq(E.solved(), homePlan.slice(0, targetCursor));
      if (!expectedState || !reachedState.every((value, position) => value === expectedState[position])) {
        throw new Error('The selected stage sequence did not validate against its expected cube state.');
      }

      while (homeCursor < targetCursor) {
        if (token !== transitionToken || homeDisposed) return;
        const move = homePlan[homeCursor];
        const pending = view.move(move, 130);
        idleMovePromise = pending;
        await pending;
        if (idleMovePromise === pending) idleMovePromise = null;
        homeCursor++;
      }

      if (token === transitionToken && !homeDisposed) {
        // Only now apply the focus-cube presentation, once the legal scramble/solve path ends.
        renderStage(index);
      }
    } catch (error) {
      console.warn('Home cube stage transition stopped:', error);
      if (token === transitionToken && !homeDisposed) {
        decorateFullCube();
        $('#homeCubeBadge').textContent = 'FULL CUBE · READY';
        $('#homeStageKicker').textContent = 'STAGE TRANSITION FAILED';
        $('#homeStageTitle').textContent = 'Could not build that stage';
        $('#homeStageDescription').textContent = 'The cube remains in full view. Select the stage again to retry.';
        $('#homeStageStat').textContent = 'Verified sequence check failed';
      }
    } finally {
      if (token === transitionToken && !homeDisposed) {
        previewBusy = false;
        setControlsDisabled(false);
      }
    }
  }

  async function previewStage() {
    if (activeIndex < 0 || !cycle || previewBusy || homeDisposed) return;
    const info = stageInfo[activeIndex];
    if (!info.solution.length) return;
    const token = ++transitionToken;
    previewBusy = true;
    const button = $('#homeReplay');
    button.textContent = 'Playing stage…';
    setControlsDisabled(true);
    try {
      if (!(await moveThrough(info.solution, token, 130))) return;
      await sleep(250);
      if (!(await moveThrough(E.invert(info.solution), token, 130))) return;
    } catch (error) {
      console.warn('Home cube solution preview stopped:', error);
    } finally {
      if (token === transitionToken && !homeDisposed) {
        previewBusy = false;
        renderStage(activeIndex);
        setControlsDisabled(false);
      }
    }
  }

  $$('[data-home-stage]').forEach(button => {
    button.onclick = () => selectStage(stageDefs.findIndex(stage => stage.id === button.dataset.homeStage));
  });
  $('#homeReplay').onclick = previewStage;
  $('#smartBtn').onclick = startSmart;

  // The explorer follows the same verified, full-cube animation loop as the header icon:
  // scramble, solve Cross, F2L, OLL and PLL, then repeat with a fresh Cross challenge.
  $('#homeCubeBadge').textContent = 'FULL CUBE · LIVE';
  $('#homeStageKicker').textContent = 'FULL CUBE · LIVE SCRAMBLE';
  $('#homeStageTitle').textContent = 'Explore the whole cube';
  $('#homeStageDescription').textContent = 'The full cube continuously runs a verified scramble and CFOP solve. Select a stage to watch it scramble into that stage’s entry pattern.';
  $('#homeStageStat').textContent = 'Randomized CFOP cycles';
  $('#homeLearnLink').href = '#/learn';
  $('#homeLearnLink').textContent = 'Choose a stage';
  $('#homePracticeLink').href = '#/practice';
  $('#homePracticeLink').textContent = 'Choose a stage';
  $('#homeReplay').textContent = 'Select a stage first';
  $('#homeReplay').disabled = true;
  $('#homeCubeHost').setAttribute('aria-label', 'Full cube running randomized CFOP scrambles. Drag to rotate. Select a stage to inspect its entry pattern.');

  const motionPreference = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  if (motionPreference && motionPreference.matches) {
    view.setState(E.solved());
  } else {
    const idleToken = ++idleScrambleToken;
    (async () => {
      while (!homeDisposed && activeIndex < 0 && idleToken === idleScrambleToken) {
        const activeCycle = buildCFOPDemoCycle();
        if (!activeCycle) {
          view.setState(E.solved());
          $('#homeStageTitle').textContent = 'Cube showcase unavailable';
          $('#homeStageDescription').textContent = 'The verified CFOP sequence could not be generated.';
          return;
        }

        cycle = activeCycle;
        view.setState(E.solved());
        decorateFullCube();
        homePlan = [...activeCycle.scrambleMoves, ...activeCycle.solutions.flat()];
        homeCursor = 0;
        const pauseAfter = new Set();
        let stageEnd = activeCycle.scrambleMoves.length;
        activeCycle.solutions.forEach(moves => {
          stageEnd += moves.length;
          pauseAfter.add(stageEnd);
        });

        while (homeCursor < homePlan.length) {
          if (homeDisposed || activeIndex >= 0 || idleToken !== idleScrambleToken) return;
          await waitForHeaderVisibility();
          if (homeDisposed || activeIndex >= 0 || idleToken !== idleScrambleToken) return;
          const pending = view.move(homePlan[homeCursor], 130);
          idleMovePromise = pending;
          await pending;
          if (idleMovePromise === pending) idleMovePromise = null;
          homeCursor++;
          if (homeDisposed || activeIndex >= 0 || idleToken !== idleScrambleToken) return;
          if (pauseAfter.has(homeCursor)) await sleep(250);
        }
        await sleep(900);
      }
    })().catch(error => console.warn('Home CFOP showcase stopped:', error));
  }
  onLeave(() => { homeDisposed = true; transitionToken++; idleScrambleToken++; });

}

function pLibrary(){
 app.innerHTML=`<div class="library-head"><div><div class="kicker">CFOP REFERENCE</div><h1 class="page-title">Algorithm Library</h1><p class="sub">One reference for all four CFOP stages. Cross is learned intuitively; F2L, OLL and PLL include verified case data.</p></div><span class="library-total" id="libraryCount"></span></div>
  <div class="library-toolbar library-toolbar-enhanced"><input id="librarySearch" type="search" placeholder="Search case, shape, or algorithm" aria-label="Search algorithms"><select id="libraryStage" aria-label="CFOP stage"><option value="">All stages</option><option value="cross">Cross</option><option value="f2l">F2L</option><option value="oll">OLL</option><option value="pll">PLL</option></select><select id="libraryDifficulty" aria-label="Difficulty"><option value="">All difficulties</option><option>Beginner</option><option>Intermediate</option><option>Advanced</option></select></div>
  <div class="row library-actions"><span class="muted small" id="libraryResults">Open a stage, then a folder to explore its cases.</span><span class="row"><button class="btn sm" id="libraryClear">Clear filters</button><button class="btn sm" id="libraryExpand">Expand all</button><button class="btn sm" id="libraryCollapse">Collapse all</button></span></div><div id="libraryFolders"></div>`;
 const search=$('#librarySearch'),difficulty=$('#libraryDifficulty'),stageFilterInput=$('#libraryStage'),host=$('#libraryFolders');
 let expandedStages=new Set(['cross','f2l','oll','pll']),expandedF2LGroups=new Set(),expandedOLLGroups=new Set(['oclL']),expandedPLLGroups=new Set(['edges']);
 function render(){
  const query=search.value.trim().toLowerCase(),diff=difficulty.value,stageFilter=stageFilterInput.value;
  const cases=(stageFilter&&stageFilter!=='f2l'?[]:L.CASES).filter(c=>(!query||[c.name,c.id,algText(c.alg),c.note||'',c.classId||''].join(' ').toLowerCase().includes(query))&&(!diff||c.difficulty===diff));
  const ollCases=(stageFilter&&stageFilter!=='oll'?[]:OLL_DATA.cases).filter(c=>!query||[c.name,c.id,c.algorithm,c.groupLabel,String(c.number)].join(' ').toLowerCase().includes(query));
  const edgeCases=(stageFilter&&stageFilter!=='oll'?[]:OLL_DATA.edgeCases).filter(c=>!query||[c.name,c.id,c.algorithm,c.groupLabel].join(' ').toLowerCase().includes(query));
  const pllCases=(stageFilter&&stageFilter!=='pll'?[]:PLL_DATA.cases).filter(c=>!query||[c.name,c.id,c.algorithm,c.groupLabel,c.shortName].join(' ').toLowerCase().includes(query));
  const active=!!(query||diff||stageFilter);
  const pieces=['A','B','C'].map(k=>({key:k,list:cases.filter(c=>c.category===k)}));
  const f2lGroups=pieces.filter(g=>g.list.length||!active).map(g=>`<details class="lib-group" data-group="${g.key}" ${expandedF2LGroups.has(g.key)?'open':''}><summary><span class="group-mark">${g.key}</span><span class="group-name"><b>${L.CATEGORIES[g.key]}</b><small>${g.key==='A'?'Identify and prepare pieces':g.key==='B'?'Connect the corner and edge':'Insert the completed pair'}</small></span><span class="group-count">${g.list.length}</span></summary><div class="cases">${g.list.map(caseCard).join('')||'<p class="muted small">No cases in this folder match the current filters.</p>'}</div></details>`).join('');
  const ocll=ollCases.filter(c=>c.twoLookStep===2);
  const twoLookMarkup=`<details class="lib-group oll-two-look" data-oll-special="two-look" open><summary><span class="group-mark">2L</span><span class="group-name"><b>Start here · 2-Look OLL</b><small>3 edge-orientation cases + 7 corner-orientation cases</small></span><span class="group-count">10</span></summary><div class="cases oll-card-grid">${edgeCases.map(ollCaseCard).join('')}${ocll.map(ollCaseCard).join('')}</div></details>`;
  const pllTwoLook=PLL_DATA.twoLookCases().filter(c=>pllCases.some(x=>x.id===c.id));
  const pllTwoLookMarkup=`<details class="lib-group pll-two-look" data-pll-special="two-look" open><summary><span class="group-mark">2L</span><span class="group-name"><b>Start here · 2-Look PLL</b><small>2 corner-permutation cases + 4 edge-permutation cases</small></span><span class="group-count">6</span></summary><div class="cases pll-card-grid">${pllTwoLook.map(pllCaseCard).join('')}</div></details>`;
  const pllGroups=PLL_DATA.groups().map(g=>{
    const list=g.items.filter(c=>pllCases.some(x=>x.id===c.id));
    if(active&&!list.length)return '';
    return `<details class="lib-group" data-pll-group="${g.id}" ${expandedPLLGroups.has(g.id)?'open':''}><summary><span class="group-mark">${g.label.slice(0,1)}</span><span class="group-name"><b>${g.label}</b><small>${g.description}</small></span><span class="group-count">${list.length}/${g.items.length}</span></summary><div class="cases pll-card-grid">${list.map(pllCaseCard).join('')||'<p class="muted small">No cases match the current search.</p>'}</div></details>`;
  }).join('');
  const shapeGroups=OLL_DATA.groups().map(g=>{
    const list=g.items.filter(c=>ollCases.some(x=>x.id===c.id));
    if(active&&!list.length)return '';
    return `<details class="lib-group" data-oll-group="${g.id}" ${expandedOLLGroups.has(g.id)?'open':''}><summary><span class="group-mark">${g.label.slice(0,1)}</span><span class="group-name"><b>${g.label}</b><small>${g.description}</small></span><span class="group-count">${list.length}/${g.items.length}</span></summary><div class="cases oll-card-grid">${list.map(ollCaseCard).join('')||'<p class="muted small">No cases match the current search.</p>'}</div></details>`;
  }).join('');
  host.innerHTML=`<details class="lib-stage" data-stage="cross" ${expandedStages.has('cross')?'open':''} ${stageFilter&&stageFilter!=='cross'?'hidden':''}><summary><span class="stage-index">01</span><span class="stage-name"><b>Cross</b><small>Build the four bottom edges and match each one to its side centre</small></span><span class="stage-count">4 edges · intuitive</span></summary><div class="lib-stage-body"><div class="cross-library-block"><div><h3>Cross fundamentals</h3><p class="muted small">There is no single Cross algorithm list: the solution depends on the scramble. Learn how to identify each white edge, plan its route, and solve all four while preserving the edges already placed.</p><div class="row"><a class="btn sm primary" href="#/learn?stage=cross">Learn Cross</a><a class="btn sm" href="#/practice?stage=cross">Practice Cross</a></div></div><div class="cross-library-stat"><b>4</b><small>edges to solve</small></div></div></div></details><details class="lib-stage" data-stage="f2l" ${expandedStages.has('f2l')?'open':''} ${stageFilter&&stageFilter!=='f2l'?'hidden':''}><summary><span class="stage-index">02</span><span class="stage-name"><b>F2L</b><small>First two layers · pair and insert all four corner-edge pairs</small></span><span class="stage-count">${cases.length} cases</span></summary><div class="lib-stage-body">${f2lGroups||'<p class="muted">No F2L cases match your search.</p>'}</div></details>
   <details class="lib-stage" data-stage="oll" ${expandedStages.has('oll')?'open':''} ${stageFilter&&stageFilter!=='oll'?'hidden':''}><summary><span class="stage-index">03</span><span class="stage-name"><b>OLL</b><small>Orient the last layer · 14 recognition groups</small></span><span class="stage-count">${ollCases.length}/57</span></summary><div class="lib-stage-body">${twoLookMarkup}${shapeGroups}</div></details>
   <details class="lib-stage" data-stage="pll" ${expandedStages.has('pll')?'open':''} ${stageFilter&&stageFilter!=='pll'?'hidden':''}><summary><span class="stage-index">04</span><span class="stage-name"><b>PLL</b><small>Permute the last layer · finish the cube</small></span><span class="stage-count">${pllCases.length}/21</span></summary><div class="lib-stage-body">${pllTwoLookMarkup}${pllGroups}</div></details>`;
  $('#libraryCount').textContent=`Cross · ${cases.length} F2L · ${ollCases.length} OLL · ${pllCases.length} PLL`;
   const shown= (stageFilter==='cross'?1:0)+(stageFilter==='f2l'?cases.length:!stageFilter?cases.length:0)+(stageFilter==='oll'?ollCases.length+edgeCases.length:!stageFilter?ollCases.length+edgeCases.length:0)+(stageFilter==='pll'?pllCases.length:!stageFilter?pllCases.length:0);
   $('#libraryResults').textContent=query||diff||stageFilter?shown+' matching '+(stageFilter?stageFilter.toUpperCase()+' items':'library items'):'Browse '+(cases.length+ollCases.length+edgeCases.length+pllCases.length)+' verified algorithm cases plus the intuitive Cross guide.';
  $$('details[data-stage]',host).forEach(d=>d.addEventListener('toggle',()=>{if(d.open)expandedStages.add(d.dataset.stage);else expandedStages.delete(d.dataset.stage);}));
  $$('details[data-group]',host).forEach(d=>d.addEventListener('toggle',()=>{if(d.open)expandedF2LGroups.add(d.dataset.group);else expandedF2LGroups.delete(d.dataset.group);}));
  $$('details[data-oll-group]',host).forEach(d=>d.addEventListener('toggle',()=>{if(d.open)expandedOLLGroups.add(d.dataset.ollGroup);else expandedOLLGroups.delete(d.dataset.ollGroup);}));
  $$('details[data-pll-group]',host).forEach(d=>d.addEventListener('toggle',()=>{if(d.open)expandedPLLGroups.add(d.dataset.pllGroup);else expandedPLLGroups.delete(d.dataset.pllGroup);}));
  hydrateCaseCubePreviews(host);hydrateOLLCasePreviews(host);hydratePLLCasePreviews(host);
 }
 search.oninput=render;difficulty.onchange=render;stageFilterInput.onchange=render;
  $('#libraryClear').onclick=()=>{search.value='';difficulty.value='';stageFilterInput.value='';render();};
 $('#libraryExpand').onclick=()=>{$$('details',host).forEach(d=>d.open=true);expandedStages.add('cross');expandedStages.add('f2l');expandedStages.add('oll');expandedStages.add('pll');['A','B','C'].forEach(k=>expandedF2LGroups.add(k));OLL_DATA.groups().forEach(g=>expandedOLLGroups.add(g.id));PLL_DATA.groups().forEach(g=>expandedPLLGroups.add(g.id));};
 $('#libraryCollapse').onclick=()=>{$$('details',host).forEach(d=>d.open=false);expandedStages.clear();expandedF2LGroups.clear();expandedOLLGroups.clear();expandedPLLGroups.clear();};
 render();
}
function startSmart() { const r = L.recommend(); if (!r) return toast('No verified cases available.'); nextReason = r.why; go(`/practice/run?case=${r.c.id}&mode=smart`); }

// ---------- levels ----------
function pLevels() { const s = L.summary(), cur = L.currentLevel();
  app.innerHTML = `<section class="page-intro level-intro"><div><div class="home-mini-kicker">STRUCTURED F2L PATH</div><h1 class="page-title">Levels</h1><p class="sub">Move from basic inserts to advanced F2L patterns with five focused learning levels. Each level shows its required cases and your current mastery.</p><small class="level-rule-note">Mastery rule: ${L.settings().mastery.noHint} successful solves without hints.</small></div><a class="btn primary" href="#/practice?stage=f2l">Open F2L practice →</a></section>
  <div class="stat-row level-summary"><div class="stat"><b>Level ${cur}</b><span>Current level</span></div><div class="stat"><b>${s.coreMastered}/${s.coreTotal}</b><span>Standard cases mastered</span></div><div class="stat"><b>${Math.round(s.completion * 100)}%</b><span>F2L core completion</span></div></div>
  <div class="bar"><i style="width:${Math.round(s.completion * 100)}%"></i></div>
  <div class="levels">${L.LEVELS.map(lv => { const p = L.levelProgress(lv.n), extras = L.levelExtras(lv.n);
    const cs = L.levelCases(lv.n);
    return `<section class="lvl ${p.complete ? 'done' : ''}"><div class="row" style="justify-content:space-between;align-items:flex-start"><div><div class="mono small" style="color:var(--accent);letter-spacing:.08em">LEVEL ${lv.n}</div><h3>${lv.name}</h3></div>
      <span class="chip ${p.complete ? 'ok' : 'acc'}">${p.complete ? 'Complete' : 'Available'}</span></div>
     <p class="muted small">${lv.blurb}</p>
     <div class="bar"><i style="width:${Math.round(p.pct * 100)}%"></i></div>
     <p class="small"><b>${p.mastered}</b> of ${p.total} cases mastered${lv.n < 5 ? ` \u00b7 ${p.need} needed to complete this level` : ''}</p>
     <div class="row"><button class="btn primary sm" data-pl="${lv.n}">Practice this level</button><button class="btn sm" data-wl="${lv.n}">Watch &amp; learn</button></div>
     <details class="fold" style="margin-top:8px"><summary>${cs.length} cases${extras.length ? ` + ${extras.length} extra variants` : ''}</summary><div class="lvcases">${cs.concat(extras).map(c => `<a href="#/learn/case/${c.id}" class="lvc"><span>${esc(c.name)}</span>${masteryChip(c.id)}</a>`).join('')}</div></details></section>`; }).join('')}</div>`;
  $$('[data-pl]').forEach(b => b.onclick = () => { pf.stage = 'f2l'; pf.type = 'level'; pf.level = b.dataset.pl; startRandom(); });
  $$('[data-wl]').forEach(b => b.onclick = () => { LF.level = b.dataset.wl === '5' ? '' : b.dataset.wl; go('/learn'); }); }


// ---------- learn ----------

const LF = { q: '', diff: '', mastery: '', slot: '', level: '', sort: 'default', groupBy:'white', white:'' };
const SLOT_NAMES = { FR: 'Front-right', FL: 'Front-left', BR: 'Back-right', BL: 'Back-left' };
const F2L_WHITE_ORDER=['U','F','R','L','B','D'];
const F2L_WHITE_META={
  U:{label:'White Up',short:'Up',description:'The corner’s white sticker faces upward.'},
  F:{label:'White Front',short:'Front',description:'The corner’s white sticker faces you.'},
  R:{label:'White Right',short:'Right',description:'The corner’s white sticker faces your right.'},
  L:{label:'White Left',short:'Left',description:'The corner’s white sticker faces your left.'},
  B:{label:'White Back',short:'Back',description:'The corner’s white sticker faces away from you.'},
  D:{label:'White Down',short:'Down',description:'The corner’s white sticker faces downward.'}
};
const F2L_ORIENTATION_CACHE=new Map();
const F2L_CANONICAL_ALG_CACHE=new Map();
function f2lSlotRotation(slot){
  return ({FR:[],FL:["y'"],BR:['y'],BL:['y2']})[slot]||[];
}
function f2lFaceMap(slot){
  const rotated=E.applySeq(E.solved(),f2lSlotRotation(slot)),map={};
  E.FACE_LETTERS.split('').forEach((face,index)=>{
    const normal=E.FACE_NORMALS[index],centre=E.slotAt(normal,normal);
    const currentSlot=rotated.findIndex(id=>id===centre);
    const faceIndex=E.FACE_NORMALS.findIndex(v=>E.same(v,E.SLOTS[currentSlot].normal));
    map[face]=E.FACE_LETTERS[faceIndex];
  });
  return map;
}
const F2L_FACE_MAPS={FR:f2lFaceMap('FR'),FL:f2lFaceMap('FL'),BR:f2lFaceMap('BR'),BL:f2lFaceMap('BL')};
function f2lCanonicalAlgorithm(c){
  if(F2L_CANONICAL_ALG_CACHE.has(c.id))return F2L_CANONICAL_ALG_CACHE.get(c.id);
  const map=F2L_FACE_MAPS[c.slot]||F2L_FACE_MAPS.FR;
  const moves=(c.alg||[]).map(move=>E.isRotation(move)?move:map[move[0]]+move.slice(1));
  F2L_CANONICAL_ALG_CACHE.set(c.id,moves);
  return moves;
}
function f2lCaseOrientation(c){
  if(F2L_ORIENTATION_CACHE.has(c.id))return F2L_ORIENTATION_CACHE.get(c.id);
  try{
    const state=E.applySeq(c.start,f2lSlotRotation(c.slot));
    const slot=E.SLOT_DEFS[c.slot];
    if(!slot)throw new Error('Unknown F2L target slot');
    const corner=E.locate(state,slot.corner),edge=E.locate(state,slot.edge);
    const white=corner.stickers.find(sticker=>sticker.color===3);
    if(!white)throw new Error('White corner sticker was not found');
    const faceIndex=E.FACE_NORMALS.findIndex(normal=>E.same(normal,white.normal));
    const whiteFace=E.FACE_LETTERS[faceIndex];
    const cornerLayer=E.layerOf(corner.pos),edgeLayer=E.layerOf(edge.pos);
    const delta=corner.pos.map((value,index)=>Math.abs(value-edge.pos[index]));
    const adjacent=delta.filter(Boolean).length===1&&delta.reduce((sum,value)=>sum+value,0)===1;
    let connected=adjacent;
    if(adjacent){
      for(const edgeSticker of edge.stickers){
        const cornerSticker=corner.stickers.find(sticker=>E.same(sticker.normal,edgeSticker.normal));
        if(!cornerSticker||cornerSticker.color!==edgeSticker.color)connected=false;
      }
    }
    const cornerInSlot=E.same(corner.pos,E.SLOT_DEFS.FR.corner);
    const edgeInSlot=E.same(edge.pos,E.SLOT_DEFS.FR.edge);
    let relationship='Other placement';
    if(cornerInSlot&&edgeInSlot)relationship='Both pieces in target slot';
    else if(cornerInSlot)relationship='Corner in target slot';
    else if(edgeInSlot)relationship='Edge in target slot';
    else if(cornerLayer==='top'&&edgeLayer==='top'){
      relationship=connected?'Connected pair on top':adjacent?'Adjacent, colours do not match':'Separated on top';
    }
    const profile={whiteFace,whiteLabel:(F2L_WHITE_META[whiteFace]||{}).label||'Unknown white direction',
      cornerLayer,edgeLayer,cornerInSlot,edgeInSlot,adjacent,connected,relationship,
      positionLabel:'Corner '+cornerLayer+' · Edge '+edgeLayer};
    F2L_ORIENTATION_CACHE.set(c.id,profile);
    return profile;
  }catch(error){
    const fallback={whiteFace:null,whiteLabel:'White direction unknown',cornerLayer:'unknown',edgeLayer:'unknown',
      cornerInSlot:false,edgeInSlot:false,adjacent:false,connected:false,relationship:'Unclassified placement',
      positionLabel:'Position not classified'};
    F2L_ORIENTATION_CACHE.set(c.id,fallback);
    console.warn('Unable to classify F2L case '+c.id,error);
    return fallback;
  }
}
const F2L_COMMON_MOVE_PATTERNS=(()=>{
  const counts=new Map();
  L.verifiedCases().forEach(c=>{
    const segments=[];let current=[];
    f2lCanonicalAlgorithm(c).forEach(move=>{
      if(E.isRotation(move)){if(current.length)segments.push(current);current=[];}
      else current.push(move);
    });
    if(current.length)segments.push(current);
    const seen=new Set();
    segments.forEach(segment=>{
      for(let i=0;i<=segment.length-3;i++)seen.add(segment.slice(i,i+3).join(' '));
    });
    seen.forEach(pattern=>counts.set(pattern,(counts.get(pattern)||0)+1));
  });
  return [...counts].filter(([,count])=>count>=3).map(([moves,count])=>({moves,count}))
    .sort((a,b)=>b.count-a.count||a.moves.localeCompare(b.moves));
})();
function f2lCommonMovePattern(c){
  const segments=[];let current=[];
  f2lCanonicalAlgorithm(c).forEach(move=>{
    if(E.isRotation(move)){if(current.length)segments.push(current);current=[];}
    else current.push(move);
  });
  if(current.length)segments.push(current);
  const present=new Set();
  segments.forEach(segment=>{for(let i=0;i<=segment.length-3;i++)present.add(segment.slice(i,i+3).join(' '));});
  return F2L_COMMON_MOVE_PATTERNS.find(pattern=>present.has(pattern.moves))||null;
}

function caseCard(c) { const st = L.caseStats(c.id), alts = c.algs.length - 1, orientation=f2lCaseOrientation(c), pattern=f2lCommonMovePattern(c);
  return '<a class="casecard casecard-visual" href="#/learn/case/' + c.id + '">' +
    '<div class="casecard-head"><strong>' + esc(c.name) + '</strong>' + masteryChip(c.id) + '</div>' +
    '<div class="casecard-info"><div class="alg">' + esc(algText(c.alg)) + '</div>' +
    '<div class="muted small case-meta">' + c.moves + ' moves · ' + (SLOT_NAMES[c.slot] || c.slot) + ' slot · ' + esc(orientation.positionLabel) + ' · ' + esc(orientation.relationship) +
      (st.attempts ? ' · ' + pct(st.accuracy) + ' (' + st.successes + '/' + st.attempts + ')' : '') + '</div>' +
    '<div class="chips">' + diffChip(c.difficulty) +
      (c.core || c.level ? '<span class="chip">Level ' + c.level + '</span>' : '') +
      (orientation.whiteFace ? '<span class="chip acc">'+esc(orientation.whiteLabel)+'</span>' : '<span class="chip bad">White direction unknown</span>') +
      (pattern ? '<span class="chip" title="Shown in the front-right reference frame after normalizing the target slot; appears in '+pattern.count+' verified F2L solutions">Shared FR segment · '+esc(pattern.moves)+' ('+pattern.count+')</span>' : '') +
      (c.tag === 'flowchart' ? '<span class="chip acc">From the flowchart</span>' : c.core ? '<span class="chip">Standard case ' + c.classId + '</span>' : '<span class="chip">Additional standard' + (c.classId ? ' · same case as ' + c.classId : '') + '</span>') +
      (alts > 0 ? '<span class="chip ok">+' + alts + ' verified alternative' + (alts > 1 ? 's' : '') + '</span>' : '') +
      (c.verified ? '' : '<span class="chip bad">Unverified: not playable</span>') + '</div></div>' +
    '<div class="casecard-preview"><div class="case-cube-host" data-cube-case="' + c.id + '" aria-hidden="true"></div></div>' +
    '</a>';
}
function libFilter() { const rank = c => { const s = L.caseStats(c.id); return s.attempts ? (s.accuracy - Math.min(.3, s.hints / (s.attempts * 10))) : 2; };
  let cs = L.CASES.filter(c => (!LF.q || [c.name, c.id, algText(c.alg), c.note || '', c.classId || '', c.category || ''].join(' ').toLowerCase().includes(LF.q.toLowerCase())) && (!LF.diff || c.difficulty === LF.diff) && (!LF.slot || c.slot === LF.slot) && (!LF.level || (LF.level === '5' ? !!c.core : String(c.level) === LF.level)) && (!LF.mastery || L.masteryStatus(c.id) === LF.mastery) && (!LF.white || f2lCaseOrientation(c).whiteFace === LF.white));
  if (LF.sort === 'weak') cs = cs.slice().sort((a, b) => rank(a) - rank(b));
  else if (LF.sort === 'recent') cs = cs.slice().sort((a, b) => (L.caseStats(b.id).last || 0) - (L.caseStats(a.id).last || 0));
  else if (LF.sort === 'moves') cs = cs.slice().sort((a, b) => a.moves - b.moves);
  if (LF.groupBy === 'white') { const rank=Object.fromEntries(F2L_WHITE_ORDER.map((face,index)=>[face,index])); cs=cs.slice().sort((a,b)=>(rank[f2lCaseOrientation(a).whiteFace]??99)-(rank[f2lCaseOrientation(b).whiteFace]??99)); }
  return cs; }
function libBody() { const cs = libFilter(), small = !matchMedia('(min-width:981px)').matches, active = !!(LF.q || LF.diff || LF.mastery || LF.slot || LF.level); let h = '', first = true;
  for (const k of ['A', 'B', 'C']) { const list = cs.filter(c => c.category === k); if (!list.length && active) continue;
    h += `<details class="cat" ${!small || first || active ? 'open' : ''}><summary>${k}: ${L.CATEGORIES[k]} <span class="muted small">(${list.length})</span></summary><div class="cases">${list.map(caseCard).join('') || '<p class="muted">No verified cases in this stage yet.</p>'}</div></details>`; if (list.length) first = false; }
  return h || '<p class="muted" style="margin-top:14px">No cases match these filters.</p>'; }

function mountPageCubePreview(host,config) {
  const anchor=host.querySelector(config.anchor||'.learn-stage-head');
  if(!anchor||!config.caseData||!Array.isArray(config.state)||config.state.length!==54)return null;
  const id='pageCubePreview-'+config.stage;
  const section=document.createElement('section');
  section.className='page-cube-preview page-cube-preview-'+config.stage+(config.context==='practice'?' is-practice':'');
  const moves=Array.isArray(config.moves)?config.moves:[];
  const algorithm=moves.length?esc(algText(moves)):'Rotate the cube to inspect the target state';
  section.innerHTML=
    '<div class="page-cube-art"><div class="page-cube-art-head"><span><i></i> INTERACTIVE CUBE PREVIEW</span><b>'+esc(config.badge||config.stage.toUpperCase())+'</b></div>'+
    '<div class="page-cube-art-host" id="'+id+'" aria-label="Interactive 3D Rubik’s Cube. Drag to rotate."></div>'+
    '<div class="page-cube-art-hint">Drag to rotate <i></i> Pinch or scroll to inspect</div></div>'+
    '<div class="page-cube-art-copy"><div class="home-mini-kicker">'+esc(config.eyebrow||'STAGE PREVIEW')+'</div>'+
    '<h3>'+esc(config.title||'Explore the cube state')+'</h3><p>'+esc(config.description||'Inspect the highlighted pieces before you begin.')+'</p>'+
    '<div class="page-cube-art-alg">'+algorithm+'</div>'+
    '<div class="row page-cube-art-actions"><button type="button" class="btn primary sm" id="'+id+'Play" '+(!moves.length?'disabled':'')+'>'+(moves.length?'Play example':'No fixed algorithm')+'</button><button type="button" class="btn sm" id="'+id+'Reset">Reset view</button></div>'+
    '<small class="page-cube-art-note">'+esc(config.note||'Verified example state · shared CFOP cube engine')+'</small></div>';
  anchor.insertAdjacentElement(config.placement||'afterend',section);
  const view=mountCube($('#'+id,section),config.caseData,config.state,{mode:'focus'});
  view.setYaw(-38,config.face==='D'?62:-28);
  if(config.stage==='cross'){
    view.caseRef=null;
    view.setDecor({mode:'focus',corner:false,edge:true,slot:false,cornerIds:new Set(),edgeIds:new Set(E.CROSS.flatMap(pos=>E.cubieSlots(pos))),slotSlots:new Set(),labels:false});
  }
  const play=$('#'+id+'Play',section),reset=$('#'+id+'Reset',section);
  let busy=false,cancelled=false,token=0;
  play.onclick=async()=>{
    if(!moves.length||busy||cancelled)return;
    busy=true;const current=++token;play.disabled=true;reset.disabled=true;play.textContent='Playing example…';
    setCube(view,config.state);
    try{
      for(const move of moves){
        if(cancelled||current!==token)break;
        await view.move(move,Math.max(220,Math.min(420,speedMs()*.55)));
      }
    }catch(error){console.warn('Stage preview interrupted:',error);}
    if(!cancelled&&current===token){busy=false;play.disabled=false;reset.disabled=false;play.textContent='Replay example';}
  };
  reset.onclick=()=>{
    if(cancelled||busy)return;
    token++;setCube(view,config.state);view.setYaw(-38,config.face==='D'?62:-28);
    play.disabled=!moves.length;play.textContent=moves.length?'Play example':'No fixed algorithm';
  };
  onLeave(()=>{cancelled=true;token++;});
  return {view,section};
}


const F2L_SEQUENCE_STORAGE_KEY = 'cfop.f2l.guided-sequence.v1';
function readF2LSequenceStore() {
  try {
    const parsed = JSON.parse(localStorage.getItem(F2L_SEQUENCE_STORAGE_KEY) || '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (error) { return {}; }
}
function writeF2LSequenceStore(data) {
  try { localStorage.setItem(F2L_SEQUENCE_STORAGE_KEY, JSON.stringify(data)); } catch (error) { console.warn('Unable to save F2L learning position:', error); }
}
function f2lOrderCases(order) {
  return ['A','B','C'].includes(order) ? L.verifiedCases().filter(c => c.category === order) : [];
}
function f2lOrderState(order, casesIn) {
  const cases = casesIn || f2lOrderCases(order), data = readF2LSequenceStore(), saved = data[order] || {};
  const validIds = new Set(cases.map(c => c.id));
  const completed = [...new Set((Array.isArray(saved.completed) ? saved.completed : []).filter(id => validIds.has(id)))];
  const total = cases.length;
  const rawIndex = Number.isInteger(saved.index) ? saved.index : 0;
  const index = total ? Math.max(0, Math.min(total, rawIndex)) : 0;
  return { order, cases, total, index, completed, started: !!saved.started || completed.length > 0 || index > 0, remaining: Math.max(0, total - completed.length), percent: total ? Math.round(completed.length / total * 100) : 0 };
}
function saveF2LOrderState(order, patch) {
  const data = readF2LSequenceStore(), prior = data[order] && typeof data[order] === 'object' ? data[order] : {};
  data[order] = { ...prior, ...patch, updatedAt: Date.now() };
  writeF2LSequenceStore(data);
  return f2lOrderState(order);
}
function openF2LOrder(order, resume) {
  const cases = f2lOrderCases(order);
  if (!cases.length) return;
  const state = f2lOrderState(order, cases);
  let index = resume ? state.index : 0;
  if (index >= cases.length) index = 0;
  if (!resume) saveF2LOrderState(order, { index: 0, completed: [], started: false });
  else saveF2LOrderState(order, { index, started: state.started });
  go('/learn/case/' + cases[index].id + '?order=' + order + '&index=' + index);
}
function moveF2LOrder(order, currentIndex, direction, tab = 'watch') {
  const cases = f2lOrderCases(order);
  if (!cases.length) return go('/learn?stage=f2l&restore=1');
  const practiceParam = tab === 'practice' ? '&tab=practice' : '';
  const index = Math.max(0, Math.min(cases.length - 1, currentIndex));
  const state = f2lOrderState(order, cases);
  const completed = new Set(state.completed);
  if (direction > 0) {
    completed.add(cases[index].id);
    const nextIndex = index + 1;
    saveF2LOrderState(order, { index: nextIndex, completed: [...completed] });
    if (nextIndex >= cases.length) {
      toast(order === 'C' ? 'All three guided F2L orders are complete. You can review any order.' : 'Order ' + order + ' complete. Continue to Order ' + (order === 'A' ? 'B' : 'C') + '.');
      return go('/learn?stage=f2l&restore=1&orderComplete=' + order);
    }
    return go('/learn/case/' + cases[nextIndex].id + '?order=' + order + '&index=' + nextIndex + practiceParam);
  }
  const previousIndex = Math.max(0, index - 1);
  saveF2LOrderState(order, { index: previousIndex });
  go('/learn/case/' + cases[previousIndex].id + '?order=' + order + '&index=' + previousIndex + practiceParam);
}


const F2L_LIBRARY_QUEUES_KEY='cfop.f2l.library-queues.v1';
function readF2LLibraryQueues(){
  try{const value=JSON.parse(localStorage.getItem(F2L_LIBRARY_QUEUES_KEY)||'{}');return value&&typeof value==='object'?value:{};}
  catch(error){return {};}
}
function writeF2LLibraryQueues(value){
  try{localStorage.setItem(F2L_LIBRARY_QUEUES_KEY,JSON.stringify(value));}
  catch(error){console.warn('Unable to save filtered F2L learning progress:',error);}
}
function f2lLibraryQueueSignature(ids){
  let hash=2166136261;
  const source=ids.join('|');
  for(let i=0;i<source.length;i++){hash^=source.charCodeAt(i);hash=Math.imul(hash,16777619);}
  return 'f2lq-'+(hash>>>0).toString(36);
}
function f2lLibraryQueueState(signature){
  if(!signature)return null;
  const saved=readF2LLibraryQueues()[signature];
  if(!saved||!Array.isArray(saved.caseIds))return null;
  const byId=new Map(L.verifiedCases().map(c=>[c.id,c]));
  const cases=saved.caseIds.map(id=>byId.get(id)).filter(Boolean);
  const ids=cases.map(c=>c.id),validIds=new Set(ids);
  const completed=[...new Set((Array.isArray(saved.completed)?saved.completed:[]).filter(id=>validIds.has(id)))];
  const total=cases.length,rawIndex=Number.isInteger(saved.index)?saved.index:0;
  const index=total?Math.max(0,Math.min(total,rawIndex)):0;
  return {...saved,signature,cases,caseIds:ids,total,index,completed,
    started:!!saved.started||completed.length>0||index>0,
    remaining:Math.max(0,total-completed.length),
    percent:total?Math.round(completed.length/total*100):0};
}
function saveF2LLibraryQueue(signature,patch){
  const queues=readF2LLibraryQueues(),prior=queues[signature]&&typeof queues[signature]==='object'?queues[signature]:{};
  queues[signature]={...prior,...patch,updatedAt:Date.now()};
  writeF2LLibraryQueues(queues);
  return f2lLibraryQueueState(signature);
}
function f2lLibraryFilterTitle(){
  const parts=[];
  if(LF.level){const level=LF.level==='5'?'F2L Mastery':(L.LEVELS.find(x=>String(x.n)===LF.level)?.name||'Level '+LF.level);parts.push(level);}
  if(LF.diff)parts.push(LF.diff);
  if(LF.mastery)parts.push(LF.mastery);
  if(LF.slot)parts.push(SLOT_NAMES[LF.slot]||LF.slot);
  if(LF.white)parts.push((F2L_WHITE_META[LF.white]||{}).label||'White '+LF.white);
  if(LF.q)parts.push('Search: '+LF.q.trim());
  return parts.join(' · ')||'All F2L cases';
}
function openF2LLibraryQueue(cases,title,resume){
  const items=[...new Map((cases||[]).filter(c=>c&&c.verified&&L.byId(c.id)).map(c=>[c.id,c])).values()];
  if(!items.length){toast('No verified cases match these filters.');return;}
  const ids=items.map(c=>c.id),signature=f2lLibraryQueueSignature(ids);
  let state=f2lLibraryQueueState(signature);
  if(!resume||!state||state.caseIds.join('|')!==ids.join('|')){
    saveF2LLibraryQueue(signature,{title,caseIds:ids,index:0,completed:[],started:true});
    state=f2lLibraryQueueState(signature);
  }else{
    let index=state.index;
    if(index>=state.total)index=0;
    saveF2LLibraryQueue(signature,{title,index,started:true});
    state=f2lLibraryQueueState(signature);
  }
  if(!state||!state.total)return;
  go('/learn/case/'+state.cases[state.index].id+'?queue=library&queueId='+signature);
}
function moveF2LLibraryQueue(signature,currentIndex,direction,tab='watch'){
  const state=f2lLibraryQueueState(signature);
  if(!state||!state.total){toast('This filtered learning list is no longer available.');return go('/learn?stage=f2l&restore=1');}
  const practiceParam=tab==='practice'?'&tab=practice':'';
  const index=Math.max(0,Math.min(state.total-1,currentIndex));
  const completed=new Set(state.completed);
  if(direction>0){
    completed.add(state.caseIds[index]);
    const nextIndex=index+1;
    saveF2LLibraryQueue(signature,{index:nextIndex,completed:[...completed],started:true});
    if(nextIndex>=state.total){
      toast('You completed all '+state.total+' '+state.title+' lessons.');
      return go('/learn?stage=f2l&restore=1&queueComplete='+signature);
    }
    return go('/learn/case/'+state.caseIds[nextIndex]+'?queue=library&queueId='+signature+practiceParam);
  }
  const previousIndex=Math.max(0,index-1);
  saveF2LLibraryQueue(signature,{index:previousIndex,started:true});
  go('/learn/case/'+state.caseIds[previousIndex]+'?queue=library&queueId='+signature+practiceParam);
}

function pLearn(parts, q) {
  if (parts[1] === 'case') return pCase(parts[2], q);
  if (parts[1] === 'oll') return pOLLCase(parts[2]);
  if (parts[1] === 'pll') return pPLLCase(parts[2]);
  const stageValue = (q.get('stage') || 'f2l').toLowerCase();
  const stage = ['cross','f2l','oll','pll'].includes(stageValue) ? stageValue : 'f2l';
  const tab = q.get('tab') === 'moves' ? 'moves' : 'cases';
  const slots = [...new Set(L.CASES.map(c => c.slot))];
  const opt = (v, t, cur) => `<option value="${v}" ${cur === v ? 'selected' : ''}>${t}</option>`;
  const coreTotal = L.CASES.filter(c => c.core && c.verified).length;
  const coreMastered = L.CASES.filter(c => c.core && c.verified && L.masteryStatus(c.id) === 'Mastered').length;
  const verifiedTotal = L.verifiedCases().length;

  app.innerHTML = `<div class="learn-head">
    <div><div class="kicker">THE CFOP METHOD</div><h1 class="page-title">Learn CFOP</h1>
      <p class="sub">Follow the method in order, understand each stage, and learn the algorithms with guided practice.</p></div>
    <a class="btn sm" href="#/library">Open Library</a>
   </div>
   <div class="stage-switch" role="tablist" aria-label="CFOP stages">
    <button type="button" data-stage="cross"><b>01</b><span>Cross<small>White cross</small></span><em>4 edges</em></button>
    <button type="button" data-stage="f2l" class="${stage === 'f2l' ? 'on' : ''}" aria-selected="${stage === 'f2l'}"><b>02</b><span>F2L<small>First two layers</small></span><em>${coreMastered}/${coreTotal}</em></button>
    <button type="button" data-stage="oll" class="${stage === 'oll' ? 'on' : ''}" aria-selected="${stage === 'oll'}"><b>03</b><span>OLL<small>Orient last layer</small></span><em>${OLL_DATA.summary().mastered}/57 mastered</em></button>
    <button type="button" data-stage="pll" class="${stage === 'pll' ? 'on' : ''}" aria-selected="${stage === 'pll'}"><b>04</b><span>PLL<small>Permute last layer</small></span><em>${PLL_DATA.summary().mastered}/21 mastered</em></button>
   </div>
   <div id="learnStage"></div>`;

  $$('[data-stage]').forEach(b => b.onclick = () => go('/learn?stage=' + b.dataset.stage));
  const crossStageTab=$('[data-stage="cross"]'); if(crossStageTab) { crossStageTab.classList.toggle('on',stage==='cross'); crossStageTab.setAttribute('aria-selected',String(stage==='cross')); }
  const host = $('#learnStage');


  function renderCross() {
    const stats=CROSS_TRAINER.summary();
    CROSS_TRAINER.markSeen();
    host.innerHTML='<section class="learn-stage-head">'+
      '<div><div class="kicker">STAGE 01 · THE FOUNDATION</div><h2>Cross: build the first four solved edges</h2>'+
      '<p class="muted">Create a white cross on the bottom face. Each white edge must also match the colour of the side centre beside it. A white plus alone is not enough.</p></div>'+
      '<div class="learn-progress"><b>'+stats.successes+'/'+stats.attempts+'</b><span>successful Cross solves</span><div class="bar"><i style="width:'+(stats.accuracy===null?0:stats.accuracy*100)+'%"></i></div><small class="muted">'+(stats.bestTime?'Best: '+fmt(stats.bestTime):'No timed solve yet')+'</small></div>'+
    '</section>'+
    '<div class="cross-learn-layout">'+
      '<section class="oll-lesson-block cross-visual-panel"><div class="oll-block-head"><div><div class="kicker">THE TARGET</div><h3>White on D, side colours aligned</h3><p class="muted small">The four edge pieces sit around the white centre on the bottom face.</p></div><span class="chip ok">4 edges</span></div><div id="crossLearnCube" class="cross-learn-cube"></div><div class="cross-targets">'+
      [{id:'DF',name:'White + Blue',face:'Front'},{id:'DR',name:'White + Red',face:'Right'},{id:'DB',name:'White + Green',face:'Back'},{id:'DL',name:'White + Orange',face:'Left'}].map(x=>'<div class="cross-target"><b>'+x.id+'</b><span>'+x.name+'</span><small>Match the '+x.face.toLowerCase()+' centre</small></div>').join('')+
      '</div></section>'+
      '<section class="oll-lesson-block"><div class="kicker">LEARN THE METHOD</div><h3>Think in pieces, not algorithms</h3>'+
      '<ol class="cross-steps">'+
      '<li><b>Identify an edge</b><p>Find a piece with white and one other colour. Its second colour tells you which side centre it must meet.</p></li>'+
      '<li><b>Choose its destination</b><p>White–blue belongs between the white and blue centres; white–red belongs between white and red, and so on.</p></li>'+
      '<li><b>Plan its route</b><p>Track where the edge is now and how it is oriented. Bring it into position without breaking edges you have already solved.</p></li>'+
      '<li><b>Check both stickers</b><p>White must face down on D, and the other sticker must line up with its matching side centre. Repeat until all four are correct.</p></li>'+
      '</ol><div class="lesson-callout"><b>Beginner tip</b><p>At first, solve one edge at a time. As you improve, inspect all four edges before turning and look for pairs of moves that solve more than one edge efficiently.</p></div>'+
      '<a class="btn primary" href="#/practice?stage=cross">Start interactive Cross practice</a></section>'+
    '</div>'+
    '<section class="cross-concepts"><div><b>White cross solved</b><p class="muted small">All four cross edges are in their correct slots and side colours match their centres.</p></div><div><b>Not solved yet</b><p class="muted small">A white edge is flipped, in the wrong slot, or its side sticker does not match the adjacent centre.</p></div><div><b>Ready for F2L</b><p class="muted small">Keep the completed Cross on the bottom while pairing and inserting the four corner-edge pairs.</p></div></section>'+
    '<div class="row" style="justify-content:flex-end;margin-top:16px"><a class="btn primary" href="#/learn?stage=f2l">Continue to F2L →</a></div>';
    const cube=mountCube($('#crossLearnCube',host),{stage:'cross',slot:null,side:'right'},E.solved(),{mode:'full'});
    cube.setYaw(-38,62);
    cube.setDecor({mode:'full',cornerIds:new Set(),edgeIds:new Set(E.CROSS.flatMap(pos=>E.cubieSlots(pos))),slotSlots:new Set(),slot:false,labels:false});
  }

  function renderF2L() {
    const groupKeys=['A','B','C'];
    const counts=Object.fromEntries(groupKeys.map(key=>{
      const all=L.verifiedCases().filter(c=>c.category===key);
      const standard=all.filter(c=>c.core);
      const mastered=standard.filter(c=>L.masteryStatus(c.id)==='Mastered').length;
      return [key,{all:all.length,standard:standard.length,mastered,sequence:f2lOrderState(key,all)}];
    }));
    const steps=[
      {key:'A',title:'Find and prepare',subtitle:'Identify the matching corner and edge',body:'Locate a corner and the edge that share the two side colours of the target slot. Bring both pieces into the top layer while keeping the Cross and any solved pairs intact.',checks:['Identify the target slot from its two side centres.','Find the corner and matching edge by colour, not by where they happen to sit.','Check each piece’s orientation before pairing.']},
      {key:'B',title:'Set up the pair',subtitle:'Connect the pieces in the correct orientation',body:'Position the corner and edge above their target slot. Join them into a pair without twisting the corner or blocking the slot.',checks:['Use U turns to line the pieces up.','Join the pieces so their shared colours match.','If they are separated or misoriented, set them up before inserting.']},
      {key:'C',title:'Insert the pair',subtitle:'Place the connected pair into its slot',body:'Open the target slot, move the pair into position, then close the slot. Protect the Cross and all pairs you have already solved.',checks:['Confirm the pair is above the matching front/right or front/left slot.','Open the slot before moving the pair down.','Check that the pair is solved and the earlier work is preserved.']}
    ];
    const methodCards=steps.map((step,i)=>{
       const seq=counts[step.key].sequence, completed=seq.completed.length;
       const buttonLabel=seq.index>=seq.total?'Review Order '+step.key:seq.started?'Continue · Algorithm '+(seq.index+1):'Start Order '+step.key;
       return '<section class="oll-lesson-block f2l-method-card"><div class="oll-block-head"><div><div class="kicker">STEP 0'+(i+1)+' · GROUP '+step.key+'</div><h3>'+step.title+'</h3><p class="muted small">'+step.subtitle+'</p></div><span class="chip">'+seq.total+' algorithms</span></div><p>'+step.body+'</p><ul class="f2l-step-checks">'+step.checks.map(x=>'<li>'+x+'</li>').join('')+'</ul><div class="f2l-method-progress"><b>'+counts[step.key].mastered+'/'+counts[step.key].standard+'</b><span>standard cases mastered</span><i><em style="width:'+(counts[step.key].standard?counts[step.key].mastered/counts[step.key].standard*100:0)+'%"></em></i></div><div class="f2l-order-progress"><div><b>Guided learning</b><span>'+completed+' / '+seq.total+' completed · '+seq.remaining+' to go</span></div><i><em style="width:'+seq.percent+'%"></em></i></div><div class="f2l-order-actions"><button class="btn primary sm" type="button" data-f2l-order-start="'+step.key+'" data-resume="1">'+buttonLabel+'</button>'+(seq.started?'<button class="btn sm" type="button" data-f2l-order-start="'+step.key+'" data-resume="0">Start over</button>':'')+'</div></section>';
     }).join('');
    const groupTips={
      A:'Focus on where the two pieces are and how they are oriented. Do not rush to insert them before you have identified the correct pair.',
      B:'The shared colours must match when the pieces touch. A connected pair is not necessarily ready to insert until it is above the correct slot.',
      C:'The slot must match both side-centre colours. Open it, insert the pair, and check that the Cross and previously solved pairs remain solved.'
    };
    host.innerHTML='<section class="learn-stage-head">'+
      '<div><div class="kicker">STAGE 02 · FIRST TWO LAYERS</div><h2>F2L: pair, align, and insert</h2><p class="muted">Solve the four corner-edge pairs one at a time. Keep the Cross on the bottom, build each pair above its matching slot, then insert it without disturbing solved work.</p></div>'+
      '<div class="learn-progress"><b>'+coreMastered+'/'+coreTotal+'</b><span>standard F2L cases mastered</span><div class="bar"><i style="width:'+(coreTotal?coreMastered/coreTotal*100:0)+'%"></i></div><small class="muted">'+verifiedTotal+' verified cases in the F2L library</small></div>'+
    '</section>'+
    '<div class="lesson-callout f2l-start-callout"><div><b>Recommended learning order: A → B → C</b><p>Begin with Order A, then continue through B and C. Each order opens its first algorithm, gives you a Next algorithm button, and remembers your position when you return.</p></div><div class="row"><button class="btn primary sm" type="button" data-f2l-order-start="A" data-resume="1">'+(counts.A.sequence.index>=counts.A.sequence.total?'Review Order A':counts.A.sequence.started?'Continue Order A · #'+(counts.A.sequence.index+1):'Start Order A')+'</button><a class="btn sm" href="#/learn?stage=f2l&tab=moves">Move guide</a></div></div>'+
    '<div class="f2l-method-grid">'+methodCards+'</div>'+
    '<div class="tabs f2l-learn-tabs" style="margin-top:20px"><button class="'+(tab==='cases'?'on':'')+'" data-t="cases">Case lessons</button><button class="'+(tab==='moves'?'on':'')+'" data-t="moves">Move guide</button></div>'+
    (tab==='moves'?'<div id="learnMoveBody"></div>':
      '<section class="oll-full-library f2l-case-library"><div class="oll-block-head"><div><div class="kicker">F2L CASE LIBRARY</div><h2 id="f2lLibraryHeading">Explore by white sticker direction</h2><p class="muted small" id="f2lLibraryDescription">Cases are grouped by the direction the corner’s white sticker faces after the target slot is aligned to front-right. A/B/C remains available as an alternate learning order.</p></div><span class="practice-total">'+verifiedTotal+' verified</span></div>'+
      '<div class="lesson-callout f2l-orientation-note"><b>How to classify a case on your physical cube</b><p>First, hold the cube so the slot you are solving is at the front-right. Then look at the white sticker on its corner: up, front (toward you), right, left, back (away from you), or down. After that, check whether the edge is on top, in the middle, or already in the slot.</p></div>'+
      '<div class="library-toolbar filters f2l-learn-filters"><input id="lfQ" type="search" placeholder="Search name, case ID, or algorithm" value="'+esc(LF.q)+'" aria-label="Search cases">'+
      '<select id="lfD" aria-label="Difficulty">'+opt('','Any difficulty',LF.diff)+['Beginner','Intermediate','Advanced'].map(d=>opt(d,d,LF.diff)).join('')+'</select>'+
      '<select id="lfM" aria-label="Mastery">'+opt('','Any mastery',LF.mastery)+['Not Started','Learning','Practicing','Mastered'].map(d=>opt(d,d,LF.mastery)).join('')+'</select>'+
      '<select id="lfL" aria-label="Level">'+opt('','Any level',LF.level)+[1,2,3,4].map(n=>opt(String(n),'Level '+n+': '+L.LEVELS[n-1].name,LF.level)).join('')+opt('5','Level 5: F2L Mastery (all core)',LF.level)+'</select>'+
      '<select id="lfG" aria-label="Group cases by">'+opt('white','Group: white direction',LF.groupBy)+opt('abc','Group: A/B/C',LF.groupBy)+'</select>'+
      '<select id="lfW" aria-label="White sticker direction">'+opt('','Any white direction',LF.white)+F2L_WHITE_ORDER.map(face=>opt(face,F2L_WHITE_META[face].label,LF.white)).join('')+'</select>'+
      '<select id="lfS" aria-label="Target slot">'+opt('','Any slot',LF.slot)+slots.map(k=>opt(k,SLOT_NAMES[k]+' slot',LF.slot)).join('')+'</select>'+
      '<select id="lfO" aria-label="Sort">'+opt('default','Sort: stage order',LF.sort)+opt('weak','Sort: weakest first',LF.sort)+opt('recent','Sort: recently practised',LF.sort)+opt('moves','Sort: fewest moves',LF.sort)+'</select></div>'+
      '<div class="row learn-controls"><span class="muted small" id="f2lFilterCount">'+verifiedTotal+' verified F2L cases</span><span class="row"><button class="btn sm" id="learnExpand">Expand all</button><button class="btn sm" id="learnCollapse">Collapse all</button></span></div>'+
      '<section class="f2l-library-learn-action"><div class="f2l-library-learn-copy"><div class="kicker">LEARN FROM THIS SELECTION</div><b id="f2lLibraryLearnTitle">Learn the filtered cases</b><small id="f2lLibraryLearnDescription">Follow only the cases currently shown by your filters.</small></div><div class="f2l-library-learn-buttons"><button class="btn primary" id="learnFilteredStart" type="button">Learn these cases</button><button class="btn sm" id="learnFilteredReset" type="button" hidden>Start over</button></div></section>'+
      '<div id="learnBody" class="f2l-case-groups"></div></section>'
    );
    const f2lPreviewCase=L.verifiedCases().find(c=>c.core)||L.verifiedCases()[0];
    if(f2lPreviewCase)mountPageCubePreview(host,{stage:'f2l',caseData:f2lPreviewCase,state:f2lPreviewCase.start,moves:f2lPreviewCase.alg,badge:'F2L · '+f2lPreviewCase.slot,eyebrow:'STAGE 02 · FIRST TWO LAYERS',title:'See a corner-edge pair come together',description:'The highlighted corner and edge belong together. Watch the verified example connect the pair and insert it into the correct slot.',note:'Representative verified F2L case · '+f2lPreviewCase.name});
    $$('[data-f2l-order-start]',host).forEach(button=>button.onclick=()=>openF2LOrder(button.dataset.f2lOrderStart,button.dataset.resume==='1'));
    $$('.f2l-learn-tabs button',host).forEach(button=>button.onclick=()=>go('/learn?stage=f2l'+(button.dataset.t==='moves'?'&tab=moves':'')));
    if(tab==='moves'){moveGuide($('#learnMoveBody',host));return;}
    let openGroups=new Set([LF.groupBy==='white'?'U':'A']);
    const redraw=()=>{
      const filtered=libFilter();
      const active=!!(LF.q||LF.diff||LF.mastery||LF.slot||LF.level||LF.white);
      const byWhite=LF.groupBy==='white';
      $('#f2lLibraryHeading',host).textContent=byWhite?'Explore by white sticker direction':'Explore the A/B/C case groups';
      $('#f2lLibraryDescription',host).textContent=byWhite
        ?'The target slot is normalized to front-right. Groups show which face the corner’s white sticker points toward; piece placement and shared move patterns are shown on each case.'
        :'Switch back to the original A/B/C learning order. The white-sticker direction and piece positions remain visible on every case.';
      const keys=byWhite?F2L_WHITE_ORDER:groupKeys;
      const html=keys.map(key=>{
        const list=byWhite?filtered.filter(c=>f2lCaseOrientation(c).whiteFace===key):filtered.filter(c=>c.category===key);
        if(!list.length&&active)return '';
        const open=active||openGroups.has(key);
        if(byWhite){
          const meta=F2L_WHITE_META[key],learnable=list.filter(c=>c.verified);
          const ids=learnable.map(c=>c.id),signature=f2lLibraryQueueSignature(ids),saved=f2lLibraryQueueState(signature);
          const matches=!!(saved&&saved.caseIds.join('|')===ids.join('|'));
          const completed=matches?saved.completed.length:0;
          const label=!learnable.length?'No matching cases':matches&&saved.started?(saved.index>=saved.total?'Review group':'Continue · '+(saved.index+1)+'/'+saved.total):'Learn '+learnable.length+' cases';
          const core=list.filter(c=>c.core).length;
          return '<details class="oll-shape-group f2l-learn-group f2l-orientation-group" data-f2l-group="'+key+'" '+(open?'open':'')+'>'+
            '<summary><span class="f2l-group-key">'+key+'</span><span><b>'+meta.label+'</b><small>'+meta.description+' · '+list.length+' cases · '+core+' core</small></span><em>'+list.length+' cases</em></summary>'+
            '<div class="f2l-orientation-group-body"><div class="cases">'+(list.map(caseCard).join('')||'<p class="muted small">No cases in this direction match the current filters.</p>')+'</div>'+
            '<div class="f2l-orientation-learn"><span>'+(matches?completed+' / '+saved.total+' guided lessons completed':learnable.length+' verified lessons available')+'</span>'+
            '<button class="btn primary sm" type="button" data-f2l-white-learn="'+key+'" '+(!learnable.length?'disabled':'')+'>'+label+'</button></div></div></details>';
        }
        const c=counts[key];
        return '<details class="oll-shape-group f2l-learn-group" data-f2l-group="'+key+'" '+(open?'open':'')+'><summary><span class="f2l-group-key">'+key+'</span><span><b>'+key+' · '+esc(L.CATEGORIES[key])+'</b><small>'+groupTips[key]+'</small></span><em>'+list.length+' cases</em></summary><div class="cases">'+(list.map(caseCard).join('')||'<p class="muted small">No cases in this group match the current filters.</p>')+'</div></details>';
      }).join('');
      const patternSummary=byWhite?'<section class="f2l-pattern-summary"><div class="kicker">RECURRING THREE-MOVE SEGMENTS</div><p>These short patterns appear inside many verified F2L solutions. Learn the movement, then recognize when the cube state calls for it.</p><div class="f2l-pattern-list">'+F2L_COMMON_MOVE_PATTERNS.slice(0,5).map(pattern=>'<span><b>'+esc(pattern.moves)+'</b><small>'+pattern.count+' / '+verifiedTotal+' cases</small></span>').join('')+'</div><small class="muted">Orientation labels use the corner’s white sticker. Left-side target slots are rotated into the same front-right reference frame before classification.</small></section>':'';
      $('#learnBody',host).innerHTML=patternSummary+(html||'<p class="muted">No cases match these filters.</p>');
      const count=filtered.length,learnable=filtered.filter(c=>c.verified);
      $('#f2lFilterCount',host).textContent=count+' of '+verifiedTotal+' verified F2L cases';
      const ids=learnable.map(c=>c.id),signature=f2lLibraryQueueSignature(ids),savedQueue=f2lLibraryQueueState(signature);
      const matches=!!(savedQueue&&savedQueue.caseIds.join('|')===ids.join('|'));
      const startButton=$('#learnFilteredStart',host),resetButton=$('#learnFilteredReset',host);
      const levelName=LF.level?(LF.level==='5'?'F2L Mastery':(L.LEVELS.find(x=>String(x.n)===LF.level)?.name||'Level '+LF.level)):'filtered';
      const whiteName=LF.white?(F2L_WHITE_META[LF.white]||{}).label:null;
      $('#f2lLibraryLearnTitle',host).textContent=whiteName?'Learn '+whiteName+' cases':LF.level?'Learn '+levelName+' cases':(LF.groupBy==='white'?'Learn by white direction':'Learn the filtered cases');
      $('#f2lLibraryLearnDescription',host).textContent=learnable.length+' matching verified case'+(learnable.length===1?'':'s')+'. The sequence follows your current filters and sorting.';
      startButton.disabled=!learnable.length;
      startButton.textContent=!learnable.length?'No cases to learn':matches&&savedQueue.started?(savedQueue.index>=savedQueue.total?'Review completed set':'Continue · Case '+(savedQueue.index+1)+' of '+savedQueue.total):'Learn '+learnable.length+' case'+(learnable.length===1?'':'s');
      resetButton.hidden=!(matches&&savedQueue.started&&learnable.length);
      $$('[data-f2l-white-learn]',host).forEach(button=>button.onclick=()=>{
        const face=button.dataset.f2lWhiteLearn,groupCases=libFilter().filter(c=>c.verified&&f2lCaseOrientation(c).whiteFace===face);
        const ids=groupCases.map(c=>c.id),signature=f2lLibraryQueueSignature(ids),saved=f2lLibraryQueueState(signature);
        openF2LLibraryQueue(groupCases,'F2L '+F2L_WHITE_META[face].label,!!(saved&&saved.started&&saved.caseIds.join('|')===ids.join('|')));
      });
      $$('[data-f2l-group]',host).forEach(details=>details.addEventListener('toggle',()=>{
        if(details.open)openGroups.add(details.dataset.f2lGroup);else openGroups.delete(details.dataset.f2lGroup);
      }));
      hydrateCaseCubePreviews($('#learnBody',host));
    };
    $('#lfQ',host).oninput=e=>{LF.q=e.target.value;redraw();};
    $('#lfD',host).onchange=e=>{LF.diff=e.target.value;redraw();};
    $('#lfM',host).onchange=e=>{LF.mastery=e.target.value;redraw();};
    $('#lfL',host).onchange=e=>{LF.level=e.target.value;redraw();};
    $('#lfG',host).onchange=e=>{LF.groupBy=e.target.value;openGroups=new Set([LF.groupBy==='white'?'U':'A']);redraw();};
    $('#lfW',host).onchange=e=>{LF.white=e.target.value;redraw();};
    $('#lfS',host).onchange=e=>{LF.slot=e.target.value;redraw();};
    $('#lfO',host).onchange=e=>{LF.sort=e.target.value;redraw();};
    $('#learnFilteredStart',host).onclick=()=>{const current=libFilter().filter(c=>c.verified),ids=current.map(c=>c.id),signature=f2lLibraryQueueSignature(ids),saved=f2lLibraryQueueState(signature);openF2LLibraryQueue(current,f2lLibraryFilterTitle(),!!(saved&&saved.started&&saved.caseIds.join('|')===ids.join('|')));};
    $('#learnFilteredReset',host).onclick=()=>openF2LLibraryQueue(libFilter().filter(c=>c.verified),f2lLibraryFilterTitle(),false);
    $('#learnExpand',host).onclick=()=>{$$('[data-f2l-group]',host).forEach(d=>d.open=true);openGroups=new Set(LF.groupBy==='white'?F2L_WHITE_ORDER:groupKeys);};
    $('#learnCollapse',host).onclick=()=>{$$$('[data-f2l-group]',host).forEach(d=>d.open=false);openGroups.clear();};
    redraw();
  }

  function renderOLL() {
    const stats=OLL_DATA.summary();
    const twoLook=OLL_DATA.twoLookCases();
    const edges=OLL_DATA.edgeCases;
    const corners=OLL_DATA.cases.filter(c=>c.twoLookStep===2);
    const groupMarkup=groups=>groups.map(g=>`<details class="oll-shape-group" data-oll-learn-group="${g.id}" ${g.id==='oclL'?'open':''}><summary><span><b>${g.label}</b><small>${g.description}</small></span><em>${g.items.length} cases</em></summary><div class="oll-card-grid">${g.items.map(ollCaseCard).join('')}</div></details>`).join('');
    host.innerHTML=`<section class="learn-stage-head">
      <div><div class="kicker">STAGE 03 · ORIENTATION OF THE LAST LAYER</div><h2>OLL: orient the last layer</h2>
      <p class="muted">Keep the Cross and all four F2L pairs solved. OLL turns every yellow last-layer sticker upward; the side colours may still be out of position until PLL.</p></div>
      <div class="learn-progress"><b>${stats.mastered}/57</b><span>full OLL cases mastered</span><div class="bar"><i style="width:${stats.mastered/57*100}%"></i></div></div>
     </section>
     <div class="lesson-callout"><b>Recommended starting point: 2-Look OLL</b><p>Learn to orient the four edges first, then orient the four corners. These 10 algorithms cover every possible OLL case in two smaller steps.</p><div class="row" style="margin-top:10px"><a class="btn primary sm" href="#/practice?stage=oll&amp;set=two-look">Practise 2-Look OLL</a><span class="muted small">${OLL_DATA.summary().twoLookMastered}/10 mastered</span></div></div>
     <div class="oll-two-look-grid">
      <section class="oll-lesson-block"><div class="oll-block-head"><div><div class="kicker">LOOK 1</div><h3>Orient the edges</h3><p class="muted small">Make a yellow cross on the top face. Identify whether the yellow edges form a line, an L, or a dot.</p></div><span class="chip">3 cases</span></div>
       <div class="oll-card-grid">${edges.map(ollCaseCard).join('')}</div></section>
      <section class="oll-lesson-block"><div class="oll-block-head"><div><div class="kicker">LOOK 2</div><h3>Orient the corners</h3><p class="muted small">Keep the yellow cross on top. Use the corner pattern to identify H, Pi, headlights, chameleon, bowtie, Anti-Sune, or Sune.</p></div><span class="chip">7 cases</span></div>
       <div class="oll-card-grid">${corners.map(ollCaseCard).join('')}</div></section>
     </div>
     <section class="oll-full-library">
      <div class="oll-block-head"><div><div class="kicker">FULL OLL</div><h2>All 57 cases</h2><p class="muted small">Browse all 14 recognition groups. Each case includes a generated starting cube state and a checked algorithm.</p></div><span class="practice-total">${stats.tried}/57 tried</span></div>
      <div class="library-toolbar"><input id="ollLearnSearch" type="search" placeholder="Search OLL number, group, or algorithm" aria-label="Search OLL cases"></div>
      <div id="ollLearnGroups">${groupMarkup(OLL_DATA.groups())}</div>
     </section>
     <div class="data-status"><b>Verified case data loaded.</b><p>All 57 algorithms have generated starting states. Each state is checked to preserve the solved Cross/F2L, and applying its reference algorithm restores the cube.</p></div>`;
    const ollPreviewCase=OLL_DATA.allVerified()[0];
    if(ollPreviewCase)mountPageCubePreview(host,{stage:'oll',caseData:ollPreviewCase,state:ollPreviewCase.start,moves:ollPreviewCase.moves,badge:'OLL · '+String(ollPreviewCase.number).padStart(2,'0'),eyebrow:'STAGE 03 · ORIENT LAST LAYER',title:'Watch the top face become one colour',description:'Inspect a generated OLL pattern, then play the verified algorithm to orient every yellow sticker while the solved first two layers stay intact.',note:'Verified OLL example · '+ollPreviewCase.name});
    const groupHost=$('#ollLearnGroups',host);
    const redraw=()=>{
      const q=$('#ollLearnSearch',host).value.trim().toLowerCase();
      const groups=OLL_DATA.groups().map(g=>({...g,items:g.items.filter(c=>!q||[c.name,c.id,c.algorithm,c.groupLabel,String(c.number)].join(' ').toLowerCase().includes(q))})).filter(g=>!q||g.items.length);
      groupHost.innerHTML=groupMarkup(groups);
      hydrateOLLCasePreviews(host);
    };
    $('#ollLearnSearch',host).oninput=redraw;
    hydrateOLLCasePreviews(host);
  }

  function renderPLL() {
    const stats=PLL_DATA.summary(),groups=PLL_DATA.groups(),twoLook=PLL_DATA.twoLookCases();
    const cornerCases=twoLook.filter(c=>c.twoLookStage==='corners');
    const edgeCases=twoLook.filter(c=>c.twoLookStage==='edges');
    const groupMarkup=list=>list.map(g=>'<details class="oll-shape-group pll-learn-group" data-pll-learn-group="'+g.id+'" '+(g.id==='edges'?'open':'')+'><summary><span><b>'+g.label+'</b><small>'+g.description+'</small></span><em>'+g.items.length+' cases</em></summary><div class="oll-card-grid pll-card-grid">'+g.items.map(pllCaseCard).join('')+'</div></details>').join('');
    host.innerHTML='<section class="learn-stage-head">'+
      '<div><div class="kicker">STAGE 04 · PERMUTATION OF THE LAST LAYER</div><h2>PLL: put every last-layer piece in its place</h2>'+
      '<p class="muted">OLL has already made the top face one colour. PLL moves the top-layer corners and edges into their correct positions so all six sides match their centres.</p></div>'+
      '<div class="learn-progress"><b>'+stats.mastered+'/21</b><span>full PLL cases mastered</span><div class="bar"><i style="width:'+(stats.mastered/21*100)+'%"></i></div><small class="muted">'+stats.tried+'/21 cases practised</small></div>'+
    '</section>'+
    '<div class="lesson-callout"><b>Recommended starting point: 2-Look PLL</b><p>First permute the corners using T or Y. Then permute the edges using Ua, Ub, H or Z. These six algorithms are enough to solve every PLL in two smaller steps.</p><div class="row" style="margin-top:10px"><a class="btn primary sm" href="#/practice?stage=pll&set=two-look">Practise 2-Look PLL</a><span class="muted small">'+stats.twoLookMastered+'/6 mastered</span></div></div>'+
    '<div class="oll-two-look-grid">'+
      '<section class="oll-lesson-block"><div class="oll-block-head"><div><div class="kicker">LOOK 1</div><h3>Permute the corners</h3><p class="muted small">Keep yellow on top. Use T-perm for an adjacent corner swap or Y-perm for a diagonal corner swap.</p></div><span class="chip">2 cases</span></div><div class="oll-card-grid pll-card-grid">'+cornerCases.map(pllCaseCard).join('')+'</div></section>'+
      '<section class="oll-lesson-block"><div class="oll-block-head"><div><div class="kicker">LOOK 2</div><h3>Permute the edges</h3><p class="muted small">After the corners are placed, identify the edge cycle or swap: Ua, Ub, H or Z.</p></div><span class="chip">4 cases</span></div><div class="oll-card-grid pll-card-grid">'+edgeCases.map(pllCaseCard).join('')+'</div></section>'+
    '</div>'+
    '<section class="oll-full-library"><div class="oll-block-head"><div><div class="kicker">FULL PLL</div><h2>All 21 cases</h2><p class="muted small">Use the side stickers, matching blocks and headlights to recognize the permutation. Every case includes a real starting cube state.</p></div><span class="practice-total">'+stats.tried+'/21 tried</span></div>'+
      '<div class="library-toolbar"><input id="pllLearnSearch" type="search" placeholder="Search PLL name, group, or algorithm" aria-label="Search PLL cases"></div>'+
      '<div id="pllLearnGroups">'+groupMarkup(groups)+'</div></section>'+
    '<div class="data-status"><b>21 verified PLL cases loaded.</b><p>All starting states preserve the solved Cross, F2L and OLL. Applying each reference algorithm returns the cube to the solved state, with final U alignment accepted.</p></div>';
    const pllPreviewCase=PLL_DATA.allVerified()[0];
    if(pllPreviewCase)mountPageCubePreview(host,{stage:'pll',caseData:pllPreviewCase,state:pllPreviewCase.start,moves:pllPreviewCase.moves,badge:'PLL · '+pllPreviewCase.shortName,eyebrow:'STAGE 04 · PERMUTE LAST LAYER',title:'See the last layer move into place',description:'The top face is already oriented. Follow the side colours as the verified permutation places every last-layer piece into its matching position.',note:'Verified PLL example · '+pllPreviewCase.name});
    const groupHost=$('#pllLearnGroups',host);
    const redraw=()=>{
      const q=$('#pllLearnSearch',host).value.trim().toLowerCase();
      const filtered=PLL_DATA.groups().map(g=>({...g,items:g.items.filter(c=>[c.name,c.id,c.algorithm,c.groupLabel,c.shortName].join(' ').toLowerCase().includes(q))})).filter(g=>!q||g.items.length);
      groupHost.innerHTML=groupMarkup(filtered);
      hydratePLLCasePreviews(host);
    };
    $('#pllLearnSearch',host).oninput=redraw;
    hydratePLLCasePreviews(host);
  }

  if (stage === 'cross') renderCross();
  else if (stage === 'f2l') renderF2L();
  else if (stage === 'oll') renderOLL();
  else renderPLL();
}
// ---------- move guide ----------
const MOVE_FACES = [['U', 'Up'], ['D', 'Down'], ['R', 'Right'], ['L', 'Left'], ['F', 'Front'], ['B', 'Back'], ['x', 'Rotate x'], ['y', 'Rotate y'], ['z', 'Rotate z']];
function moveGuide(host) {
  host.innerHTML = `${notationHTML(true)}<div class="trainer" style="margin-top:12px"><div class="cubepanel"><div id="mgCube"></div><div class="cube-caption" id="mgCap">Tap a move. The layer it turns lights up, then the cube performs it.</div>
    <div class="row" style="margin-top:8px"><button class="btn sm" id="mgReset">Reset cube</button></div></div>
   <div><div class="panel"><h3>Moves</h3><div class="pad" id="mgPad"></div></div><div class="panel" id="mgUse"><h3>How the moves are used in the F2L cases</h3><p class="muted">Select a move to see what it does in the real cases.</p></div></div></div>`;
  const c = L.byId('insert1-right'); const view = mountCube($('#mgCube'), c, E.solved(), { mode: 'full' }); view.decor.slotSlots = new Set(); view.setDecor({ cornerIds: new Set(), edgeIds: new Set(), slot: false }); view.setState(E.solved());
  $('#mgPad').innerHTML = MOVE_FACES.map(([f, n]) => `<div class="pgroup"><h4>${n} (${f})</h4><div>${[f, f + "'", f + '2'].map(m => `<button data-m="${m}">${nice(m)}</button>`).join('')}</div></div>`).join('');
  let busy = false;
  $$('#mgPad button').forEach(b => b.onclick = async () => { if (busy) return; busy = true; const m = b.dataset.m; $('#mgCap').innerHTML = `<b>${nice(m)}</b>: ${esc(L.moveWords(m))}.`;
    await view.move(m, speedMs()); busy = false; sfx.tick();
    const uses = []; L.verifiedCases().forEach(cs => cs.alg.forEach((mv, i) => { if (mv === m && uses.length < 4) uses.push([cs, i]); }));
    $('#mgUse').innerHTML = `<h3>${nice(m)} in the F2L cases</h3>` + (uses.length ? uses.map(([cs, i]) => `<p style="margin-top:10px"><a href="#/learn/case/${cs.id}"><b>${esc(cs.name)}</b></a> <span class="muted small">(step ${i + 1})</span><br>${esc(L.explainMove(cs, cs.alg, i, true).why)}</p>`).join('') : '<p class="muted">This move is not used in the current verified cases.</p>'); });
  $('#mgReset').onclick = () => { if (!busy) view.setState(E.solved()); }; }

// ---------- trainer (watch + practice for one case) ----------
function pCase(id,q) {
  const c=L.byId(id); if(!c)return go('/learn?stage=f2l');
  L.markSeen(id);
  const requestedOrder=(q&&q.get('order')||'').toUpperCase();
  const order=['A','B','C'].includes(requestedOrder)&&c.category===requestedOrder?requestedOrder:null;
  const orderCases=order?f2lOrderCases(order):[];
  const orderIndex=order?orderCases.findIndex(item=>item.id===c.id):-1;
  const queueId=q&&q.get('queue')==='library'?(q.get('queueId')||''): '';
  const libraryState=queueId?f2lLibraryQueueState(queueId):null;
  const libraryIndex=libraryState?libraryState.caseIds.indexOf(c.id):-1;
  let sequence=null,state=null;
  if(order&&orderIndex>=0){
    sequence={kind:'order',order,title:'Order '+order,index:orderIndex,total:orderCases.length,label:'GUIDED F2L · ORDER '+order};
    state=saveF2LOrderState(order,{index:orderIndex,started:true});
  }else if(libraryState&&libraryIndex>=0){
    sequence={kind:'library',order:'FILTERED',title:libraryState.title||'Filtered cases',signature:queueId,index:libraryIndex,total:libraryState.total,label:'FILTERED LEARNING · '+(libraryState.title||'Selected cases').toUpperCase()};
    state=saveF2LLibraryQueue(queueId,{index:libraryIndex,started:true});
  }
  const backLabel=sequence?(sequence.kind==='library'?'Back to '+sequence.title:'Back to Order '+order):'Back to F2L Learn';
  let trainer=null;
  const moveSequence=(direction,tab)=>{
    const currentTab=tab||(trainer&&trainer.tab==='practice'?'practice':'watch');
    return sequence.kind==='library'?moveF2LLibraryQueue(sequence.signature,sequence.index,direction,currentTab):moveF2LOrder(order,sequence.index,direction,currentTab);
  };
  const sectionTitle=sequence&&sequence.kind==='library'?esc(sequence.title):'Order '+order;
  const tracker=sequence?'<section class="f2l-sequence-banner">'+
    '<div class="f2l-sequence-top"><span>'+esc(sequence.label)+'</span><span>ALGORITHM '+(sequence.index+1)+' / '+sequence.total+'</span></div>'+
    '<div class="f2l-sequence-title"><b>'+esc(c.name)+'</b><span>'+(sequence.total-sequence.index-1)+' more algorithm'+(sequence.total-sequence.index-1===1?'':'s')+' after this one</span></div>'+
    '<div class="f2l-sequence-track"><i style="width:'+state.percent+'%"></i></div>'+
    '<div class="f2l-sequence-meta"><span>'+state.completed.length+' / '+sequence.total+(sequence.kind==='library'?' selected lessons completed':' guided lessons completed')+'</span><span>'+state.remaining+' to go</span></div>'+
    '<div class="f2l-sequence-quick-actions"><button class="btn sm" id="f2lSequenceQuickPrevious" type="button" '+(sequence.index===0?'disabled':'')+'>← Previous algorithm</button><button class="btn primary sm" id="f2lSequenceQuickNext" type="button">'+(sequence.index===sequence.total-1?(sequence.kind==='library'?'Complete selection':'Complete Order '+order):'Next algorithm →')+'</button></div>'+
    '</section>':'';
  const footer=sequence?'<section class="f2l-sequence-footer">'+
    '<div class="f2l-sequence-footer-copy"><span>'+sectionTitle.toUpperCase()+' · ALGORITHM '+(sequence.index+1)+' OF '+sequence.total+'</span><b>'+(sequence.index===sequence.total-1?'Final algorithm in this learning set':'Continue through '+sectionTitle)+'</b></div>'+
    '<div class="f2l-sequence-footer-actions"><button class="btn sm" id="f2lSequencePrevious" type="button" '+(sequence.index===0?'disabled':'')+'>← Previous algorithm</button><button class="btn primary" id="f2lSequenceNext" type="button">'+(sequence.index===sequence.total-1?(sequence.kind==='library'?'Complete selection':'Complete Order '+order):'Next algorithm →')+'</button></div>'+
    '</section>':'';
  app.innerHTML='<a class="back" href="#/learn?stage=f2l&restore=1">‹ '+esc(backLabel)+'</a>'+tracker+'<div id="tr"></div>'+footer;
  const initialTab=sequence&&q&&q.get('tab')==='practice'?'practice':'watch';
  trainer=mountTrainer($('#tr'),{c,tab:initialTab,mode:'learn',sequence:sequence?{order:sequence.order,index:sequence.index,total:sequence.total,label:sequence.label}:null,onPrevious:sequence?()=>moveSequence(-1):null,onNext:sequence?()=>moveSequence(1):null});
  if(sequence){
    $('#f2lSequencePrevious').onclick=()=>moveSequence(-1);
    $('#f2lSequenceNext').onclick=()=>moveSequence(1);
    $('#f2lSequenceQuickPrevious').onclick=()=>moveSequence(-1);
    $('#f2lSequenceQuickNext').onclick=()=>moveSequence(1);
  }
}

function mountOLLCaseTrainer(host,c,opts={}) {
  const mode=opts.mode||'learn',task=opts.task||'recall',isPractice=mode==='practice',started=performance.now();
  let revealed=!isPractice,answered=false,busy=false,choices=[],animationToken=0;
  const stat=OLL_DATA.stats(c.id),groupText=c.groupLabel||'2-Look edge orientation';
  const algMarkup=()=>'<div class="oll-algorithm">'+esc(algText(c.tokens))+'</div>';
  host.innerHTML='<div class="oll-trainer '+(isPractice?'is-practice':'is-learn')+' '+(task==='recognition'?'is-recognition':'is-recall')+'">'+
    '<div class="oll-trainer-head"><div><div class="kicker">'+(isPractice?'OLL PRACTICE':'OLL CASE LESSON')+'</div><h1>'+esc(c.name)+'</h1><p class="muted small">'+esc(groupText)+' · '+c.moveCount+' moves</p></div>'+
    '<span class="chip '+(stat.mastery==='Mastered'?'ok':stat.attempts?'acc':'')+'">'+stat.mastery+'</span></div>'+
    '<div class="oll-trainer-grid"><div class="oll-cube-panel"><div id="ollCaseCube"></div><div class="oll-pattern-row"><span class="muted small">Top-face recognition</span>'+ollPatternHTML(c)+'</div></div>'+
    '<div class="oll-case-panel"><div class="oll-case-meta"><span class="chip acc">'+(c.twoLookStep===1?'2-Look · Edge orientation':c.twoLookStep===2?'2-Look · Corner orientation':'Full OLL')+'</span><span class="muted small">Verified cube state</span></div>'+
    '<div id="ollAlgorithmArea">'+(isPractice&&!revealed?'<div class="oll-hidden-alg"><b>Algorithm hidden</b><p class="muted small">Recall the move sequence or identify this case from its pattern.</p></div>':algMarkup())+'</div>'+
    '<div class="oll-demo-controls"><button class="btn primary" type="button" id="ollWatch">Play cube demo</button><button class="btn" type="button" id="ollReset">Reset cube</button>'+(isPractice&&!revealed?'<button class="btn" type="button" id="ollReveal">Reveal algorithm</button>':'')+'</div>'+
    '<div id="ollFeedback" aria-live="polite"></div>'+
    (isPractice?(task==='recognition'?'<div class="oll-task"><b>Which OLL case is shown?</b><p class="muted small">Choose the matching case number/name.</p><div class="oll-recognition-options" id="ollRecognitionOptions"></div></div>':'<div class="oll-task"><label for="ollAnswer"><b>Enter the algorithm</b><small>Use standard notation, including wide turns like r and slice turns like M.</small></label><input id="ollAnswer" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="R U2 R2 F R F&#39;"><button class="btn primary" id="ollCheck" type="button">Check algorithm</button></div>') :
    '<div class="oll-learning-note"><b>How to learn this case</b><ol><li>Study the top pattern and side-sticker clues.</li><li>Hold the cube with yellow on top and match the displayed orientation.</li><li>Say the move sequence aloud, then play the demonstration slowly.</li><li>Reset the cube and repeat without looking at the algorithm.</li></ol><a class="btn primary" href="#/practice?stage=oll&amp;set='+(c.twoLookStep?'two-look':'all')+'">Practise OLL</a></div>')+
    '<div class="oll-next-row">'+(isPractice?'<button class="btn" id="ollNext" type="button">Next case</button>':'<a class="btn" href="#/learn?stage=oll">Back to OLL lessons</a>')+'</div></div></div></div>';
  const view=mountCube($('#ollCaseCube',host),c,c.start,{mode:'focus',oll:true,noDrag:true});
  const feedback=$('#ollFeedback',host);
  const setFeedback=(html,kind)=>{feedback.className='oll-feedback '+(kind||'');feedback.innerHTML=html;};
  const showAlgorithm=()=>{ $('#ollAlgorithmArea',host).innerHTML=algMarkup();revealed=true;const btn=$('#ollReveal',host);if(btn)btn.remove(); };
  async function playDemo(){
    if(busy)return;
    busy=true;const token=++animationToken;view.setState(c.start);
    setFeedback('<span class="muted small">Playing the reference algorithm on the cube…</span>');
    for(const move of c.moves){if(token!==animationToken)break;await view.move(move,Math.max(90,Math.round(speedMs()*.62)));}
    if(token===animationToken){
      busy=false;const normalized=E.normalize(view.state);
      setFeedback(normalized&&OLL_DATA.topOriented(normalized.state)?'<b>Top face oriented.</b> The cube is ready for PLL.':'<span class="muted">Demo finished. Reset the cube to replay.</span>','success');
    } else busy=false;
  }
  function resetCube(){animationToken++;busy=false;view.setState(c.start);setFeedback('');}
  $('#ollWatch',host).onclick=playDemo;
  $('#ollReset',host).onclick=resetCube;
  const reveal=$('#ollReveal',host);
  if(reveal)reveal.onclick=()=>{showAlgorithm();setFeedback('<b>Algorithm revealed.</b> Try saying the sequence and replaying it.','hint');};
  function finishAttempt(success,message){
    if(answered)return;
    const lockAfterResult=success||task==='recognition';
    if(lockAfterResult)answered=true;
    OLL_DATA.recordAttempt(c.id,{success:success,hinted:revealed,task:task,elapsedMs:performance.now()-started});
    const st=OLL_DATA.stats(c.id);
    const taskCount=task==='recognition'?st.recognitionSuccesses:st.successes;
    const taskLabel=task==='recognition'?'recognition answers correct':'algorithm solves';
    const retryHint=!success&&task==='recall'?' You can correct the sequence and check this same case again.':'';
    setFeedback((success?'<b>Correct.</b> ':'<b>Not solved yet.</b> ')+message+retryHint+'<div class="muted small" style="margin-top:5px">'+taskCount+' '+taskLabel+' · '+st.mastery+' algorithm mastery</div>',success?'success':'error');
    const check=$('#ollCheck',host);if(check)check.disabled=lockAfterResult;
    $$('[data-oll-choice]',host).forEach(btn=>btn.disabled=lockAfterResult);
  }
  if(isPractice&&task==='recall'){
    $('#ollCheck',host).onclick=()=>{
      const text=$('#ollAnswer',host).value.trim();let moves;
      try{moves=OLL_DATA.parseAlgorithm(text);}catch(e){setFeedback('<b>Notation error.</b> '+esc(e.message),'error');return;}
      const final=E.applySeq(c.start,moves),normalized=E.normalize(final);
      const success=!!normalized&&E.isGoal(final)&&OLL_DATA.topOriented(normalized.state);
      finishAttempt(success,success?'The yellow top face is completely oriented and the first two layers remain solved.':'The cube does not yet have a fully oriented top face with the first two layers preserved.');
    };
    $('#ollAnswer',host).onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$('#ollCheck',host).click();}};
  }
  if(isPractice&&task==='recognition'){
    const pool=opts.pool||OLL_DATA.cases,choicePool=pool.length>=4?pool:OLL_DATA.cases,alternatives=choicePool.filter(x=>x.id!==c.id);
    while(choices.length<3&&alternatives.length){const index=Math.floor(Math.random()*alternatives.length);choices.push(alternatives.splice(index,1)[0]);}
    choices.push(c);choices.sort(()=>Math.random()-.5);
    $('#ollRecognitionOptions',host).innerHTML=choices.map(x=>'<button class="oll-choice" type="button" data-oll-choice="'+x.id+'"><b>'+esc(x.name)+'</b><small>'+esc(x.groupLabel)+'</small></button>').join('');
    $$('[data-oll-choice]',host).forEach(btn=>btn.onclick=()=>{
      const correct=btn.dataset.ollChoice===c.id;
      finishAttempt(correct,correct?'You matched the top pattern to the correct case.':'The correct case is '+c.name+'. Compare its top-face pattern and side stickers.');
      if(!revealed)showAlgorithm();
    });
  }
  const next=$('#ollNext',host);
  if(next)next.onclick=()=>{if(opts.onNext)opts.onNext(c.id);else go('/practice?stage=oll');};
  onLeave(()=>{animationToken++;busy=false;});
}
function pPLLCase(id) {
  const c=PLL_DATA.byId(id);
  if(!c||!c.verified)return go('/learn?stage=pll');
  PLL_DATA.markSeen(id);
  const trainerCase={...c,stage:'pll',slot:null,side:'right',difficulty:'Intermediate',level:5,tag:'pll',core:false,
    alg:c.moves.slice(),algs:[{name:'Reference',moves:c.moves.slice(),ref:true}]};
  app.innerHTML='<a class="back" href="#/learn?stage=pll">‹ PLL</a><div id="pllLessonTrainer"></div>';
  mountTrainer($('#pllLessonTrainer'),{c:trainerCase,tab:'watch',mode:'learn',stage:'pll'});
}
function pOLLCase(id){
  const c=OLL_DATA.byId(id);
  if(!c||!c.verified)return go('/learn?stage=oll');
  OLL_DATA.markSeen(id);
  app.innerHTML='<a class="back" href="#/learn?stage=oll">‹ OLL</a><div id="ollLessonTrainer"></div>';
  mountOLLCaseTrainer($('#ollLessonTrainer'),c,{mode:'learn'});
}
const PAD = [['U', 'Up'], ['D', 'Down'], ['R', 'Right'], ['L', 'Left'], ['F', 'Front'], ['B', 'Back']];
const ROTS = [['x', 'Rotate x'], ['y', 'Rotate y'], ['z', 'Rotate z']];
const fmtClock = ms => { const s = ms / 1000; return s >= 60 ? Math.floor(s / 60) + ':' + (s % 60).toFixed(1).padStart(4, '0') : s.toFixed(1) + 's'; };

// ----- practice preferences: one place, validated, saved the moment they change -----
const PREF_OPT = { corner: true, edge: true, slot: true, labels: false };
function prefs() { const s = L.settings(); if (s.view !== 'focus' && s.view !== 'full') s.view = 'focus';
  if (!s.opt || typeof s.opt !== 'object') s.opt = { ...PREF_OPT }; for (const k in PREF_OPT) if (typeof s.opt[k] !== 'boolean') s.opt[k] = PREF_OPT[k];
  if (typeof s.front !== 'boolean') s.front = false; if (!'UDRLFB'.includes(s.ref) || String(s.ref).length !== 1) s.ref = 'F';
  const m = s.cam; if (m && !(Number.isFinite(m.ry) && Number.isFinite(m.rx) && Number.isFinite(m.zoom) && m.zoom > .5 && m.zoom < 2)) s.cam = null; if (m === undefined) s.cam = null; return s; }
function savePref(k, val) { prefs()[k] = val; L.save(); }

function mountTrainer(host, o) {
  const c = o.c, mode = o.mode, isOLL = o.stage === 'oll', isPLL = o.stage === 'pll', isLastLayer = isOLL || isPLL, sequence = o.sequence || null, n0 = () => alg().length;
  const T = { algIdx: 0, entered: [], hintLog: [], hintsUsed: 0, revealed: false, result: null, step: 0, shown: -1, playing: false, busy: false, tab: o.tab, dead: false,
    session: String(Date.now()) + Math.random().toString(36).slice(2, 6), t0: performance.now(), timerStart: mode === 'timed' ? performance.now() : null, finalTime: null,
    compare: false, preview: true, locked: true, gesture: false, showGuide: false, undoRestart: null, note: '', showRef: false, viewMode: prefs().view, front: prefs().front, ref: prefs().ref };
  const alg = () => c.algs[T.algIdx].moves;
  const hidden = () => mode !== 'learn' && !T.revealed && !(T.result && T.result.ok);
  host.innerHTML = `<div id="fsTop"></div><div id="trHead"></div><div class="trainer"><div class="cubepanel"><div class="cwrap"><div id="cubeHost"></div><div class="lg"><span><i class="a"></i>CORNER</span><span><i class="b"></i>EDGE</span><span><i class="c"></i>${isLastLayer ? (isPLL ? "LAST LAYER" : "TOP LAYER") : "TARGET SLOT"}</span></div><div class="cube-caption" id="cap"></div><button class="pipbtn" id="pipGo" aria-label="Back to the cube"></button><button class="pipx" id="pipX" aria-label="Hide mini cube">\u2715</button></div><div class="lockrow" id="lockRow"></div><div class="cpbar">
    <div class="seg" id="vm"><button data-v="focus">Focus</button><button data-v="full">Full cube</button></div>
    <details class="viewopt" ${matchMedia('(min-width:981px)').matches ? 'open' : ''}><summary>View options</summary><div class="toggles"><label class="tog"><input type="checkbox" id="tC" checked>Corner</label><label class="tog"><input type="checkbox" id="tE" checked>Edge</label><label class="tog"><input type="checkbox" id="tS" checked>Slot</label><label class="tog"><input type="checkbox" id="tL">Labels</label><button class="btn sm" id="rv">Reset view</button></div></details></div></div>
    <div id="side"></div><div id="fsTools"></div><div id="fsOv"></div><div id="fsMenu" hidden></div></div>`;
  const view = mountCube($('#cubeHost'), c, c.start, { mode: T.viewMode });
  view.thresh.min = L.settings().turnMin || 30;
  view.setDecor({ ...prefs().opt });
  view.camCb = () => { if (T._camApply || T.tab !== 'practice' || view.frontMode) return; const same = view.ry === view.home && view.rx === -28 && view.zoom === 1; savePref('cam', same ? null : { ry: +view.ry.toFixed(1), rx: +view.rx.toFixed(1), zoom: +view.zoom.toFixed(2) }); };
  view.turnCb = m => { if (T.half) { T.half = false; view.halfNext = false; } addTurn(m); };
  const FNAME = { F: 'front', B: 'back', L: 'left', R: 'right', U: 'upper', D: 'down' };
  function selectFace(letter) { T.front = true; T.ref = letter; T.half = false; T.pick = false; syncLock(); renderOv(); toast('F Lock is on for the ' + FNAME[letter] + ' face. Drag its left or right column, or its top or bottom row to turn it.'); }
  // A centre tap is delivered before pointer-up clears T.gesture when View Lock routes it through the pending-turn path. Do not block tap callbacks on T.gesture: that prevents F Lock toggling while View Lock is on.
  view.tapCb = letter => { if (T.tab !== 'practice' || view.camAnim) return; const was = T.front && T.ref === letter;
    if (was) T.front = false; else { T.front = true; T.ref = letter; }
    T.half = false; syncLock(); toast(was ? 'F Lock off' : 'F Lock on: ' + FNAME[letter] + ' face selected.'); };
  view.gestureCb = on => { T.gesture = on; syncLock(); };
  view.msgCb = t => { const m = $('#lockMsg'); if (m) { m.textContent = t; clearTimeout(T._mm); T._mm = setTimeout(syncLock, 2600); } };
  const LOCK_SVG = on => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="${on ? 'M8 11V8a4 4 0 0 1 8 0v3' : 'M8 11V8a4 4 0 0 1 7.5-1.5'}"/></svg>`;
  function camFor() { const key = T.tab === 'practice' ? 'p' : 'c'; if (T._cam === key) return; T._cam = key; const left = c.side === 'left' && key === 'c';
    T._camApply = true; view.home = left ? 38 : -38; view.setOrient(left ? 'left' : 'right'); view.setState(view.state); view.resetView();
    const sc = key === 'p' ? prefs().cam : null; if (sc) { view.ry = sc.ry; view.rx = sc.rx; view.zoom = sc.zoom; view.apply(); } T._camApply = false; }
  function syncLock() { camFor(); const prac = T.tab === 'practice', done = !!(T.result && T.result.ok), locked = prac && T.locked && !done, sc = view.scene;
    view.turnOn = prac && !done; view.locked = locked; view.frontMode = prac && !done && !!T.front; view.refFace = T.ref;
    if (view.frontMode) { if (T._ori !== T.ref) { T._ori = T.ref; if (!view.faceVisible(T.ref)) { T._camApply = true; view.orientTo(T.ref).then(() => { T._camApply = false; }); } } } else T._ori = null; view.halfNext = view.frontMode && !!T.half; sc.classList.toggle('fl', view.frontMode); for (const L of 'UDFBLR') view.scene.classList.toggle('rf'+L, !!view.frontMode && view.refFace === L); sc.dataset.ref = 'F LOCK \u00b7 ' + (FNAME[T.ref] || 'front').toUpperCase(); sc.classList.toggle('tm', locked); sc.classList.toggle('cam', !locked);
    if (prac && prefs().front !== !!T.front) savePref('front', !!T.front); if (prac && prefs().ref !== T.ref) savePref('ref', T.ref);
    if (prac) return renderTools();
    const row = $('#lockRow'); if (!row) return; if (!prac) { row.innerHTML = ''; return; }
    row.innerHTML = `<button class="lockbtn ${T.locked ? 'on' : 'off'}" id="lockBtn" aria-pressed="${T.locked}" ${T.gesture ? 'disabled' : ''}>${LOCK_SVG(T.locked)}<span>${T.locked ? 'View Locked' : 'View Unlocked'}</span></button>
      <button class="btn" id="resetView">Reset view</button><button class="btn" id="guideBtn">Help</button>
      <button class="btn ${T.front ? 'on' : ''}" id="frontBtn" aria-pressed="${!!T.front}" ${T.gesture ? 'disabled' : ''}>${T.front ? 'F Lock On' : 'F Lock Off'}</button>${T.front ? `<button class="btn ${T.half ? 'on' : ''}" id="halfBtn" aria-pressed="${!!T.half}">${T.half ? 'Half-turn: next drag' : '180\u00b0 turn'}</button>` : ''}
      <div class="faceq" aria-label="Look at another side"><span>Look at</span>${['L', 'B', 'D'].map(f => `<button class="btn" data-look="${f}" ${T.gesture ? 'disabled' : ''}>${f}</button>`).join('')}</div>
      <div class="lockmsg ${T.locked ? '' : 'off'}" id="lockMsg">${T.locked ? 'View locked \u2014 drag a face to turn.' : 'View unlocked \u2014 drag to rotate view.'}</div>`;
    $('#lockBtn').onclick = () => { if (T.gesture) return; T.locked = !T.locked; if (!T.locked) T.half = false; syncLock(); };
    $('#frontBtn').onclick = () => { if (T.gesture) return; T.front = !T.front; if (!T.front) { T.half = false; T.pick = false; } syncLock(); renderOv(); };
    const hb = $('#halfBtn'); if (hb) hb.onclick = () => { T.half = !T.half; syncLock(); };
    $('#resetView').onclick = () => { if (!T.gesture) view.resetView(); };
    $$('[data-look]', row).forEach(b => b.onclick = () => { if (!T.gesture) view.lookAt(b.dataset.look); });
    $('#guideBtn').onclick = () => { T.showGuide = !T.showGuide; renderSide(); }; }
  const setMode = v => { T.viewMode = v; savePref('view', v); view.setDecor({ mode: v }); $$('#vm button').forEach(b => b.classList.toggle('on', b.dataset.v === v)); };
  setMode(T.viewMode);
  $$('#vm button').forEach(b => b.onclick = () => setMode(b.dataset.v));
  $('#tC').onchange = e => view.setDecor({ corner: e.target.checked }); $('#tE').onchange = e => view.setDecor({ edge: e.target.checked });
  $('#tS').onchange = e => view.setDecor({ slot: e.target.checked }); $('#tL').onchange = e => view.setDecor({ labels: e.target.checked });
  $('#rv').onclick = () => view.resetView();
  // picture-in-picture: when the cube scrolls out of view on a phone, it shrinks into a corner
  { const cw = $('.cwrap', host), ph = document.createElement('div'), mq = matchMedia('(max-width:980px)'); let pip = false, hidden = false;
    cw.parentNode.insertBefore(ph, cw);
    const io = new IntersectionObserver(([e]) => { if (!mq.matches) { if (pip) setPip(false); return; }
      if (!pip && !e.isIntersecting && e.boundingClientRect.bottom < innerHeight / 2) setPip(true);
      else if (pip && e.isIntersecting) setPip(false); }, { rootMargin: '-64px 0px 0px 0px' });
    const setPip = on => { pip = on; io.disconnect(); if (on) { ph.style.height = cw.offsetHeight + 'px'; cw.classList.add('pip'); cw.classList.toggle('gone', hidden); io.observe(ph); }
      else { cw.classList.remove('pip', 'gone'); ph.style.height = '0'; hidden = false; io.observe(cw); } };
    io.observe(cw);
    // tap = back to the cube; drag = move it to another corner (it snaps)
    const go2 = $('#pipGo'); let drag = null;
    go2.addEventListener('pointerdown', e => { const r = cw.getBoundingClientRect(); drag = { dx: e.clientX - r.left, dy: e.clientY - r.top, x: e.clientX, y: e.clientY, moved: false }; go2.setPointerCapture(e.pointerId); });
    go2.addEventListener('pointermove', e => { if (!drag) return; if (Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y) > 8) drag.moved = true;
      if (drag.moved) { cw.style.transition = 'none'; cw.style.left = (e.clientX - drag.dx) + 'px'; cw.style.top = (e.clientY - drag.dy) + 'px'; cw.style.right = 'auto'; cw.style.bottom = 'auto'; } });
    const end = e => { if (!drag) return; const d = drag; drag = null;
      if (!d.moved) return void window.scrollTo({ top: Math.max(0, ph.getBoundingClientRect().top + scrollY - 70), behavior: 'smooth' });
      const r = cw.getBoundingClientRect(), left = r.left + r.width / 2 < innerWidth / 2, top = r.top + r.height / 2 < innerHeight / 2;
      cw.style.transition = ''; cw.style.left = left ? '10px' : 'auto'; cw.style.right = left ? 'auto' : '10px'; cw.style.top = top ? 'calc(var(--hdr,64px) + 8px)' : 'auto'; cw.style.bottom = top ? 'auto' : '10px'; };
    go2.addEventListener('pointerup', end); go2.addEventListener('pointercancel', end);
    $('#pipX').onclick = () => { hidden = true; cw.classList.add('gone'); };
    onLeave(() => io.disconnect()); }
  let tick = null;
  const stopTimer = () => { clearInterval(tick); tick = null; };
  const elapsed = () => T.finalTime != null ? T.finalTime : T.timerStart != null ? performance.now() - T.timerStart : 0;
  onLeave(() => { T.dead = true; T.playing = false; stopTimer(); });
  const startTick = () => { if (tick) return; tick = setInterval(() => { const t = $('#timer'); if (t) t.textContent = fmtClock(elapsed()); }, 100); };
  if (mode === 'timed') startTick();

  // ----- header -----
  function head() {
    if (isLastLayer) {
      const tracker = isPLL ? PLL_DATA : OLL_DATA, st = tracker.stats(c.id);
      $('#trHead').innerHTML = `<div class="row thead" style="justify-content:space-between;align-items:flex-start"><div><div class="kicker">${isPLL?'PLL':'OLL'} INTERACTIVE ${mode==='learn'?'LESSON':'PRACTICE'}</div><h1 class="page-title">${esc(c.name)}</h1><div class="row"><span class="chip acc">${esc(c.groupLabel)}</span><span class="chip ok">Verified cube state</span><span class="chip">${st.mastery}</span></div></div></div>`;
      return;
    }
    const st = L.caseStats(c.id);
    $('#trHead').innerHTML = `${o.reason ? `<p class="reason"><b>Why this case?</b> ${esc(o.reason)}</p>` : ''}
     <div class="row thead" style="justify-content:space-between;align-items:flex-start"><div><h1 class="page-title">${hidden() ? (mode === 'timed' ? 'Timed challenge' : 'Practice case') : esc(c.name)}</h1>
     <div class="row">${diffChip(c.difficulty)}${masteryChip(c.id)}<span class="chip x">${c.slot} slot</span>${c.verified ? '<span class="chip ok x">Verified</span>' : '<span class="chip bad">Unverified</span>'}${hidden() ? '' : `<span class="chip x ${c.tag === 'flowchart' ? 'acc' : ''}">${c.tag === 'flowchart' ? 'Flowchart' : 'Standard'}</span>`}</div></div>
     ${mode === 'timed' ? `<div class="timer" id="timer">${fmtClock(elapsed())}</div>` : ''}</div>`; }

  // ----- cube sync -----
  const showStart = () => setCube(view, T.preview && T.tab === 'practice' ? E.applySeq(c.start, T.entered) : c.start);
  let queue = Promise.resolve();
  const enqueue = fn => { queue = queue.then(() => T.dead ? null : fn()).catch(() => {}); return queue; };
  const stepMs = () => Math.min(speedMs(), 320);
  const syncCube = () => enqueue(() => setCube(view, E.applySeq(c.start, T.entered)));
  function caption(html) { $('#cap').innerHTML = html; }
  function situationLines() { const lines = isOLL ? ['Keep the Cross and all four F2L pairs solved.','Turn the top layer until the yellow stickers required for this OLL step face upward.',c.type === 'two-look-edge' ? 'For this first 2-Look step, the goal is a yellow cross.' : 'For this OLL case, all nine top-face stickers must be yellow.'] : isPLL ? ['Keep the yellow top face oriented and the Cross/F2L pairs solved.','Move the four top-layer corners and four top-layer edges into their matching side-centre positions.','A final U, U\u2032 or U2 adjustment is accepted when the cube is otherwise solved.'] : L.describeSituation(c); return lines.map(t => `<li>${esc(t)}</li>`).join(''); }

  // ----- tabs -----
  function tabsHTML() { const hasWatch = mode === 'learn' || T.revealed || (T.result && T.result.ok);
    if (mode !== 'learn' && !hasWatch) return '';
    return `<div class="tabs">${mode === 'learn' ? `<button data-t="watch" class="${T.tab === 'watch' ? 'on' : ''}">Watch &amp; learn</button>` : ''}<button data-t="practice" class="${T.tab === 'practice' ? 'on' : ''}">Practice</button>${mode !== 'learn' && hasWatch ? `<button data-t="watch" class="${T.tab === 'watch' ? 'on' : ''}">Solution replay</button>` : ''}</div>`; }
  function algSelect() { if (c.algs.length < 2) return '';
    return `<label class="small muted" style="display:block;margin:10px 0 4px">Algorithm</label><select id="algSel" style="background:var(--panel2);border:1px solid var(--line);border-radius:10px;padding:10px;min-height:44px;max-width:100%">
     ${c.algs.map((a, i) => `<option value="${i}" ${i === T.algIdx ? 'selected' : ''}>${a.ref ? 'Reference' : 'Alternative ' + i} (${a.moves.length} moves)${T.tab === 'watch' || !hidden() ? ': ' + esc(algText(a.moves)) : ''}</option>`).join('')}</select>`; }
  function switchTab(t) { T.tab = t; if (t === 'practice') { T.locked = true; T.front = prefs().front; } T.playing = false; T.note = ''; queue = Promise.resolve(); if (t === 'watch') { T.step = 0; T.shown = -1; setCube(view, c.start); } else showStart(); renderSide(); }

  // ----- side -----
  function renderSide() { const fs = isFS(); host.classList.toggle('fs', fs); document.body.classList.toggle('fsp', fs);
    view.arrows = T.tab === 'watch'; if (T.tab !== 'watch' && !T._ha) view.showArrow(null);
    if (fs) { renderFS(); syncLock(); fit(); return; }
    view.root.style.removeProperty('--s'); head();
    const side = $('#side'); side.innerHTML = tabsHTML() + (T.tab === 'watch' ? watchHTML() : practiceHTML());
    $$('.tabs button', side).forEach(b => b.onclick = () => switchTab(b.dataset.t));
    const sel = $('#algSel', side); if (sel) sel.onchange = () => { T.algIdx = +sel.value; T.entered = []; T.hintLog = []; T.hint = null; T.result = null; T.step = 0; T.shown = -1; T.note = ''; T.tab === 'watch' ? setCube(view, c.start) : showStart(); renderSide(); };
    T.tab === 'watch' ? bindWatch(side) : bindPractice(side); syncLock(); }

  // ----- watch -----
  function watchHTML() { const a = alg(), done = T.step, len = a.length;
    return `<div class="panel tight"><div class="stephead"><b>${T.shown < 0 ? 'READY' : 'STEP ' + (T.shown + 1) + ' / ' + len}</b><span class="muted small">${len} moves</span></div>
      <div class="segbar" role="group" aria-label="Steps">${a.map((m, i) => `<button data-i="${i}" aria-label="Show step ${i + 1}" class="${i <= T.shown ? 'on' : ''} ${i === T.shown ? 'cur' : ''}"></button>`).join('')}</div>
      <div class="player"><button class="btn sm" id="wP" ${done === 0 ? 'disabled' : ''}>Back</button><button class="btn sm primary grow" id="wPlay">${T.playing ? 'Pause' : done >= len ? 'Replay' : 'Play'}</button>
       <button class="btn sm" id="wN" aria-label="Next move" ${done >= len ? 'disabled' : ''}>Next move</button><button class="btn sm" id="wR">Restart</button>
       <select id="wS" aria-label="Animation speed">${['slow', 'normal', 'fast'].map(s => `<option value="${s}" ${L.settings().speed === s ? 'selected' : ''}>${s[0].toUpperCase() + s.slice(1)}</option>`).join('')}</select></div>
      <div class="explain" id="ex">${explainHTML()}</div>
      <details class="fold" style="margin-top:10px" ${matchMedia('(min-width:981px)').matches ? 'open' : ''}><summary>Before \u2192 after</summary><div class="ba"><div><small>BEFORE</small><div id="baB"></div></div><div class="go">\u2192</div><div><small>AFTER</small><div id="baA"></div></div></div></details>
      ${mode === 'learn' ? `<button class="btn primary wide" id="toPractice" style="margin-top:10px">Try this case yourself</button>` : ''}</div>
     <div class="panel tight"><div class="row" style="justify-content:space-between"><div class="alg">${esc(algText(a))}</div><span class="muted small">${len} moves</span></div>${algSelect()}
      <ol class="steps">${a.map((m, i) => `<li><button data-i="${i}" class="${i === T.shown ? 'now' : i < T.shown ? 'done' : ''}"><span class="mv">${nice(m)}</span><span class="t">${isLastLayer ? 'Track the top-layer pieces as this move cycles or swaps them. Keep the yellow top face oriented.' : esc(L.explainMove(c, a, i, T.algIdx === 0).why)}</span></button></li>`).join('')}</ol></div>
     ${notationHTML(false)}
     <details class="panel tight fold"><summary>The situation</summary>${c.note && !hidden() ? `<p class="muted small" style="margin-top:8px">${esc(c.note)}</p>` : ''}<ul class="facts">${situationLines()}</ul></details>`; }
  function explainHTML() {
    const a=alg(),j=Math.max(T.shown,0);
    if(isLastLayer)return `${T.shown<0?'<div class="upnext">Starting position. Up next:</div>':''}<div class="row" style="align-items:baseline;gap:10px;margin-bottom:6px"><span class="big">${nice(a[j])}</span><b>Move ${j+1} of ${a.length}</b></div><div class="abc"><div><h5>What to watch</h5><p>Track the top-layer pieces as this move changes their positions.</p></div><div><h5>Keep oriented</h5><p class="mono">Yellow top face</p></div><div><h5>Goal</h5><p>${isPLL?'Match all four side faces to their centres.':'Orient the required yellow stickers upward.'}</p></div></div>`;
    const info=L.stepInfo(c,a,j,T.algIdx===0);
    return `${T.shown<0?'<div class="upnext">Starting position. Up next:</div>':''}<div class="row" style="align-items:baseline;gap:10px;margin-bottom:6px"><span class="big">${nice(a[j])}</span><b>Move ${j+1} of ${a.length}</b></div><div class="abc"><div><h5>What happens</h5><p>${esc(info.what)}</p></div><div><h5>Where the pieces go</h5><p class="mono"><span class="tc">${esc(info.corner)}</span><br><span class="te">${esc(info.edge)}</span></p></div><div><h5>Why it matters</h5><p>${esc(info.why)}</p></div></div>`;
  }
  function mountMini(sel, st) { const h = $(sel); if (h) mountCube(h, c, st, { mini: true, mode: T.viewMode, from: view }); }
  function bindWatch(side) { const a = alg(), jump = i => { if (T.busy) return; T.playing = false; T.step = i + 1; T.shown = i; setCube(view, stateAfter(c, a, i + 1)); view.flash(a[i]); renderSide(); };
    $$('.steps button, .segbar button', side).forEach(b => b.onclick = () => jump(+b.dataset.i));
    $('#wR').onclick = () => { if (T.busy) return; resetWatch(); renderSide(); };
    $('#wP').onclick = async () => { if (T.busy || T.step === 0) return; T.playing = false; T.busy = true; view.arrows = false; const i = T.step - 1; await view.move(E.invMove(a[i]), speedMs()); T.step = i; T.shown = i - 1; T.busy = false; renderSide(); };
    $('#wN').onclick = () => { T.playing = false; stepFwd(); };
    $('#wPlay').onclick = play;
    $('#wS').onchange = e => { L.settings().speed = e.target.value; L.save(); };
    const tp = $('#toPractice'); if (tp) tp.onclick = () => { T.playing = false; restart(); };
    const j = Math.max(T.shown, 0); mountMini('#baB', stateAfter(c, a, j)); mountMini('#baA', stateAfter(c, a, j + 1));
    if (!T.busy && !T.playing && T.step < a.length) view.showArrow(a[T.step]); else if (!T.busy) view.showArrow(null);
    caption(T.shown < 0 ? 'Start' : `After move <b>${T.step}</b> of ${a.length}`); }
  function resetWatch() { T.playing = false; T.step = 0; T.shown = -1; setCube(view, c.start); }
  async function stepFwd() { const a = alg(); if (T.busy || T.step >= a.length || T.dead) return false; T.busy = true; T.shown = T.step; view.arrows = true; const ex = $('#ex'); if (ex) ex.innerHTML = explainHTML();
    const m = a[T.step]; caption(`Turning <b>${nice(m)}</b>`); await view.move(m, speedMs()); if (T.dead) return false; T.step++; T.busy = false; sfx.tick(); renderSide(); return true; }
  async function play() { if (T.playing) { T.playing = false; renderSide(); return; } if (T.busy) return; if (T.step >= alg().length) resetWatch();
    T.playing = true; renderSide(); while (T.playing && !T.dead && T.step < alg().length) { const ok = await stepFwd(); if (!ok) break; await sleep(180); }
    T.playing = false; if (!T.dead) renderSide(); }

  // ----- practice -----
  const nBoxes = () => alg().length;
  function timerBlock() { if (mode === 'timed') return '';
    if (!L.settings().timer) return '';
    return T.timerStart == null ? `<button class="btn sm" id="tStart">Start timer</button>` : `<span class="timer" id="timer" style="font-size:22px">${fmtClock(elapsed())}</span>`; }
  function boxesHTML() { const n = nBoxes(), r = T.result, total = Math.max(n, T.entered.length);
    return `<div class="seqboxes" aria-label="Your turns">${Array.from({ length: total }, (_, i) => { const m = T.entered[i];
      let cls = m ? 'sbox fill' : 'sbox'; if (i >= n) cls += ' extra'; if (!m && i === T.entered.length) cls += ' next';
      if (r && !r.ok && r.fw != null && m && i < alg().length) cls = 'sbox fill ' + (i < r.fw ? 'good' : i === r.fw ? 'badm' : 'after');
      return `<div class="${cls}"><small>${i + 1}</small>${m ? nice(m) : ''}</div>`; }).join('')}</div>`; }
  function countsHTML() { const n = nBoxes(), k = T.entered.length; return `<div class="counts"><span>Reference: <b>${n} moves</b></span><span class="${k > n ? 'over' : ''}">Your attempt: <b>${k} move${k === 1 ? '' : 's'}</b></span></div>`; }
  function hintHTML() { if (!T.hintLog.length) return '';
    return `<div class="hints">${T.hintLog.slice(-3).map((h, k, arr) => { const idx = T.hintLog.length - arr.length + k + 1;
      return `<div class="hint-box"><b>Hint ${idx}</b> \u00b7 move ${h.pos + 1}${h.move ? ` <span class="big">${nice(h.move)}</span>` : ''}<br>${esc(h.text)}</div>`; }).join('')}</div>`; }
  function compareHTML() { const exp = alg(), r = T.result; const L2 = Math.max(exp.length, T.entered.length);
    const row = (arr, other, lab) => `<div><span class="lab">${lab}</span>${Array.from({ length: L2 }, (_, i) => arr[i] ? `<span class="m ${other[i] === arr[i] ? 'ok' : 'x'}">${nice(arr[i])}</span>` : '').join('')}</div>`;
    return `<div class="cmp">${row(T.entered, exp, 'Yours')}${row(exp, T.entered, 'Expected')}</div>`; }
  const rateCtx = () => ({ hints: T.hintsUsed, revealed: T.revealed, failed: L.db().attempts.filter(a => a.session === T.session && !a.success).length });
  function resultHTML() { const r = T.result; if (!r) return T.note ? `<p class="small" style="margin:10px 0;color:var(--warn)">${esc(T.note)}</p>` : '';
    if (isOLL && r.ok) { const st = OLL_DATA.stats(c.id); return `<div class="result win"><h3>${c.type === 'two-look-edge' ? 'Yellow cross oriented!' : 'OLL complete!'}</h3><p>Your cube state meets the OLL goal while keeping the Cross and F2L pairs solved.</p><p class="small muted">${T.entered.length} turns · ${T.hintsUsed} hints · ${st.noHintSuccesses} successful solves without hints · ${st.mastery}</p><div class="row" style="margin-top:12px"><button class="btn primary" id="rNext">Next OLL case</button><button class="btn" id="rAgain2">Retry case</button></div></div>`; }
    if (isPLL && r.ok) { const st=PLL_DATA.stats(c.id); return `<div class="result win"><h3>PLL complete — cube solved!</h3><p>Every corner and edge is in its correct position. The top face stayed oriented and the Cross/F2L remained solved.</p><p class="small muted">${T.entered.length} turns · ${T.hintsUsed} hints · ${st.noHintSuccesses} unassisted solves · ${st.mastery}</p><div class="row" style="margin-top:12px"><button class="btn primary" id="rNext">Next PLL case</button><button class="btn" id="rAgain2">Retry case</button></div></div>`; }
    const ev = r.ev;
    if (r.ok) { const eff = ev.merged === ev.ref ? 'Same length as the reference.' : ev.merged < ev.ref ? 'Shorter than the reference.' : `${ev.merged - ev.ref} more move${ev.merged - ev.ref > 1 ? 's' : ''} than the reference.`;
      return `<div class="result win"><h3>Pair inserted!</h3><p>Moves used: <b>${ev.moves}</b>${ev.merged !== ev.moves ? ` (${ev.merged} after merging repeats)` : ''} \u00b7 Reference: <b>${ev.ref}</b>. ${eff}</p>
       <p class="small" style="margin-top:6px">${ev.exact ? 'Matches the reference algorithm.' : 'Not the reference sequence, but the cube confirms the pair is inserted and nothing solved was disturbed.'}</p>
       <p style="margin-top:6px">${r.time != null ? `Time <b>${fmtClock(r.time)}</b>${r.pr ? ' \u2014 <b style="color:var(--ok)">new personal best for this case</b>' : ''}. ` : ''}Hints used: <b>${T.hintsUsed}</b>${T.revealed ? ' (solution was revealed)' : ''}.</p>
       ${T.compare ? compareHTML() : ''}
       <p class="small muted" style="margin-top:12px">How confident are you with this case?</p>
       <div class="rate"><button class="btn" id="rAgain"><b>Not confident</b><small>See again in ${L.intervalLabel(L.nextDue(c.id, 'again').ms)}</small></button><button class="btn primary" id="rGood"><b>Mastered</b><small>See again in ${L.intervalLabel(L.nextDue(c.id, 'mastered', rateCtx()).ms)}</small></button></div>${L.nextDue(c.id, 'mastered', rateCtx()).short ? `<p class="small muted" style="margin-top:6px">${L.nextDue(c.id, 'mastered', rateCtx()).short}.</p>` : ''}
       <div class="row" style="margin-top:10px"><button class="btn sm ghost" id="rNext">${mode === 'learn' ? 'Practice again' : 'Skip rating'}</button><button class="btn sm" id="rReplay">Replay reference solution</button><button class="btn sm" id="rMine">Replay my moves</button><button class="btn sm" id="rCmp">${T.compare ? 'Hide comparison' : 'Compare my attempt'}</button></div></div>`; }
    return `<div class="result lose"><h3>Not solved yet.</h3><ul class="diag">${ev.diag.map(d => `<li>${esc(d)}</li>`).join('')}</ul>
       <p class="muted small" style="margin-top:8px">Your cube stays exactly as you left it. ${ev.firstWrong != null && ev.firstWrong < alg().length ? `Your turns first differ from the reference at move ${ev.firstWrong + 1}.` : ''}</p>${T.compare ? compareHTML() : ''}
       <div class="row" style="margin-top:12px"><button class="btn primary" id="rRetry">Keep going</button><button class="btn" id="rRestart">Restart case</button><button class="btn" id="rReveal2">Replay correct solution</button><button class="btn" id="rCmp">${T.compare ? 'Hide comparison' : 'Compare my attempt'}</button></div></div>`; }
  function padHTML(done) { const g = list => list.map(([f, nm]) => `<div class="pgroup"><h4>${nm}</h4><div>${[f, f + "'", f + '2'].map(m => `<button data-m="${m}" ${done ? 'disabled' : ''}>${nice(m)}</button>`).join('')}</div></div>`).join('');
    return `<div class="pad" aria-label="Move buttons">${g(PAD)}</div><details class="fold" style="margin-top:8px" ${T.entered.some(m => 'xyz'.includes(m[0])) ? 'open' : ''}><summary>Cube rotations (x y z)</summary><div class="pad">${g(ROTS)}</div></details>`; }
  function guideHTML() { if (L.settings().guideSeen && !T.showGuide) return '';
    return `<div class="guide"><b>Turning the cube</b><ol><li><b>Lock View</b> to turn individual faces.</li><li><b>Drag a face</b> to turn it. Let go to snap.</li><li><b>Unlock View</b> to look at the other sides.</li></ol><button class="btn sm primary" id="guideOk">Got it</button></div>`; }
  function practiceHTML() { const done = T.result && T.result.ok, k = T.entered.length;
    return `<div class="panel tight">${guideHTML()}<div class="row" style="justify-content:space-between;min-height:28px">${countsHTML()}${timerBlock()}</div>
      ${boxesHTML()}
      <div class="actions"><button class="btn sm" id="bUndo" ${k && !done ? '' : 'disabled'}>Undo</button><button class="btn sm" id="bRedo" ${T.redo && T.redo.length && !done ? '' : 'disabled'}>Redo</button><button class="btn sm" id="bRestart" ${done ? 'disabled' : ''}>Restart case</button>
        ${L.settings().hints ? `<button class="btn sm" id="bHint" ${done ? 'disabled' : ''}>Hint ${T.hintsUsed ? '(' + T.hintsUsed + ')' : ''}</button>` : ''}<button class="btn sm primary grow" id="bSubmit" ${done ? 'disabled' : ''}>Submit</button></div>
      ${T.undoRestart ? `<div class="undobar"><span>Case restarted.</span><button class="btn sm" id="bUndoRestart">Undo restart</button></div>` : ''}
      ${hintHTML()}${T.result ? resultHTML() : (T.note ? resultHTML() : '')}
      <details class="fold" style="margin-top:10px"><summary>Alternative input: use notation buttons</summary>${padHTML(done)}</details>
      <details class="fold" style="margin-top:8px"><summary>More</summary><div class="row" style="margin-top:10px">${algSelect()}${L.settings().hints && !done && !T.revealed ? '<button class="btn sm ghost" id="bReveal">Reveal full solution</button>' : ''}${o.onNext && !done ? '<button class="btn sm ghost" id="bSkip">Skip case</button>' : ''}</div><ul class="facts">${situationLines()}</ul>${notationHTML(false)}</details></div>`; }
  function afterPush() { T.hintHidden = T.hintLog.length; T.redo = []; T.result = null; T.note = ''; T.undoRestart = null; sfx.tick(); renderSide(); }
  function pushOrCancel(m) { const before = T.entered.slice(), last = before[before.length - 1];
    const normalized = L.normalizeMoves(before.concat(m));
    if (last && normalized.length < before.length) { T.cancelled = last + ' ' + m; toast(last + ' then ' + m + ' cancel out \u2014 removed from your moves.'); }
    T.entered = normalized; }
  function addTurn(m) { pushOrCancel(m); afterPush(); autoCheck(); }
  function addMove(m) { pushOrCancel(m); afterPush(); enqueue(async () => { await view.move(m, stepMs()); autoCheck(); }); }
  function redoTurn() { if (!T.redo || !T.redo.length) return; const m = T.redo.pop(); T.entered.push(m); T.result = null; T.note = ''; enqueue(async () => { await view.move(m, stepMs()); autoCheck(); }); renderSide(); }
  function undoTurn() { if (!T.entered.length) return; const m = T.entered.pop(); (T.redo = T.redo || []).push(m); T.result = null; T.note = ''; T.undoRestart = null; enqueue(async () => { await view.move(E.invMove(m), stepMs()); autoCheck(); }); renderSide(); }
  function restartCase() { recordMiss(); const back = { entered: T.entered.slice(), hintLog: T.hintLog.slice(), hint: T.hint };
    T.entered = []; T.redo = []; T.hintLog = []; T.hint = null; T.result = null; T.note = ''; T.compare = false; T._miss = null; T.t0 = performance.now(); T.undoRestart = back.entered.length ? back : null; enqueue(() => setCube(view, c.start)); renderSide(); }
  function bindPractice(side) {
    caption(T.entered.length ? `After your move <b>${T.entered.length}</b>: <b>${nice(T.entered[T.entered.length - 1])}</b>` : 'Starting position');
    $$('.pad button', side).forEach(b => b.onclick = () => addMove(b.dataset.m));
    $('#bUndo').onclick = undoTurn; $('#bRedo').onclick = redoTurn; $('#bRestart').onclick = restartCase;
    const bu = $('#bUndoRestart'); if (bu) bu.onclick = () => { const b = T.undoRestart; T.entered = b.entered; T.hintLog = b.hintLog; T.hint = b.hint; T.undoRestart = null; enqueue(() => setCube(view, E.applySeq(c.start, T.entered))); renderSide(); };
    const go = $('#guideOk'); if (go) go.onclick = () => { L.settings().guideSeen = true; L.save(); T.showGuide = false; renderSide(); };
    const bh = $('#bHint'); if (bh) bh.onclick = hint;
    $('#bSubmit').onclick = submit;
    const ts = $('#tStart'); if (ts) ts.onclick = () => { T.timerStart = performance.now(); startTick(); renderSide(); };
    const rv = $('#bReveal'); if (rv) rv.onclick = reveal;
    const sk = $('#bSkip'); if (sk) sk.onclick = () => o.onNext();
    const rr = $('#rRetry'); if (rr) rr.onclick = () => { T.result = null; renderSide(); };
    const rs = $('#rRestart'); if (rs) rs.onclick = restartCase;
    const rc = $('#rCmp'); if (rc) rc.onclick = () => { T.compare = !T.compare; renderSide(); };
    const r2 = $('#rReveal2'); if (r2) r2.onclick = reveal;
    const rm = $('#rMine'); if (rm) rm.onclick = replayMine;
    const rp = $('#rReplay'); if (rp) rp.onclick = () => { switchTab('watch'); play(); };
    const rate = r => { const card = L.rateCard(c.id, r, rateCtx()); toast(r === 'mastered' ? 'Mastered. Back in ' + L.intervalLabel(card.due - Date.now()) : 'Noted. This one comes back in ' + L.intervalLabel(card.due - Date.now())); if (o.onNext) o.onNext(); else restart(); };
    const ra = $('#rAgain'); if (ra) ra.onclick = () => rate('again'); const rg = $('#rGood'); if (rg) rg.onclick = () => rate('mastered');
    const rn = $('#rNext'); if (rn) rn.onclick = () => { if (o.onNext) o.onNext(); else restart(); }; }
  function hint() {
    if (isLastLayer) {
      const pos=T.entered.length, m=alg()[pos];
      if(!m){T.note='No more reference moves remain. Keep turning until the '+(isPLL?'cube is solved.':'OLL goal is reached.');return renderSide();}
      T.hintsUsed++;T.hint={pos,stage:3};T.hintLog.push({pos,stage:3,text:'Suggested next move',move:m});
      view.arrows=true;view.flash(m,3600);view.showArrow(m);
      clearTimeout(T._ha);T._ha=setTimeout(()=>{T._ha=null;view.showArrow(null);view.arrows=false;},3600);
      T.note='Hint: '+nice(m);renderSide();return;
    }
    const n = nBoxes(); let pos, stage;
    if (T.hint && T.hint.pos >= T.entered.length) { if (T.hint.stage < 3) { pos = T.hint.pos; stage = T.hint.stage + 1; } else { pos = T.hint.pos + 1; stage = 1; } } else { pos = T.entered.length; stage = 1; }
    if (pos >= n) { T.note = 'You have seen every move of the reference algorithm.'; return renderSide(); }
    const m = alg()[pos], tx = L.hintTexts(c, alg(), pos, T.algIdx === 0);
    T.hint = { pos, stage }; T.hintsUsed++; T.hintLog.push({ pos, stage, text: tx[stage - 1], move: stage >= 2 ? m : null });
    if (stage === 1) view.pulse(3600); else { view.arrows = true; view.flash(m, 3600); view.showArrow(m); clearTimeout(T._ha); T._ha = setTimeout(() => { T._ha = null; view.showArrow(null); view.arrows = false; }, 3600); }
    T.note = ''; renderSide();
  }
  function reveal() { if (isLastLayer) { T.revealed = true; T.showRef = true; renderSide(); return; } recordMiss(); T.revealed = true; T.hintsUsed = Math.max(T.hintsUsed, 0); T.tab = 'watch'; T.step = 0; T.shown = -1; setCube(view, c.start); renderSide(); play(); }
  async function replayMine() { if (T.busy) return; T.busy = true; setCube(view, c.start); await sleep(250); for (const m of T.entered) { if (T.dead) return; await view.move(m, speedMs()); await sleep(120); }
    T.busy = false; caption(E.isGoal(view.state) ? 'Your moves end with the pair solved.' : 'This is where your moves leave the cube.'); }
  function restart() { T.entered = []; T.hintLog = []; T.hint = null; T.hintsUsed = 0; T.result = null; T.revealed = false; T.compare = false; T.finalTime = null; T._miss = null; T.t0 = performance.now(); T.session = String(Date.now()) + Math.random().toString(36).slice(2, 5);
    T.timerStart = mode === 'timed' ? performance.now() : null; if (mode === 'timed') startTick(); T.tab = 'practice'; showStart(); renderSide(); }
  function submit() {
    if (!T.entered.length) { T.note = 'Turn the cube first, then press Submit.'; return renderSide(); }
    if (isOLL) {
      const state=E.applySeq(c.start,T.entered),ok=OLL_DATA.isGoal(state,c);
      if(!ok){T.note=c.type==='two-look-edge'?'Orient all four top-layer edges while keeping F2L solved.':'Orient all nine top-face stickers while keeping F2L solved.';sfx.bad();return renderSide();}
      const time=T.timerStart!=null?Math.round(performance.now()-T.timerStart):null;
      OLL_DATA.recordAttempt(c.id,{success:true,hinted:T.hintsUsed>0||T.revealed,task:'interactive',elapsedMs:performance.now()-T.t0});
      const st=OLL_DATA.stats(c.id);
      T.result={ok:true,time,ev:{moves:T.entered.length,ref:alg().length,exact:false,merged:T.entered.length},ollStats:st};
      T.finalTime=time;stopTimer();sfx.ok();renderSide();return;
    }
    if (isPLL) {
      const state=E.applySeq(c.start,T.entered),ok=PLL_DATA.isGoal(state,c);
      if(!ok){T.note='Keep the yellow top face oriented, then place every corner and edge above its matching side centre. A final U adjustment is accepted.';sfx.bad();return renderSide();}
      const time=T.timerStart!=null?Math.round(performance.now()-T.timerStart):null;
      PLL_DATA.recordAttempt(c.id,{success:true,hinted:T.hintsUsed>0||T.revealed,task:'interactive',elapsedMs:performance.now()-T.t0});
      T.result={ok:true,time,ev:{moves:T.entered.length,ref:alg().length,exact:false,merged:T.entered.length}};
      T.finalTime=time;stopTimer();sfx.ok();renderSide();return;
    }
    const exp = alg(), ev = L.evaluate(c, T.entered), ok = ev.ok;
    const time = T.timerStart != null ? Math.round(performance.now() - T.timerStart) : null, before = L.caseStats(c.id).bestTime;
    L.addAttempt({ caseId: c.id, ts: Date.now(), mode, timed: mode === 'timed', success: ok, submitted: T.entered.slice(), expected: exp.slice(), firstWrong: ok ? null : ev.firstWrong, time, hints: T.hintsUsed, revealed: T.revealed,
      session: T.session, algName: c.algs[T.algIdx].name, actual: T.entered.length, ref: exp.length, exact: ev.exact, final: ev.final, diag: ev.diag });
    T.result = { ok, alt: ev.alt, fw: ev.firstWrong, time, pr: ok && time != null && (before == null || time < before), ev };
    if (ok) { L.db().attempts.forEach(a => { if (a.session === T.session) a.eventually = true; }); L.save(); T.finalTime = time; stopTimer(); sfx.ok(); } else sfx.bad();
    renderSide();
  }


  // ----- full-screen practice -----
  const isFS = () => T.tab === 'practice';
  const IC = { undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>', redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>', rev: '<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/>',
    hint: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z"/>', more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
    front: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M9 16V8h6M9 12h4"/>' };
  const ico = p => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  function fit() { const h = $('#cubeHost'); if (!h || !isFS()) return; const r = h.getBoundingClientRect(); if (!r.width || !r.height) return;
    view.root.style.setProperty('--s', Math.max(26, Math.min(r.width / 4.9, r.height / 6.6)).toFixed(1) + 'px'); }
  { const ro = new ResizeObserver(() => fit()); ro.observe(host); window.addEventListener('resize', fit); onLeave(() => { ro.disconnect(); window.removeEventListener('resize', fit); host.classList.remove('fs'); document.body.classList.remove('fsp'); }); }
  const refShown = () => !hidden() || !!T.showRef;
  function recordMiss() {
    if (!T.entered.length || (T.result && T.result.ok) || T._miss === T.entered.join(' ')) return;
    T._miss = T.entered.join(' ');
    if (isLastLayer) {
      const tracker=isPLL?PLL_DATA:OLL_DATA;
      tracker.recordAttempt(c.id,{success:false,hinted:T.hintsUsed>0||T.revealed,task:'interactive',elapsedMs:performance.now()-T.t0});
      return;
    }
    const exp = alg(), ev = L.evaluate(c, T.entered), time = T.timerStart != null ? Math.round(performance.now() - T.timerStart) : null;
    L.addAttempt({ caseId: c.id, ts: Date.now(), mode, timed: mode === 'timed', success: false, submitted: T.entered.slice(), expected: exp.slice(), firstWrong: ev.firstWrong, time, hints: T.hintsUsed, revealed: T.revealed,
      session: T.session, algName: c.algs[T.algIdx].name, actual: T.entered.length, ref: exp.length, exact: false, final: ev.final, diag: ev.diag });
  }
  onLeave(() => { try { recordMiss(); } catch (e) { /* ignore */ } });
  function autoCheck() {
    if (T.dead || T.tab !== 'practice' || (T.result && T.result.ok) || !T.entered.length) return;
    const state=E.applySeq(c.start,T.entered);
    const success=isOLL?OLL_DATA.isGoal(state,c):isPLL?PLL_DATA.isGoal(state,c):L.evaluate(c,T.entered).ok;
    if(success)submit();
  }
  function renderTop() { const a = alg(), k = T.entered.length, show = refShown(), hinted = {}; T.hintLog.forEach(h => { if (h.move) hinted[h.pos] = h.move; });
    const ref = a.map((m, i) => { const t = show ? m : hinted[i] || ''; return `<div class="sbox ${t ? 'fill' : ''} ${i === k ? 'next' : ''}"><small>${i + 1}</small>${t ? nice(t) : '\u00b7'}</div>`; }).join('');
    const you = T.entered.map((m, i) => `<div class="sbox fill ${i === k - 1 ? 'cur' : ''} ${i >= a.length ? 'extra' : ''}"><small>${i + 1}</small>${nice(m)}</div>`).join('') + (T.result && T.result.ok ? '' : `<div class="sbox next"><small>${k + 1}</small></div>`);
    const tm = timerBlock();
    const seqMarkup = sequence ? '<div class="fs-sequence-nav"><div class="fs-sequence-copy"><b>'+esc(sequence.label||('ORDER '+sequence.order))+' · ALGORITHM '+(sequence.index+1)+' / '+sequence.total+'</b><small>'+(sequence.total-sequence.index-1)+' more algorithm'+(sequence.total-sequence.index-1===1?'':'s')+' after this</small></div><div class="fs-sequence-actions"><button class="btn sm" type="button" id="fsAlgPrev" '+(sequence.index===0?'disabled':'')+'>Previous</button><button class="btn primary sm" type="button" id="fsAlgNext">'+(sequence.index===sequence.total-1?(sequence.label&&sequence.label.startsWith('FILTERED')?'Complete selection':'Complete order'):'Next algorithm')+'</button></div></div>' : '';
    $('#fsTop').innerHTML = `${isLastLayer ? `<div class="fsoll-label"><b>${esc(c.name)}</b><span>${isPLL ? 'Goal: permute all last-layer corners and edges until the entire cube is solved.' : c.type === 'two-look-edge' ? 'Goal: orient the four top edges to make the yellow cross.' : 'Goal: orient all nine top stickers while keeping F2L solved.'}</span></div>` : ''}<div class="fsrow"><button class="fsback" id="fsBack" aria-label="${mode === 'learn' ? 'Back to Watch and Learn' : 'Back'}" title="${mode === 'learn' ? 'Back to Watch and Learn' : 'Back'}">‹</button><span class="lab">REF</span><div class="fsb">${ref}</div>${tm ? `<div class="fstime">${tm}</div>` : ''}</div>
      <div class="fsrow"><span class="lab you">YOU</span><div class="fsb" id="youB">${you}</div><span class="cnt ${k > a.length ? 'over' : ''}">${k}/${a.length}</span></div>${seqMarkup}`;
    $('#fsBack').onclick = () => {
      if (mode === 'learn' && T.tab === 'practice') {
        switchTab('watch');
        if (sequence) {
          const [routePath, queryString = ''] = location.hash.slice(2).split('?');
          const params = new URLSearchParams(queryString);
          params.delete('tab');
          const cleanHash = '#/' + routePath + (params.toString() ? '?' + params.toString() : '');
          history.replaceState(history.state, '', cleanHash);
        }
      } else history.back();
    };
    const seqPrev=$('#fsAlgPrev'); if(seqPrev)seqPrev.onclick=()=>{if(o.onPrevious)o.onPrevious();};
    const seqNext=$('#fsAlgNext'); if(seqNext)seqNext.onclick=()=>{if(o.onNext)o.onNext();};
    const ts = $('#tStart'); if (ts) ts.onclick = () => { T.timerStart = performance.now(); startTick(); renderSide(); };
    const yb = $('#youB'); if (yb) yb.scrollLeft = yb.scrollWidth; }
  function renderTools() { const done = !!(T.result && T.result.ok), k = T.entered.length;
    const b = (id, p, lab, on, dis) => `<button class="tb ${on ? 'on' : ''}" id="${id}" title="${lab}" aria-label="${lab}" ${on !== undefined && id.match(/Lock|Front/) ? `aria-pressed="${!!on}"` : ''} ${dis ? 'disabled' : ''}>${ico(p)}<span>${lab}</span></button>`;
    $('#fsTools').innerHTML = b('tUndo', IC.undo, 'Undo', false, !k || done) + b('tRedo', IC.redo, 'Redo', false, !(T.redo && T.redo.length) || done) + b('tRevert', IC.rev, 'Revert', false, done)
      + (L.settings().hints ? b('tHint', IC.hint, 'Hint' + (T.hintsUsed ? ' ' + T.hintsUsed : ''), false, done) : '')
      + b('tLock', LOCK_SVG(T.locked).replace(/^<svg[^>]*>|<\/svg>$/g, ''), T.locked ? 'Locked' : 'Unlocked', T.locked, T.gesture)
      + b('tFront', IC.front, T.front ? 'F Lock On' : 'F Lock', !!T.front, T.gesture) + b('tMore', IC.more, 'More', !!T.menu, false);
    $('#tUndo').onclick = undoTurn; $('#tRedo').onclick = redoTurn; $('#tRevert').onclick = restartCase;
    const th = $('#tHint'); if (th) th.onclick = hint;
    $('#tLock').onclick = () => { if (T.gesture) return; T.locked = !T.locked; if (!T.locked) T.half = false; syncLock(); };
    $('#tFront').onclick = () => { if (T.gesture) return; if (T.front) { T.front = false; T.half = false; T.pick = false; syncLock(); renderOv(); } else { T.pick = !T.pick; renderOv(); } };
    $('#tMore').onclick = () => { T.menu = !T.menu; renderMenu(); renderTools(); }; }
  const rate = r => { const card = L.rateCard(c.id, r, rateCtx()); toast(r === 'mastered' ? 'Mastered. Back in ' + L.intervalLabel(card.due - Date.now()) : 'Noted. This one comes back in ' + L.intervalLabel(card.due - Date.now())); if (o.onNext) o.onNext(); else restart(); };
  function renderOv() { const r = T.result, parts = [];
    if (isPLL && r && r.ok) {
      const st=PLL_DATA.stats(c.id);
      parts.push(`<div class="ov win"><div class="wt"><b>✓ PLL complete — cube solved!</b><span>${r.ev.moves} turns · ${T.hintsUsed} hints · ${st.noHintSuccesses} unassisted solves · ${st.mastery}</span></div><div class="r3"><button class="btn sm ghost" id="rAgain2">Retry case</button><button class="btn sm primary" id="rNext">${o.onNext?'Next case':'Done'}</button></div></div>`);
    }
    else if (isOLL && r && r.ok) {
      const st=OLL_DATA.stats(c.id);
      parts.push(`<div class="ov win"><div class="wt"><b>✓ ${c.type==='two-look-edge'?'Yellow cross oriented!':'OLL complete!'}</b><span>${r.ev.moves} turns · ${T.hintsUsed} hints · ${st.noHintSuccesses} unassisted solves · ${st.mastery}</span></div><div class="r3"><button class="btn sm ghost" id="rAgain2">Retry case</button><button class="btn sm primary" id="rNext">${o.onNext?'Next case':'Done'}</button></div></div>`);
    }
    else if (r && r.ok) { const ev = r.ev, nm = L.nextDue(c.id, 'mastered', rateCtx());
      parts.push(`<div class="ov win"><div class="wt"><b>\u2713 Pair inserted</b><span>${ev.moves} move${ev.moves === 1 ? '' : 's'} \u00b7 ref ${ev.ref}${r.time != null ? ' \u00b7 ' + fmtClock(r.time) : ''}${ev.exact ? '' : ' \u00b7 own solution'}${T.hintsUsed ? ' \u00b7 ' + T.hintsUsed + ' hint' + (T.hintsUsed > 1 ? 's' : '') : ''}</span></div>
        <div class="r2"><button class="btn" id="rAgain"><b>Not confident</b><small>${L.intervalLabel(L.nextDue(c.id, 'again').ms)}</small></button><button class="btn primary" id="rGood"><b>Mastered</b><small>${L.intervalLabel(nm.ms)}</small></button></div>
        <div class="r3"><button class="btn sm ghost" id="rWatch">Watch solution</button><button class="btn sm ghost" id="rAgain2">Retry case</button><button class="btn sm ghost" id="rNext">${o.sequence ? 'Next algorithm →' : o.onNext ? 'Skip rating' : 'Done'}</button></div></div>`); }
    else {
      if (T.pick) parts.push(`<div class="ov pick"><b>Lock which face to the front?</b><div class="chips">${[...'UDFBLR'].map(f => `<button class="chip6 ${T.front && T.locked && T.ref === f ? 'cur' : ''}" data-f="${f}" style="--cc:var(--c${E.colorOfId(E.slotAt(E.FACE_NORMALS[E.FACE_LETTERS.indexOf(f)], E.FACE_NORMALS[E.FACE_LETTERS.indexOf(f)]))})"><b>${f}</b><small>${FNAME[f]}</small></button>`).join('')}</div><span class="small muted">You can also tap a centre sticker.</span></div>`);
      if (!L.settings().guideSeen || T.showGuide) parts.push(`<div class="ov guide"><b>Turning the cube</b><ol><li><b>Drag a face</b> to turn it. Let go to snap.</li><li><b>Orient</b>: pick any of the six faces (or tap its centre sticker) to lock it to the front, then drag its columns and rows.</li><li><b>Unlock</b> lets you rotate the cube and pick another centre.</li></ol><button class="btn sm primary" id="guideOk">Got it</button></div>`);
      if (T.undoRestart) parts.push(`<div class="ov row1"><span>Case reverted</span><button class="btn sm" id="ovUndoR">Undo revert</button></div>`);
      const hs = T.hintLog.length > (T.hintHidden || 0) ? T.hintLog[T.hintLog.length - 1] : null;
      if (hs) parts.push(`<div class="ov hintc"><div><b>Hint ${T.hintLog.length}</b> \u00b7 move ${hs.pos + 1}${hs.move ? ` <span class="big">${nice(hs.move)}</span>` : ''}<br>${esc(hs.text)}</div><button class="x" id="hintX" aria-label="Dismiss hint">\u2715</button></div>`);
      if (T.note) parts.push(`<div class="ov row1"><span>${esc(T.note)}</span><button class="x" id="noteX" aria-label="Dismiss">\u2715</button></div>`); }
    $('#fsOv').innerHTML = parts.join('');
    const g = id => $(id, $('#fsOv')), on = (id, fn) => { const e = g(id); if (e) e.onclick = fn; };
    $$('.chip6', $('#fsOv')).forEach(b => b.onclick = () => selectFace(b.dataset.f));
    on('#rAgain', () => rate('again')); on('#rGood', () => rate('mastered')); on('#rWatch', () => { switchTab('watch'); play(); }); on('#rAgain2', () => restart()); on('#rNext', () => { if (o.onNext) o.onNext(); else history.back(); });
    on('#guideOk', () => { L.settings().guideSeen = true; L.save(); T.showGuide = false; renderSide(); });
    on('#ovUndoR', () => { const b = T.undoRestart; T.entered = b.entered; T.hintLog = b.hintLog; T.hint = b.hint; T.undoRestart = null; enqueue(() => setCube(view, E.applySeq(c.start, T.entered))); renderSide(); });
    on('#hintX', () => { T.hintHidden = T.hintLog.length; renderOv(); }); on('#noteX', () => { T.note = ''; renderOv(); }); }
  T.opt = { ...prefs().opt };
  function renderMenu() { const m = $('#fsMenu'); if (!T.menu) { m.hidden = true; m.innerHTML = ''; return; } m.hidden = false; const done = !!(T.result && T.result.ok);
    const ck = (k, t) => `<label class="tog"><input type="checkbox" data-o="${k}" ${T.opt[k] ? 'checked' : ''}>${t}</label>`;
    m.innerHTML = `<div class="mh"><b>More</b><button class="x" id="mX" aria-label="Close">\u2715</button></div>
      <div class="mrow"><div class="seg" id="vm2"><button data-v="focus" class="${T.viewMode === 'focus' ? 'on' : ''}">Focus</button><button data-v="full" class="${T.viewMode === 'full' ? 'on' : ''}">Full cube</button></div></div>
      <div class="mrow tg">${ck('corner', 'Corner')}${ck('edge', 'Edge')}${ck('slot', 'Slot')}${ck('labels', 'Labels')}</div>
      <div class="mrow"><span class="ml">Look at</span>${['L', 'B', 'D'].map(f => `<button class="btn sm" data-look="${f}">${f}</button>`).join('')}<button class="btn sm" id="mReset">Reset view</button></div>
      ${T.front ? `<div class="mrow"><button class="btn sm ${T.half ? 'on' : ''}" id="mHalf">${T.half ? 'Half-turn: next drag' : '180\u00b0 turn (next drag)'}</button></div>` : ''}
      <div class="mrow"><label class="tog"><input type="checkbox" id="mRef" ${refShown() ? 'checked' : ''} ${!hidden() ? 'disabled' : ''}>Show reference moves</label></div>
      ${algSelect()}
      <details id="padD" ${T.padOpen ? 'open' : ''} style="margin-top:8px"><summary>Alternative input: notation buttons</summary>${padHTML(done)}</details>
      <div class="mrow" style="margin-top:8px"><button class="btn sm" id="mHelp">Gesture help</button>${L.settings().hints && !done && !T.revealed ? '<button class="btn sm" id="mReveal">Reveal solution</button>' : ''}${o.onNext && !done ? '<button class="btn sm" id="mSkip">Skip case</button>' : ''}</div>${notationHTML(false)}`;
    const q = (id, fn) => { const e = $(id, m); if (e) e.onclick = fn; };
    q('#mX', () => { T.menu = false; renderMenu(); renderTools(); });
    $$('#vm2 button', m).forEach(b => b.onclick = () => { setMode(b.dataset.v); renderMenu(); });
    $$('[data-o]', m).forEach(i => i.onchange = () => { T.opt[i.dataset.o] = i.checked; savePref('opt', { ...T.opt }); view.setDecor({ [i.dataset.o]: i.checked }); });
    $$('[data-look]', m).forEach(b => { b.disabled = !!(T.front && T.locked); b.onclick = () => { if (!T.gesture && !(T.front && T.locked)) view.lookAt(b.dataset.look); }; });
    q('#mReset', () => { if (T.gesture) return; if (T.front) { T.ref = 'F'; syncLock(); } view.resetView(); });
    q('#mHalf', () => { T.half = !T.half; syncLock(); renderMenu(); });
    const mr = $('#mRef', m); if (mr) mr.onchange = () => { T.showRef = mr.checked; renderTop(); renderMenu(); };
    const sel = $('#algSel', m); if (sel) sel.onchange = () => { T.algIdx = +sel.value; recordMiss(); T.entered = []; T.redo = []; T.hintLog = []; T.hint = null; T.result = null; T.note = ''; showStart(); renderSide(); };
    $$('.pad button', m).forEach(b => b.onclick = () => addMove(b.dataset.m));
    const pd = $('#padD', m); if (pd) pd.ontoggle = () => { T.padOpen = pd.open; };
    q('#mHelp', () => { T.showGuide = true; T.menu = false; renderSide(); });
    q('#mReveal', () => { T.menu = false; reveal(); });
    q('#mSkip', () => { recordMiss(); o.onNext(); }); }
  function renderFS() { renderTop(); renderOv(); renderMenu(); }

  // initial render
  if (T.tab === 'watch') { setCube(view, c.start); } else showStart();
  renderSide(); return T; }

// ---------- practice ----------
const pf = { stage: 'f2l', cat: 'all', groupBy: 'white', type: 'random', level: '1', selected: new Set(), ollType: 'two-look', ollGroup: 'dot', ollSelected: new Set(), lastOLL: null, pllType: 'two-look', pllGroup: 'edges', pllSelected: new Set(), lastPLL: null };
function practiceStageCases() { return pf.stage === 'f2l' ? L.unlockedCases() : []; }
function poolCases() {
  let p = practiceStageCases();
  if (pf.stage !== 'f2l') return [];
  if (pf.type === 'selected') return p.filter(c => pf.selected.has(c.id));
  if (pf.type === 'level') p = p.filter(c => pf.level === '5' ? c.core : String(Math.min(4, c.level)) === pf.level && L.levelUnlocked(+pf.level));
  const st = L.settings();
  return p.filter(c => {
    const inGroup = pf.cat === 'all' || (pf.groupBy === 'white'
      ? pf.cat.startsWith('white-') && f2lCaseOrientation(c).whiteFace === pf.cat.slice(6)
      : c.category === pf.cat);
    return inGroup && (st.difficulty === 'All' || c.difficulty === st.difficulty);
  });
}
let lastRandom = null;
function pickRandom() {
  let p = poolCases(); if (!p.length) return null;
  if (p.length > 1) p = p.filter(c => c.id !== lastRandom);
  if (pf.type === 'mixed') {
    const levels = [...new Set(p.map(c => Math.min(4, c.level || 1)))];
    if (levels.length) { const lv = levels[rand(levels.length)]; p = p.filter(c => Math.min(4, c.level || 1) === lv); }
  }
  const c = p[rand(p.length)]; lastRandom = c.id; return c;
}
function startRandom() {
  const c = pickRandom();
  if (!c) return toast('No unlocked cases match this practice setup.');
  const params = new URLSearchParams({case:c.id,mode:pf.type,groupBy:pf.groupBy,group:pf.cat});
  go('/practice/run?' + params.toString());
}
function ollPracticePool() {
  if (pf.ollType === 'two-look') return OLL_DATA.twoLookCases();
  if (pf.ollType === 'all') return OLL_DATA.cases.slice();
  if (pf.ollType === 'group') {
    if (pf.ollGroup === 'edges') return OLL_DATA.edgeCases.slice();
    return (OLL_DATA.groups().find(g=>g.id===pf.ollGroup)?.items||[]);
  }
  const all=OLL_DATA.edgeCases.concat(OLL_DATA.cases);
  return all.filter(c=>pf.ollSelected.has(c.id));
}
function startOLLPractice(excludeId) {
  let pool=ollPracticePool();
  if(!pool.length)return toast('Choose at least one OLL case to practise.');
  if(pool.length>1&&excludeId)pool=pool.filter(c=>c.id!==excludeId);
  const c=pool[rand(pool.length)];
  pf.lastOLL=c.id;
  const params=new URLSearchParams({case:c.id,set:pf.ollType});
  if(pf.ollType==='group')params.set('group',pf.ollGroup);
  if(pf.ollType==='selected')params.set('selected',[...pf.ollSelected].join(','));
  go('/practice/oll?'+params.toString());
}
function runOLLPractice(q) {
  const set=q.get('set');
  if(set&&['two-look','all','group','selected'].includes(set))pf.ollType=set;
  const group=q.get('group');
  if(group&&(group==='edges'||OLL_DATA.groups().some(g=>g.id===group)))pf.ollGroup=group;
  if(pf.ollType==='selected'&&q.has('selected'))pf.ollSelected=new Set(q.get('selected').split(',').filter(id=>OLL_DATA.byId(id)?.verified));
  const c=OLL_DATA.byId(q.get('case'));
  if(!c||!c.verified)return go('/practice?stage=oll');
  OLL_DATA.markSeen(c.id);
  const trainerCase={
    ...c,stage:'oll',slot:null,side:'right',difficulty:'Intermediate',level:5,tag:'oll',core:false,
    alg:c.moves.slice(),algs:[{name:'Reference',moves:c.moves.slice(),ref:true}]
  };
  app.innerHTML='<a class="back" href="#/practice?stage=oll&set='+encodeURIComponent(pf.ollType)+'">‹ OLL Practice</a><div id="tr"></div>';
  mountTrainer($('#tr'),{
    c:trainerCase,tab:'practice',mode:'practice',stage:'oll',
    reason:c.type==='two-look-edge'?'Goal: orient all four top-layer edges while keeping the Cross and F2L solved.':'Goal: orient all nine top-face stickers while keeping the Cross and F2L solved.',
    onNext:()=>startOLLPractice(c.id)
  });
}
function pOLLPractice(q) {
  const requested=q&&q.get('set');
  if(requested&&['two-look','all','group','selected'].includes(requested))pf.ollType=requested;
  const requestedGroup=q&&q.get('group');
  if(requestedGroup&&(requestedGroup==='edges'||OLL_DATA.groups().some(g=>g.id===requestedGroup)))pf.ollGroup=requestedGroup;
  if(pf.ollType==='selected'&&q&&q.has('selected'))pf.ollSelected=new Set(q.get('selected').split(',').filter(id=>OLL_DATA.byId(id)?.verified));
  const cases=OLL_DATA.cases,edges=OLL_DATA.edgeCases,groups=OLL_DATA.groups();
  if(!['two-look','all','group','selected'].includes(pf.ollType))pf.ollType='two-look';
  const modeOptions=[
    ['two-look','2-Look OLL','10 cases · orient edges, then corners'],
    ['all','Full OLL','All 57 verified algorithms'],
    ['group','By shape group','Focus on one OLL pattern group'],
    ['selected','Custom selection','Choose individual edge and OLL cases']
  ];
  const edgeFolder='<details class="practice-folder" data-oll-folder="edges"><summary><span class="practice-folder-key">E</span><span class="practice-folder-title"><b>Edge orientation</b><small>3 first-look cases · make the yellow cross</small></span><span class="practice-folder-arrow">+</span></summary><div class="practice-folder-content"><div class="practice-folder-actions"><button class="btn sm" type="button" data-oll-select-group="edges">Select all edge cases</button></div><div class="practice-case-list">'+edges.map(c=>'<label class="practice-case-option"><input type="checkbox" data-oll-select="'+c.id+'"'+(pf.ollSelected.has(c.id)?' checked':'')+'><span><b>'+esc(c.name)+'</b><small>'+esc(algText(c.tokens))+'</small></span></label>').join('')+'</div></div></details>';
  const folders=groups.map(g=>'<details class="practice-folder" data-oll-folder="'+g.id+'"><summary><span class="practice-folder-key">'+g.label.slice(0,1)+'</span><span class="practice-folder-title"><b>'+g.label+'</b><small>'+g.items.length+' cases'+(g.id==='oclL'?' · includes 2-Look corner step':'')+'</small></span><span class="practice-folder-arrow">+</span></summary><div class="practice-folder-content"><div class="practice-folder-actions"><button class="btn sm" type="button" data-oll-select-group="'+g.id+'">Select all in group</button></div><div class="practice-case-list">'+g.items.map(c=>'<label class="practice-case-option"><input type="checkbox" data-oll-select="'+c.id+'"'+(pf.ollSelected.has(c.id)?' checked':'')+'><span><b>'+esc(c.name)+'</b><small>'+esc(algText(c.tokens))+'</small></span></label>').join('')+'</div></div></details>').join('');
  app.innerHTML=
    '<div class="practice-heading"><div><div class="kicker">CFOP TRAINING · STAGE 03</div><h1 class="page-title">OLL Practice</h1><p class="sub">Solve the displayed cube by turning its faces. The trainer checks the actual cube state, not the move sequence you enter.</p></div><a class="btn sm" href="#/learn?stage=oll">Go to OLL Learn</a></div>'+
    '<div class="practice-stage-nav" aria-label="CFOP practice stages">'+
      '<button type="button" data-pstage="cross"><b>01</b><span>Cross<small>White cross</small></span></button>'+
      '<button type="button" data-pstage="f2l"><b>02</b><span>F2L<small>58 cases</small></span></button>'+
      '<button type="button" data-pstage="oll" class="on" aria-current="page"><b>03</b><span>OLL<small>57 cases</small></span></button>'+
      '<button type="button" data-pstage="pll"><b>04</b><span>PLL<small>21 cases</small></span></button>'+
      '<button type="button" data-pstage="cfop"><b>05</b><span>CFOP<small>Full cube solve</small></span></button></div>'+
    '<section class="practice-config panel"><div class="practice-section-heading"><div><div class="kicker">ORIENTATION OF THE LAST LAYER</div><h2>Choose your OLL case pool</h2><p class="muted small">Start with 2-Look OLL, then move on to the full 57-case set. Each case opens the same interactive cube trainer used by F2L.</p></div><span class="practice-total">57 verified</span></div>'+
    '<div class="practice-modes" id="ollPracticeModes">'+modeOptions.map(([k,t,d])=>'<button type="button" class="practice-mode '+(pf.ollType===k?'on':'')+'" data-oll-mode="'+k+'" aria-pressed="'+(pf.ollType===k)+'"><b>'+t+'</b><small>'+d+'</small></button>').join('')+'</div>'+
    '<div class="practice-filters" id="ollGroupFilter" style="display:'+(pf.ollType==='group'?'grid':'none')+'"><label class="practice-control"><b>OLL shape group</b><select id="ollGroupSelect"><option value="edges"'+(pf.ollGroup==='edges'?' selected':'')+'>Edge orientation (3 cases)</option>'+groups.map(g=>'<option value="'+g.id+'"'+(pf.ollGroup===g.id?' selected':'')+'>'+g.label+' ('+g.items.length+')</option>').join('')+'</select></label></div>'+
    '<div class="practice-custom" id="ollCustom" style="display:'+(pf.ollType==='selected'?'block':'none')+'"><div class="practice-custom-head"><div><b>Custom OLL case list</b><small>Select any combination of first-look edge cases and full OLL patterns.</small></div><div class="row"><button class="btn sm" id="ollSelectAll" type="button">Select all</button><button class="btn sm" id="ollClear" type="button">Clear</button></div></div><div class="practice-folders">'+edgeFolder+folders+'</div></div>'+
    '<div class="practice-summary"><div><b id="ollPoolCount">'+ollPracticePool().length+' cases available</b><small id="ollPoolDescription"></small></div><button class="btn primary" id="startOLL" type="button">Start interactive OLL practice</button></div></section>'+
    '<div class="practice-shortcuts"><a class="practice-shortcut" href="#/learn?stage=oll"><b>Learn OLL</b><small>Study the 2-Look path, case patterns and algorithms before practice.</small></a><a class="practice-shortcut" href="#/library"><b>Algorithm Library</b><small>Browse the OLL cases and Focus Cube previews.</small></a></div>';
  const ollPracticePreview=OLL_DATA.allVerified()[0];
  if(ollPracticePreview)mountPageCubePreview(app,{stage:'oll',context:'practice',anchor:'.practice-stage-nav',caseData:ollPracticePreview,state:ollPracticePreview.start,moves:ollPracticePreview.moves,badge:'OLL · '+String(ollPracticePreview.number).padStart(2,'0'),eyebrow:'PRACTICE PREVIEW',title:'See what an OLL challenge looks like',description:'The yellow stickers are not yet facing up. Inspect the pattern, then play the example before choosing your practice pool.',note:'A verified OLL sample · any equivalent valid solution is accepted.'});
  $$('[data-pstage="cross"]').forEach(b=>b.onclick=()=>go('/practice?stage=cross'));
  $$('[data-pstage="f2l"]').forEach(b=>b.onclick=()=>go('/practice?stage=f2l'));
  $$('[data-pstage="pll"]').forEach(b=>b.onclick=()=>go('/practice?stage=pll'));
   $$('[data-pstage="cfop"]').forEach(b=>b.onclick=()=>go('/practice?stage=cfop'));
  $$('[data-oll-mode]').forEach(b=>b.onclick=()=>{
    pf.ollType=b.dataset.ollMode;
    $$('[data-oll-mode]').forEach(x=>{const on=x===b;x.classList.toggle('on',on);x.setAttribute('aria-pressed',String(on));});
    $('#ollGroupFilter').style.display=pf.ollType==='group'?'grid':'none';
    $('#ollCustom').style.display=pf.ollType==='selected'?'block':'none';
    updateOLLCount();
  });
  $('#ollGroupSelect').onchange=e=>{pf.ollGroup=e.target.value;updateOLLCount();};
  $$('[data-oll-select]').forEach(box=>box.onchange=()=>{if(box.checked)pf.ollSelected.add(box.dataset.ollSelect);else pf.ollSelected.delete(box.dataset.ollSelect);updateOLLCount();});
  $$('[data-oll-select-group]').forEach(btn=>btn.onclick=()=>{
    const group=groups.find(g=>g.id===btn.dataset.ollSelectGroup);
    const groupCases=btn.dataset.ollSelectGroup==='edges'?edges:(group?group.items:[]);
    groupCases.forEach(c=>pf.ollSelected.add(c.id));
    $$('[data-oll-select]').forEach(box=>{if(groupCases.some(c=>c.id===box.dataset.ollSelect))box.checked=true;});
    updateOLLCount();
  });
  $('#ollSelectAll').onclick=()=>{edges.concat(cases).forEach(c=>pf.ollSelected.add(c.id));$$('[data-oll-select]').forEach(box=>box.checked=true);updateOLLCount();};
  $('#ollClear').onclick=()=>{pf.ollSelected.clear();$$('[data-oll-select]').forEach(box=>box.checked=false);updateOLLCount();};
  function updateOLLCount(){
    const pool=ollPracticePool();$('#ollPoolCount').textContent=pool.length+' cases available';
    $('#ollPoolDescription').textContent=pf.ollType==='two-look'?'3 edge-orientation cases and 7 corner-orientation cases.':pf.ollType==='all'?'All 57 full OLL cases.':pf.ollType==='group'?'Cases in the '+(pf.ollGroup==='edges'?'edge orientation':(groups.find(g=>g.id===pf.ollGroup)?.label||'selected'))+' group.':'Your custom OLL case selection.';
    $('#startOLL').disabled=!pool.length;
    $('#startOLL').textContent='Start interactive OLL practice';
  }
  $('#startOLL').onclick=()=>startOLLPractice();
  updateOLLCount();
}
function pllPracticePool() {
  if(pf.pllType==='two-look')return PLL_DATA.twoLookCases();
  if(pf.pllType==='all')return PLL_DATA.cases.slice();
  if(pf.pllType==='group')return PLL_DATA.groups().find(g=>g.id===pf.pllGroup)?.items||[];
  return PLL_DATA.cases.filter(c=>pf.pllSelected.has(c.id));
}
function startPLLPractice(excludeId) {
  let pool=pllPracticePool();
  if(!pool.length)return toast('Choose at least one PLL case to practise.');
  if(pool.length>1&&excludeId)pool=pool.filter(c=>c.id!==excludeId);
  const c=pool[rand(pool.length)];pf.lastPLL=c.id;
  const params=new URLSearchParams({case:c.id,set:pf.pllType});
  if(pf.pllType==='group')params.set('group',pf.pllGroup);
  if(pf.pllType==='selected')params.set('selected',[...pf.pllSelected].join(','));
  go('/practice/pll?'+params.toString());
}
function runPLLPractice(q) {
  const set=q.get('set');
  if(set&&['two-look','all','group','selected'].includes(set))pf.pllType=set;
  const group=q.get('group');
  if(group&&PLL_DATA.groups().some(g=>g.id===group))pf.pllGroup=group;
  if(pf.pllType==='selected'&&q.has('selected'))pf.pllSelected=new Set(q.get('selected').split(',').filter(id=>PLL_DATA.byId(id)?.verified));
  const c=PLL_DATA.byId(q.get('case'));
  if(!c||!c.verified)return go('/practice?stage=pll');
  PLL_DATA.markSeen(c.id);
  const trainerCase={...c,stage:'pll',slot:null,side:'right',difficulty:'Intermediate',level:5,tag:'pll',core:false,
    alg:c.moves.slice(),algs:[{name:'Reference',moves:c.moves.slice(),ref:true}]};
  app.innerHTML='<a class="back" href="#/practice?stage=pll&set='+encodeURIComponent(pf.pllType)+'">‹ PLL Practice</a><div id="tr"></div>';
  mountTrainer($('#tr'),{c:trainerCase,tab:'practice',mode:'practice',stage:'pll',
    reason:'Keep the yellow top and solved first two layers. Permute the last-layer corners and edges until the entire cube is solved; a final U adjustment is accepted.',
    onNext:()=>startPLLPractice(c.id)});
}
function pPLLPractice(q) {
  const requested=q&&q.get('set');
  if(requested&&['two-look','all','group','selected'].includes(requested))pf.pllType=requested;
  const requestedGroup=q&&q.get('group');
  if(requestedGroup&&PLL_DATA.groups().some(g=>g.id===requestedGroup))pf.pllGroup=requestedGroup;
  if(pf.pllType==='selected'&&q&&q.has('selected'))pf.pllSelected=new Set(q.get('selected').split(',').filter(id=>PLL_DATA.byId(id)?.verified));
  const groups=PLL_DATA.groups(),cases=PLL_DATA.cases;
  if(!['two-look','all','group','selected'].includes(pf.pllType))pf.pllType='two-look';
  const twoLook=PLL_DATA.twoLookCases();
  const options=[
    ['two-look','2-Look PLL','6 cases · corners first, then edges'],
    ['all','Full PLL','All 21 verified algorithms'],
    ['group','By permutation group','Focus on edges, corners, or swaps'],
    ['selected','Custom selection','Choose any combination of the 21 cases']
  ];
  const folders=groups.map(g=>'<details class="practice-folder" data-pll-folder="'+g.id+'"><summary><span class="practice-folder-key">'+g.label.slice(0,1)+'</span><span class="practice-folder-title"><b>'+g.label+'</b><small>'+g.items.length+' cases</small></span><span class="practice-folder-arrow">+</span></summary><div class="practice-folder-content"><div class="practice-folder-actions"><button class="btn sm" type="button" data-pll-select-group="'+g.id+'">Select all in group</button></div><div class="practice-case-list">'+g.items.map(c=>'<label class="practice-case-option"><input type="checkbox" data-pll-select="'+c.id+'"'+(pf.pllSelected.has(c.id)?' checked':'')+'><span><b>'+esc(c.name)+'</b><small>'+esc(algText(c.tokens))+' · '+c.moveCount+' moves</small></span></label>').join('')+'</div></div></details>').join('');
  app.innerHTML=
    '<div class="practice-heading"><div><div class="kicker">CFOP TRAINING · STAGE 04</div><h1 class="page-title">PLL Practice</h1><p class="sub">Solve the displayed cube by turning its faces. The trainer checks the complete cube state and accepts a final U adjustment.</p></div><a class="btn sm" href="#/learn?stage=pll">Go to PLL Learn</a></div>'+
    '<div class="practice-stage-nav" aria-label="CFOP practice stages">'+
      '<button type="button" data-pstage="cross"><b>01</b><span>Cross<small>White cross</small></span></button>'+
      '<button type="button" data-pstage="f2l"><b>02</b><span>F2L<small>58 cases</small></span></button>'+
      '<button type="button" data-pstage="oll"><b>03</b><span>OLL<small>57 cases</small></span></button>'+
      '<button type="button" data-pstage="pll" class="on" aria-current="page"><b>04</b><span>PLL<small>21 cases</small></span></button>'+
      '<button type="button" data-pstage="cfop"><b>05</b><span>CFOP<small>Full cube solve</small></span></button></div>'+
    '<section class="practice-config panel"><div class="practice-section-heading"><div><div class="kicker">PERMUTATION OF THE LAST LAYER</div><h2>Choose your PLL case pool</h2><p class="muted small">Start with T/Y and Ua/Ub/H/Z, then expand to all 21 cases. Every case opens the same interactive trainer used by F2L and OLL.</p></div><span class="practice-total">21 verified</span></div>'+
    '<div class="practice-modes" id="pllPracticeModes">'+options.map(([k,t,d])=>'<button type="button" class="practice-mode '+(pf.pllType===k?'on':'')+'" data-pll-mode="'+k+'" aria-pressed="'+(pf.pllType===k)+'"><b>'+t+'</b><small>'+d+'</small></button>').join('')+'</div>'+
    '<div class="practice-filters" id="pllGroupFilter" style="display:'+(pf.pllType==='group'?'grid':'none')+'"><label class="practice-control"><b>Permutation group</b><select id="pllGroupSelect">'+groups.map(g=>'<option value="'+g.id+'"'+(pf.pllGroup===g.id?' selected':'')+'>'+g.label+' ('+g.items.length+')</option>').join('')+'</select></label></div>'+
    '<div class="practice-custom" id="pllCustom" style="display:'+(pf.pllType==='selected'?'block':'none')+'"><div class="practice-custom-head"><div><b>Custom PLL case list</b><small>Select any combination from the five permutation folders.</small></div><div class="row"><button class="btn sm" id="pllSelectAll" type="button">Select all</button><button class="btn sm" id="pllClear" type="button">Clear</button></div></div><div class="practice-folders">'+folders+'</div></div>'+
    '<div class="practice-summary"><div><b id="pllPoolCount">'+pllPracticePool().length+' cases available</b><small id="pllPoolDescription"></small></div><button class="btn primary" id="startPLL" type="button">Start interactive PLL practice</button></div></section>'+
    '<div class="practice-shortcuts"><a class="practice-shortcut" href="#/learn?stage=pll"><b>Learn PLL</b><small>Study corner and edge permutation, then explore all 21 cases.</small></a><a class="practice-shortcut" href="#/library"><b>Algorithm Library</b><small>Browse PLL side patterns and Focus Cube previews.</small></a></div>';
  const pllPracticePreview=PLL_DATA.allVerified()[0];
  if(pllPracticePreview)mountPageCubePreview(app,{stage:'pll',context:'practice',anchor:'.practice-stage-nav',caseData:pllPracticePreview,state:pllPracticePreview.start,moves:pllPracticePreview.moves,badge:'PLL · '+pllPracticePreview.shortName,eyebrow:'PRACTICE PREVIEW',title:'Inspect a last-layer permutation',description:'The top face is oriented; the side colours still need to move into place. Play a verified example, then choose the cases you want to practise.',note:'A verified PLL sample · final U alignment is accepted.'});
  $$('[data-pstage="cross"]').forEach(b=>b.onclick=()=>go('/practice?stage=cross'));
  $$('[data-pstage="f2l"]').forEach(b=>b.onclick=()=>go('/practice?stage=f2l'));
  $$('[data-pstage="oll"]').forEach(b=>b.onclick=()=>go('/practice?stage=oll'));
   $$('[data-pstage="cfop"]').forEach(b=>b.onclick=()=>go('/practice?stage=cfop'));
  $$('[data-pll-mode]').forEach(b=>b.onclick=()=>{
    pf.pllType=b.dataset.pllMode;
    $$('[data-pll-mode]').forEach(x=>{const on=x===b;x.classList.toggle('on',on);x.setAttribute('aria-pressed',String(on));});
    $('#pllGroupFilter').style.display=pf.pllType==='group'?'grid':'none';
    $('#pllCustom').style.display=pf.pllType==='selected'?'block':'none';
    updatePLLCount();
  });
  $('#pllGroupSelect').onchange=e=>{pf.pllGroup=e.target.value;updatePLLCount();};
  $$('[data-pll-select]').forEach(box=>box.onchange=()=>{if(box.checked)pf.pllSelected.add(box.dataset.pllSelect);else pf.pllSelected.delete(box.dataset.pllSelect);updatePLLCount();});
  $$('[data-pll-select-group]').forEach(button=>button.onclick=()=>{
    const g=groups.find(x=>x.id===button.dataset.pllSelectGroup);
    if(g)g.items.forEach(c=>pf.pllSelected.add(c.id));
    $$('[data-pll-select]').forEach(box=>{if(g&&g.items.some(c=>c.id===box.dataset.pllSelect))box.checked=true;});
    updatePLLCount();
  });
  $('#pllSelectAll').onclick=()=>{cases.forEach(c=>pf.pllSelected.add(c.id));$$('[data-pll-select]').forEach(box=>box.checked=true);updatePLLCount();};
  $('#pllClear').onclick=()=>{pf.pllSelected.clear();$$('[data-pll-select]').forEach(box=>box.checked=false);updatePLLCount();};
  function updatePLLCount(){
    const pool=pllPracticePool();$('#pllPoolCount').textContent=pool.length+' cases available';
    $('#pllPoolDescription').textContent=pf.pllType==='two-look'?'T and Y for corners, followed by Ua, Ub, H and Z for edges.':pf.pllType==='all'?'All 21 verified PLL cases.':pf.pllType==='group'?'Cases in the '+(groups.find(g=>g.id===pf.pllGroup)?.label||'selected')+' group.':'Your custom PLL case selection.';
    $('#startPLL').disabled=!pool.length;
    $('#startPLL').textContent='Start interactive PLL practice';
  }
  $('#startPLL').onclick=()=>startPLLPractice();
  updatePLLCount();
}
function pCrossPractice() {
  const stats=CROSS_TRAINER.summary();
  app.innerHTML=
    '<div class="practice-heading"><div><div class="kicker">CFOP TRAINING · STAGE 01</div><h1 class="page-title">Cross Practice</h1><p class="sub">Build the white cross on the bottom. Solve all four white edges and match the side stickers to their centres. No fixed algorithm is expected.</p></div><a class="btn sm" href="#/learn?stage=cross">Learn Cross</a></div>'+
    '<div class="practice-stage-nav" aria-label="CFOP practice stages">'+
      '<button type="button" data-pstage="cross" class="on" aria-current="page"><b>01</b><span>Cross<small>White cross</small></span></button>'+
      '<button type="button" data-pstage="f2l"><b>02</b><span>F2L<small>58 cases</small></span></button>'+
      '<button type="button" data-pstage="oll"><b>03</b><span>OLL<small>57 cases</small></span></button>'+
      '<button type="button" data-pstage="pll"><b>04</b><span>PLL<small>21 cases</small></span></button>'+
      '<button type="button" data-pstage="cfop"><b>05</b><span>CFOP<small>Full cube solve</small></span></button></div>'+
    '<section class="practice-config panel cross-config">'+
      '<div class="practice-section-heading"><div><div class="kicker">STATE-BASED PRACTICE</div><h2>Choose a Cross challenge</h2><p class="muted small">Each challenge begins with a fresh scramble. The trainer checks the real cube state, so any correct solution works.</p></div><span class="practice-total">4-edge goal</span></div>'+
      '<div class="cross-stats"><div><b>'+stats.successes+'/'+stats.attempts+'</b><small>successful solves</small></div><div><b>'+pct(stats.accuracy)+'</b><small>solve rate</small></div><div><b>'+fmt(stats.bestTime)+'</b><small>best time</small></div><div><b>'+(stats.averageMoves?stats.averageMoves.toFixed(1):'—')+'</b><small>average moves</small></div></div>'+
      '<div class="cross-practice-explainer"><b>What counts as solved?</b><p class="muted small">All four white edge pieces must occupy the correct bottom slots, with white facing down and the other sticker aligned to the matching side centre. The corners and remaining layers may stay scrambled.</p></div>'+
      '<div class="practice-summary"><div><b>Ready for a new scramble?</b><small>20 random face turns · no prescribed solution</small></div><button class="btn primary" id="startCross" type="button">Start Cross challenge</button></div>'+
    '</section>'+
    '<div class="practice-shortcuts"><a class="practice-shortcut" href="#/learn?stage=cross"><b>Review Cross lessons</b><small>Learn how to identify, position and insert each white edge.</small></a><a class="practice-shortcut" href="#/practice?stage=f2l"><b>Continue to F2L</b><small>Keep the solved Cross on the bottom while building pairs.</small></a></div>';
  const crossPreviewCase={stage:'cross',name:'Solved white cross'};
  mountPageCubePreview(app,{stage:'cross',context:'practice',anchor:'.practice-stage-nav',caseData:crossPreviewCase,state:E.solved(),moves:[],face:'D',badge:'CROSS · 4 EDGES',eyebrow:'PRACTICE PREVIEW',title:'Inspect the white-cross target',description:'White must face down, and each other sticker must match its side centre. Rotate the cube to inspect the target before starting a scramble.',note:'No fixed Cross algorithm · the state validator accepts any correct solution.'});
  $$('[data-pstage]').forEach(b=>b.onclick=()=>go('/practice?stage='+b.dataset.pstage));
  $('#startCross').onclick=startCrossChallenge;
}
function startCrossChallenge() {
  const challenge=CROSS_TRAINER.makeChallenge(20);
  go('/practice/cross?sc='+encodeURIComponent(challenge.scramble.join(' ')));
}
function runCrossPractice(q) {
  let scramble=null;
  try { if(q&&q.get('sc'))scramble=E.parse(q.get('sc')); }
  catch(e) { return go('/practice?stage=cross'); }
  if(!scramble||scramble.length<12||scramble.some(m=>!('UDRLFB'.includes(m[0]))||m.length>2)) {
    scramble=CROSS_TRAINER.makeChallenge(20).scramble;
  }
  const start=E.applySeq(E.solved(),scramble);
  const edgeIds=new Set(E.CROSS.flatMap(pos=>E.cubieSlots(pos)));
  const targets=['DF','DB','DR','DL'];
  const targetNames=['White + Blue','White + Green','White + Red','White + Orange'];
  app.classList.add('fs');
  document.body.classList.add('fsp');
  app.innerHTML=
    '<div id="fsTop" class="cross-fs-top"></div>'+
    '<div class="trainer cross-fs-trainer">'+
      '<div class="cubepanel"><div class="cwrap"><div id="cubeHost"></div>'+
        '<div class="lg"><span><i class="b"></i>WHITE CROSS EDGES</span><span><i class="c"></i>OTHER PIECES</span></div>'+
      '</div></div>'+
      '<div id="fsTools"></div><div id="fsOv"></div><div id="fsMenu" hidden></div>'+
      '<section id="crossFsDock" class="cross-fs-dock"></section>'+
      '<section id="crossFsResult" class="cross-fs-result" hidden></section>'+
    '</div>';
  const view=mountCube($('#cubeHost'),{stage:'cross',slot:null,side:'right'},start,{mode:'full'});
  view.setDecor({mode:'full',cornerIds:new Set(),edgeIds,slotSlots:new Set(),slot:false,labels:false});
  view.setYaw(-38,62);
  view.turnOn=true;view.locked=true;view.frontMode=false;view.refFace='D';
  let history=[start.slice()],redoStack=[],moves=0,hinted=false,completed=false,ended=false,busy=false,dead=false;
  let startedAt=Date.now(),frontOn=false,refFace='D',menuOpen=false,timer=null;
  const timeText=ms=>{const t=Math.max(0,ms),m=Math.floor(t/60000),s=Math.floor(t%60000/1000),d=Math.floor(t%1000/100);return String(m).padStart(2,'0')+':'+String(s).padStart(2,'0')+'.'+d;};
  const elapsed=()=>Date.now()-startedAt;
  const svg=path=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+path+'</svg>';
  const icons={
    undo:'<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
    redo:'<path d="m15 14 5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>',
    reset:'<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/>',
    hint:'<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z"/>',
    lock:'<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    front:'<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M9 16V8h6M9 12h4"/>',
    more:'<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>'
  };
  const button=(id,path,label,on=false,disabled=false)=>'<button class="tb '+(on?'on':'')+'" id="'+id+'" aria-label="'+label+'" title="'+label+'" aria-pressed="'+!!on+'" '+(disabled?'disabled':'')+'>'+svg(path)+'<span>'+label+'</span></button>';
  function renderTop() {
    const result=CROSS_TRAINER.inspect(view.state);
    $('#fsTop').innerHTML=
      '<div class="cross-fs-head">'+
        '<button class="fsback" id="crossFsBack" aria-label="Back to Cross practice">‹</button>'+
        '<div class="cross-fs-title"><b>CROSS CHALLENGE</b><small>Build the white cross · match all four side colours</small></div>'+
        '<div class="cross-fs-metrics"><div><b id="crossFsSolved">'+result.solved+'/4</b><small>EDGES</small></div><div><b id="crossFsMoves">'+moves+'</b><small>MOVES</small></div><div><b id="crossFsTime">'+timeText(elapsed())+'</b><small>TIME</small></div></div>'+
      '</div>';
    $('#crossFsBack').onclick=()=>go('/practice?stage=cross');
  }
  function renderTools() {
    const done=completed||ended;
    $('#fsTools').innerHTML=
      button('tUndo',icons.undo,'Undo',false,history.length<2||done)+
      button('tRedo',icons.redo,'Redo',false,!redoStack.length||done)+
      button('tRevert',icons.reset,'Reset',false,done)+
      button('tHint',icons.hint,'Hint',false,done)+
      button('tLock',icons.lock,view.locked?'Locked':'Unlocked',view.locked,done)+
      button('tFront',icons.front,frontOn?'F Lock On':'F Lock',frontOn,done)+
      button('tMore',icons.more,'More',menuOpen,false);
    $('#tUndo').onclick=undo;
    $('#tRedo').onclick=redo;
    $('#tRevert').onclick=reset;
    $('#tHint').onclick=showHint;
    $('#tLock').onclick=()=>{if(done)return;view.locked=!view.locked;syncView();};
    $('#tFront').onclick=()=>{if(done)return;frontOn=!frontOn;syncView();};
    $('#tMore').onclick=()=>{menuOpen=!menuOpen;renderMenu();renderTools();};
  }
  function syncView() {
    view.turnOn=!completed&&!ended;
    view.frontMode=frontOn&&!completed&&!ended;
    view.refFace=refFace;
    view.halfNext=false;
    const scene=$('.scene',app);
    if(scene){scene.classList.toggle('fl',view.frontMode);scene.dataset.ref='F LOCK · '+refFace;}
    renderTools();
  }
  function renderDock() {
    const result=CROSS_TRAINER.inspect(view.state);
    $('#crossFsDock').innerHTML=
      '<div class="cross-fs-dock-head"><b>WHITE CROSS</b><span>'+result.solved+'/4 solved</span></div>'+
      result.edges.map((edge,i)=>
        '<div class="cross-fs-edge '+(edge.solved?'done':'')+'"><span>'+(edge.solved?'✓':'·')+'</span><b>'+targets[i]+'</b><small>'+targetNames[i]+'</small><em>'+(edge.solved?'Solved':edge.current===targets[i]?'Placed · flip':'At '+edge.current)+'</em></div>'
      ).join('')+
      (hinted?'<div class="cross-fs-hint"><b>Hint</b><span>'+esc(CROSS_TRAINER.hint(view.state))+'</span></div>':'');
    $('#crossFsSolved').textContent=result.solved+'/4';
    $('#crossFsMoves').textContent=String(moves);
    if(result.complete)finish(true);
  }
  function renderMenu() {
    const menu=$('#fsMenu');
    if(!menuOpen){menu.hidden=true;menu.innerHTML='';return;}
    menu.hidden=false;
    menu.innerHTML=
      '<div class="mh"><b>Practice controls</b><button class="x" id="crossMenuClose" aria-label="Close">×</button></div>'+
      '<div class="mrow"><span class="ml">Face turns</span></div>'+
      '<div class="cross-fs-pad">'+['U','D','R','L','F','B'].map(face=>
        '<div class="cross-fs-pad-group"><b>'+face+'</b>'+[face,face+"'",face+'2'].map(move=>
          '<button class="btn sm" type="button" data-cross-move="'+move+'" '+((completed||ended||busy)?'disabled':'')+'>'+esc(nice(move))+'</button>'
        ).join('')+'</div>'
      ).join('')+'</div>'+
      '<div class="mrow"><span class="ml">F Lock face</span></div>'+
      '<div class="cross-fs-face-pick">'+[...'UDFBLR'].map(face=>
        '<button class="chip6 '+(frontOn&&refFace===face?'cur':'')+'" type="button" data-cross-face="'+face+'"><b>'+face+'</b></button>'
      ).join('')+'</div>'+
      '<div class="mrow"><button class="btn sm" id="crossLookD">Show bottom face</button><button class="btn sm" id="crossLookF">Show front face</button></div>'+
      '<div class="mrow"><button class="btn sm" id="crossEnd" '+((completed||ended)?'disabled':'')+'>End attempt</button><button class="btn sm" id="crossNew">New scramble</button></div>'+
      '<p class="muted small" style="margin:8px 0 0">Drag the cube to turn a face while View Lock is on. Unlock View to rotate the camera. F Lock restricts face-drag turns to your selected face.</p>';
    $('#crossMenuClose').onclick=()=>{menuOpen=false;renderMenu();renderTools();};
    $$('[data-cross-move]',menu).forEach(b=>b.onclick=()=>doMove(b.dataset.crossMove));
    $$('[data-cross-face]',menu).forEach(b=>b.onclick=()=>selectFace(b.dataset.crossFace));
    $('#crossLookD').onclick=()=>view.setYaw(-38,62);
    $('#crossLookF').onclick=()=>view.setYaw(-38,-28);
    $('#crossEnd').onclick=()=>finish(false);
    $('#crossNew').onclick=startCrossChallenge;
  }
  function paint() {
    const result=CROSS_TRAINER.inspect(view.state);
    $('#crossFsSolved').textContent=result.solved+'/4';
    $('#crossFsMoves').textContent=String(moves);
    $('#crossFsTime').textContent=timeText(elapsed());
    renderDock();
    renderTools();
    if(menuOpen)renderMenu();
    if(result.complete)finish(true);
  }
  function finish(success) {
    if(completed||ended)return;
    completed=!!success;ended=true;
    CROSS_TRAINER.recordAttempt({success,elapsedMs:elapsed(),moves,hinted,scrambleLength:scramble.length});
    view.turnOn=false;
    clearInterval(timer);
    $('#crossFsTime').textContent=timeText(elapsed());
    $('#crossFsResult').hidden=false;
    $('#crossFsResult').innerHTML=
      '<b>'+(success?'Cross complete!':'Attempt ended')+'</b>'+
      '<p>'+(success?'All four white edges are solved and matched to their side centres.':'This attempt was not counted as a successful Cross solve.')+'</p>'+
      '<div class="cross-fs-result-stats"><span>'+moves+' moves</span><span>'+timeText(elapsed())+'</span></div>'+
      '<button class="btn primary" id="crossTryAgain">Try another scramble</button>'+
      '<a class="btn" href="#/practice?stage=f2l">Continue to F2L</a>'+
      '<button class="btn" id="crossBackPractice">Back to Cross practice</button>';
    $('#crossTryAgain').onclick=startCrossChallenge;
    $('#crossBackPractice').onclick=()=>go('/practice?stage=cross');
    menuOpen=false;renderMenu();renderTools();
  }
  function pushState() {
    history.push(view.state.slice());
    redoStack=[];
    moves=history.length-1;
  }
  function undo() {
    if(ended||busy||history.length<2)return;
    redoStack.push(history.pop());
    moves=history.length-1;
    view.setState(history[history.length-1]);
    paint();
  }
  function redo() {
    if(ended||busy||!redoStack.length)return;
    history.push(redoStack.pop());
    moves=history.length-1;
    view.setState(history[history.length-1]);
    paint();
  }
  function reset() {
    if(ended||busy)return;
    history=[start.slice()];redoStack=[];moves=0;hinted=false;startedAt=Date.now();
    view.setState(start);syncView();paint();
  }
  function showHint() {
    if(ended)return;
    hinted=true;paint();
    toast(CROSS_TRAINER.hint(view.state));
  }
  async function doMove(move) {
    if(ended||busy)return;
    busy=true;renderTools();if(menuOpen)renderMenu();
    try {
      await view.move(move,speedMs());
      if(dead)return;
      pushState();paint();
    } finally {
      busy=false;if(!dead&&!ended){renderTools();if(menuOpen)renderMenu();}
    }
  }
  function selectFace(face) {
    refFace=face;frontOn=true;syncView();menuOpen=false;renderMenu();
    if(!view.faceVisible(face))view.orientTo(face);
  }
  view.turnCb=()=>{if(dead||ended)return;pushState();paint();};
  view.tapCb=face=>{if(dead||ended)return;if(frontOn&&refFace===face)frontOn=false;else{refFace=face;frontOn=true;}syncView();};
  view.gestureCb=()=>{};
  view.msgCb=message=>toast(message);
  $('#fsMenu').hidden=true;
  renderTop();renderTools();renderMenu();paint();
  timer=setInterval(()=>{
    if(dead||ended){clearInterval(timer);return;}
    const el=$('#crossFsTime');if(el)el.textContent=timeText(elapsed());
  },100);
  const fit=()=>{
    const cubeHost=$('#cubeHost');if(!cubeHost||!view.root.isConnected)return;
    const rect=cubeHost.getBoundingClientRect();if(!rect.width||!rect.height)return;
    view.root.style.setProperty('--s',Math.max(26,Math.min(rect.width/4.9,rect.height/6.6)).toFixed(1)+'px');
  };
  const resizeObserver=new ResizeObserver(fit);resizeObserver.observe(app);window.addEventListener('resize',fit);
  onLeave(()=>{
    dead=true;clearInterval(timer);resizeObserver.disconnect();window.removeEventListener('resize',fit);
    app.classList.remove('fs');document.body.classList.remove('fsp');
  });
  requestAnimationFrame(fit);
}


const CFOP_FULL_STORAGE_KEY='cfop.full-solve.v1';
const CFOP_SCRAMBLE_LENGTH=25;
const CFOP_AXES={U:'y',D:'y',R:'x',L:'x',F:'z',B:'z'};
function readCFOPFullStore(){
  try{
    const saved=JSON.parse(localStorage.getItem(CFOP_FULL_STORAGE_KEY)||'{}');
    return saved&&typeof saved==='object'&&Array.isArray(saved.attempts)?saved:{attempts:[]};
  }catch(error){return {attempts:[]};}
}
function saveCFOPFullStore(data){
  try{localStorage.setItem(CFOP_FULL_STORAGE_KEY,JSON.stringify(data));}
  catch(error){console.warn('Unable to save full CFOP practice stats:',error);}
}
function cfopFullSummary(){
  const attempts=readCFOPFullStore().attempts;
  const solved=attempts.filter(a=>a.success&&Number.isFinite(a.timeMs)&&a.timeMs>0);
  const times=solved.map(a=>a.timeMs),moves=solved.map(a=>a.moves).filter(n=>Number.isFinite(n)&&n>0);
  return {
    attempts:attempts.length,solves:solved.length,
    best:times.length?Math.min(...times):null,
    average:times.length?times.reduce((a,b)=>a+b,0)/times.length:null,
    averageMoves:moves.length?moves.reduce((a,b)=>a+b,0)/moves.length:null,
    rate:attempts.length?solved.length/attempts.length:null
  };
}
function recordCFOPFullAttempt(result){
  const data=readCFOPFullStore();
  data.attempts.push({
    success:!!result.success,
    timeMs:result.success?Math.max(0,Number(result.timeMs)||0):null,
    moves:Math.max(0,Number(result.moves)||0),
    scrambleLength:Math.max(0,Number(result.scrambleLength)||0),
    scramble:String(result.scramble||''),
    ts:Date.now()
  });
  data.attempts=data.attempts.slice(-100);
  saveCFOPFullStore(data);
}
function isFullySolvedCube(state){
  const normalized=E.normalize(state);
  return !!normalized&&normalized.state.every((id,index)=>id===index);
}
function isQualityCFOPScramble(moves){
  const faces='UDRLFB';
  return Array.isArray(moves)&&moves.length===CFOP_SCRAMBLE_LENGTH&&
    faces.split('').every(face=>moves.some(move=>move[0]===face))&&
    moves.every((move,index)=>E.PERMS[move]&&faces.includes(move[0])&&
      (index===0||CFOP_AXES[move[0]]!==CFOP_AXES[moves[index-1][0]]));
}
function makeCFOPChallenge(){
  const faces=['U','D','R','L','F','B'];
  let firstSix=null;
  for(let attempt=0;attempt<100&&!firstSix;attempt++){
    const candidate=faces.slice();
    for(let i=candidate.length-1;i>0;i--){const j=rand(i+1);[candidate[i],candidate[j]]=[candidate[j],candidate[i]];}
    if(candidate.every((face,index)=>index===0||CFOP_AXES[face]!==CFOP_AXES[candidate[index-1]]))firstSix=candidate;
  }
  if(!firstSix)firstSix=['U','R','D','F','L','B'];
  const suffixes=['',"'",'2'];
  const scramble=firstSix.map(face=>face+suffixes[rand(suffixes.length)]);
  while(scramble.length<CFOP_SCRAMBLE_LENGTH){
    const lastAxis=CFOP_AXES[scramble[scramble.length-1][0]];
    const choices=faces.filter(face=>CFOP_AXES[face]!==lastAxis);
    const face=choices[rand(choices.length)];
    scramble.push(face+suffixes[rand(suffixes.length)]);
  }
  return {scramble,state:E.applySeq(E.solved(),scramble)};
}
function startCFOPChallenge(scramble){
  const moves=scramble&&isQualityCFOPScramble(scramble)?scramble:makeCFOPChallenge().scramble;
  go('/practice/cfop?sc='+encodeURIComponent(moves.join(' ')));
}
function pCFOPPractice(){
  let challenge=makeCFOPChallenge();
  const stats=cfopFullSummary();
  app.innerHTML=
    '<div class="practice-heading"><div><div class="kicker">CFOP TRAINING · FULL SOLVE</div><h1 class="page-title">Full CFOP Practice</h1><p class="sub">Start from a fully scrambled cube and solve the entire puzzle: Cross, F2L, OLL, then PLL. Any valid solution is accepted.</p></div><a class="btn sm" href="#/learn">Go to Learn</a></div>'+
    '<div class="practice-stage-nav" aria-label="CFOP practice categories">'+
      '<button type="button" data-pstage="cross"><b>01</b><span>Cross<small>White cross</small></span></button>'+
      '<button type="button" data-pstage="f2l"><b>02</b><span>F2L<small>58 cases</small></span></button>'+
      '<button type="button" data-pstage="oll"><b>03</b><span>OLL<small>57 cases</small></span></button>'+
      '<button type="button" data-pstage="pll"><b>04</b><span>PLL<small>21 cases</small></span></button>'+
      '<button type="button" data-pstage="cfop" class="on" aria-current="page"><b>05</b><span>CFOP<small>Full cube solve</small></span></button>'+
    '</div>'+
    '<section class="practice-config panel cfop-full-config">'+
      '<div class="practice-section-heading"><div><div class="kicker">COMPLETE CUBE CHALLENGE</div><h2>One scramble · four stages · one solve</h2><p class="muted small">Use your normal CFOP method, but solve every piece. The timer starts on your first face turn and stops only when all 54 stickers are solved.</p></div><span class="practice-total">25-move scramble</span></div>'+
      '<div class="cfop-full-stats">'+
        '<div><b>'+stats.solves+'</b><small>solves</small></div>'+
        '<div><b>'+fmt(stats.best)+'</b><small>personal best</small></div>'+
        '<div><b>'+fmt(stats.average)+'</b><small>average time</small></div>'+
        '<div><b>'+pct(stats.rate)+'</b><small>solve rate</small></div>'+
      '</div>'+
      '<div class="cfop-setup-layout">'+
        '<div class="cfop-preview-panel"><div class="cfop-panel-kicker">FULL SCRAMBLED CUBE</div><div id="cfopPreviewCube" class="cfop-preview-cube"></div><small class="muted">Drag to inspect the whole scramble. This preview does not change the challenge.</small></div>'+
        '<div class="cfop-scramble-panel"><div class="cfop-panel-kicker">SCRAMBLE · 25 TURNS</div><p id="cfopSetupScramble" class="cfop-scramble-text"></p>'+
          '<p class="muted small">Generated with random face turns and no consecutive turns on the same axis, reducing easy adjacent cancellations.</p>'+
          '<div class="cfop-setup-actions"><button class="btn" id="cfopNewScramble" type="button">New scramble</button><button class="btn sm" id="cfopCopyScramble" type="button">Copy scramble</button><button class="btn primary" id="cfopStartSolve" type="button">Start full CFOP solve</button></div>'+
        '</div>'+
      '</div>'+
    '</section>'+
    '<div class="practice-shortcuts"><a class="practice-shortcut" href="#/learn"><b>Review CFOP learning</b><small>Refresh the Cross, F2L, OLL and PLL stages before attempting a full solve.</small></a><a class="practice-shortcut" href="#/progress"><b>View your progress</b><small>Track your case mastery separately from full-cube solve times.</small></a></div>'+
    '<p class="muted small practice-note">Scrambles are 25-turn training scrambles generated locally. They are not represented as official competition random-state scrambles.</p>';
  $$('[data-pstage]').forEach(button=>button.onclick=()=>go('/practice?stage='+button.dataset.pstage));
  const preview=mountCube($('#cfopPreviewCube'),{stage:'cfop',slot:null,side:'right'},challenge.state,{mode:'full'});
  preview.setYaw(-38,-28);
  const showScramble=()=>{
    $('#cfopSetupScramble').textContent=algText(challenge.scramble);
    preview.setState(challenge.state);
  };
  $('#cfopNewScramble').onclick=()=>{challenge=makeCFOPChallenge();showScramble();};
  $('#cfopStartSolve').onclick=()=>startCFOPChallenge(challenge.scramble);
  $('#cfopCopyScramble').onclick=()=>{
    const text=challenge.scramble.join(' ');
    if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(text).then(()=>toast('Scramble copied.')).catch(()=>toast('Copy is unavailable in this browser.'));
    else toast('Copy is unavailable in this browser.');
  };
  showScramble();
}
function runCFOPPractice(q){
  let scramble=null;
  try{if(q&&q.get('sc'))scramble=E.parse(q.get('sc'));}
  catch(error){return go('/practice?stage=cfop');}
  if(!isQualityCFOPScramble(scramble))scramble=makeCFOPChallenge().scramble;
  const start=E.applySeq(E.solved(),scramble);
  app.classList.add('fs');document.body.classList.add('fsp');
  app.innerHTML=
    '<div id="fsTop" class="cross-fs-top"></div>'+
    '<div class="trainer cross-fs-trainer cfop-fs-trainer">'+
      '<div class="cubepanel"><div class="cwrap"><div id="cubeHost"></div></div></div>'+
      '<div id="fsTools"></div><div id="fsOv"></div><div id="fsMenu" hidden></div>'+
      '<section id="cfopFsResult" class="cross-fs-result" hidden></section>'+
    '</div>';
  const view=mountCube($('#cubeHost'),{stage:'cfop',slot:null,side:'right'},start,{mode:'full'});
  view.setDecor({mode:'full',cornerIds:new Set(),edgeIds:new Set(),slotSlots:new Set(),slot:false,labels:false});
  view.setYaw(-38,62);view.turnOn=true;view.locked=true;view.frontMode=false;view.refFace='F';
  let historyStack=[start.slice()],redoStack=[],moves=0,startedAt=null,ended=false,completed=false,busy=false,dead=false,menuOpen=false,frontOn=false,refFace='F',timer=null;
  const timeText=ms=>{
    const t=Math.max(0,ms),m=Math.floor(t/60000),s=Math.floor(t%60000/1000),d=Math.floor(t%1000/100);
    return String(m).padStart(2,'0')+':'+String(s).padStart(2,'0')+'.'+d;
  };
  const elapsed=()=>startedAt===null?0:performance.now()-startedAt;
  const svg=path=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+path+'</svg>';
  const icons={
    undo:'<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
    redo:'<path d="m15 14 5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>',
    reset:'<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/>',
    lock:'<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    front:'<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M9 16V8h6M9 12h4"/>',
    more:'<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>'
  };
  const button=(id,path,label,on=false,disabled=false)=>'<button class="tb '+(on?'on':'')+'" id="'+id+'" aria-label="'+label+'" title="'+label+'" aria-pressed="'+!!on+'" '+(disabled?'disabled':'')+'>'+svg(path)+'<span>'+label+'</span></button>';
  function renderTop(){
    $('#fsTop').innerHTML=
      '<div class="cross-fs-head">'+
        '<button class="fsback" id="cfopFsBack" aria-label="Back to CFOP practice">‹</button>'+
        '<div class="cross-fs-title"><b>FULL CFOP SOLVE</b><small>Cross · F2L · OLL · PLL · solve the entire cube</small></div>'+
        '<div class="cross-fs-metrics"><div><b id="cfopFsMoves">'+moves+'</b><small>MOVES</small></div><div><b id="cfopFsTime">'+timeText(elapsed())+'</b><small>TIME</small></div></div>'+
      '</div>'+
      '<div class="cfop-fs-scramble"><b>SCRAMBLE · 25</b><span>'+esc(algText(scramble))+'</span></div>';
    $('#cfopFsBack').onclick=()=>go('/practice?stage=cfop');
  }
  function renderTools(){
    const done=ended;
    $('#fsTools').innerHTML=
      button('tUndo',icons.undo,'Undo',false,historyStack.length<2||done||busy)+
      button('tRedo',icons.redo,'Redo',false,!redoStack.length||done||busy)+
      button('tRevert',icons.reset,'Reset',false,done||busy)+
      button('tLock',icons.lock,view.locked?'Locked':'Unlocked',view.locked,done)+
      button('tFront',icons.front,frontOn?'F Lock On':'F Lock',frontOn,done)+
      button('tMore',icons.more,'More',menuOpen,false);
    $('#tUndo').onclick=undo;$('#tRedo').onclick=redo;$('#tRevert').onclick=reset;
    $('#tLock').onclick=()=>{if(done)return;view.locked=!view.locked;syncView();};
    $('#tFront').onclick=()=>{if(done)return;frontOn=!frontOn;syncView();};
    $('#tMore').onclick=()=>{menuOpen=!menuOpen;renderMenu();renderTools();};
  }
  function syncView(){
    view.turnOn=!ended;view.frontMode=frontOn&&!ended;view.refFace=refFace;view.halfNext=false;
    const scene=$('.scene',app);
    if(scene){scene.classList.toggle('fl',view.frontMode);scene.dataset.ref='F LOCK · '+refFace;}
    renderTools();
  }
  function renderMenu(){
    const menu=$('#fsMenu');
    if(!menuOpen){menu.hidden=true;menu.innerHTML='';return;}
    menu.hidden=false;
    menu.innerHTML=
      '<div class="mh"><b>Full CFOP controls</b><button class="x" id="cfopMenuClose" aria-label="Close">×</button></div>'+
      '<div class="mrow"><span class="ml">Face turns</span></div>'+
      '<div class="cross-fs-pad">'+['U','D','R','L','F','B'].map(face=>
        '<div class="cross-fs-pad-group"><b>'+face+'</b>'+[face,face+"'",face+'2'].map(move=>
          '<button class="btn sm" type="button" data-cfop-move="'+move+'" '+((ended||busy)?'disabled':'')+'>'+esc(nice(move))+'</button>'
        ).join('')+'</div>'
      ).join('')+'</div>'+
      '<div class="mrow"><span class="ml">F Lock face</span></div>'+
      '<div class="cross-fs-face-pick">'+[...'UDFBLR'].map(face=>
        '<button class="chip6 '+(frontOn&&refFace===face?'cur':'')+'" type="button" data-cfop-face="'+face+'"><b>'+face+'</b></button>'
      ).join('')+'</div>'+
      '<div class="mrow"><button class="btn sm" id="cfopLookU">Show top face</button><button class="btn sm" id="cfopLookF">Show front face</button><button class="btn sm" id="cfopLookD">Show bottom face</button></div>'+
      '<div class="mrow"><button class="btn sm" id="cfopEnd" '+(ended?'disabled':'')+'>End attempt</button><button class="btn sm" id="cfopNew">New scramble</button></div>'+
      '<p class="muted small" style="margin:8px 0 0">Lock View to turn a face by dragging it. Unlock View to rotate the cube. F Lock restricts turns to the selected face; tap its centre again to turn F Lock off.</p>';
    $('#cfopMenuClose').onclick=()=>{menuOpen=false;renderMenu();renderTools();};
    $$('[data-cfop-move]',menu).forEach(b=>b.onclick=()=>doMove(b.dataset.cfopMove));
    $$('[data-cfop-face]',menu).forEach(b=>b.onclick=()=>selectFace(b.dataset.cfopFace));
    $('#cfopLookU').onclick=()=>view.lookAt('U');
    $('#cfopLookF').onclick=()=>view.lookAt('F');
    $('#cfopLookD').onclick=()=>view.lookAt('D');
    $('#cfopEnd').onclick=()=>finish(false);
    $('#cfopNew').onclick=()=>startCFOPChallenge();
  }
  function updateMetrics(){
    const m=$('#cfopFsMoves'),t=$('#cfopFsTime');
    if(m)m.textContent=String(moves);
    if(t)t.textContent=timeText(elapsed());
  }
  function paint(){
    updateMetrics();renderTools();
    if(menuOpen)renderMenu();
    if(moves>0&&isFullySolvedCube(view.state))finish(true);
  }
  function finish(success){
    if(ended)return;
    completed=!!success;ended=true;
    const finalTime=elapsed();
    recordCFOPFullAttempt({success:completed,timeMs:finalTime,moves,scrambleLength:scramble.length,scramble:scramble.join(' ')});
    view.turnOn=false;view.frontMode=false;view.halfNext=false;
    clearInterval(timer);
    updateMetrics();
    $('#cfopFsResult').hidden=false;
    $('#cfopFsResult').innerHTML=
      '<b>'+(completed?'Full CFOP solve complete!':'Attempt ended')+'</b>'+
      '<p>'+(completed?'All 54 stickers are back in their solved positions. You completed the entire CFOP method from a full scramble.':'This attempt was recorded as unfinished. Start a fresh scramble when you are ready.')+'</p>'+
      '<div class="cross-fs-result-stats"><span>'+moves+' moves</span><span>'+timeText(finalTime)+'</span></div>'+
      (completed?'<p class="cfop-result-best">'+(cfopFullSummary().best===finalTime?'New personal best!':'Personal best: '+fmt(cfopFullSummary().best))+'</p>':'')+
      '<button class="btn primary" id="cfopTryAgain">Try another scramble</button>'+
      '<button class="btn" id="cfopBackPractice">Back to CFOP practice</button>';
    $('#cfopTryAgain').onclick=()=>startCFOPChallenge();
    $('#cfopBackPractice').onclick=()=>go('/practice?stage=cfop');
    menuOpen=false;renderMenu();syncView();
  }
  function pushState(){
    historyStack.push(view.state.slice());redoStack=[];moves=historyStack.length-1;
    if(startedAt===null)startedAt=performance.now();
  }
  function undo(){
    if(ended||busy||historyStack.length<2)return;
    redoStack.push(historyStack.pop());moves=historyStack.length-1;
    view.setState(historyStack[historyStack.length-1]);paint();
  }
  function redo(){
    if(ended||busy||!redoStack.length)return;
    historyStack.push(redoStack.pop());moves=historyStack.length-1;
    if(startedAt===null)startedAt=performance.now();
    view.setState(historyStack[historyStack.length-1]);paint();
  }
  function reset(){
    if(ended||busy)return;
    historyStack=[start.slice()];redoStack=[];moves=0;startedAt=null;view.setState(start);
    $('#cfopFsResult').hidden=true;syncView();paint();
  }
  async function doMove(move){
    if(ended||busy)return;
    busy=true;renderTools();if(menuOpen)renderMenu();
    try{await view.move(move,speedMs());if(dead)return;pushState();paint();}
    finally{busy=false;if(!dead&&!ended){renderTools();if(menuOpen)renderMenu();}}
  }
  function selectFace(face){
    refFace=face;frontOn=true;syncView();menuOpen=false;renderMenu();
    if(!view.faceVisible(face))view.orientTo(face);
  }
  view.turnCb=()=>{if(dead||ended||busy)return;pushState();paint();};
  view.tapCb=face=>{
    if(dead||ended)return;
    if(frontOn&&refFace===face)frontOn=false;else{refFace=face;frontOn=true;}
    syncView();
  };
  view.gestureCb=()=>{};view.msgCb=message=>toast(message);
  $('#fsMenu').hidden=true;
  renderTop();renderTools();renderMenu();paint();
  timer=setInterval(()=>{
    if(dead||ended){clearInterval(timer);return;}
    const el=$('#cfopFsTime');if(el)el.textContent=timeText(elapsed());
  },100);
  const fit=()=>{
    const cubeHost=$('#cubeHost');if(!cubeHost||!view.root.isConnected)return;
    const rect=cubeHost.getBoundingClientRect();if(!rect.width||!rect.height)return;
    view.root.style.setProperty('--s',Math.max(26,Math.min(rect.width/4.7,rect.height/6.3)).toFixed(1)+'px');
  };
  const resizeObserver=new ResizeObserver(fit);resizeObserver.observe(app);window.addEventListener('resize',fit);
  onLeave(()=>{
    dead=true;clearInterval(timer);resizeObserver.disconnect();window.removeEventListener('resize',fit);
    app.classList.remove('fs');document.body.classList.remove('fsp');
  });
  requestAnimationFrame(fit);
}

function pRealCube() {
  app.classList.add('fs');
  document.body.classList.add('fsp');
  const teardown = RealF2L.render(app);
  onLeave(() => {
    if (teardown) teardown();
    app.classList.remove('fs');
    document.body.classList.remove('fsp');
  });
}

function pPractice(parts, q) {
  if (parts[1] === 'real') return go('/real-cube');
  if (parts[1] === 'cross') return runCrossPractice(q);
  if (parts[1] === 'cfop') return runCFOPPractice(q);
  if (parts[1] === 'run') return runPractice(q);
  if (parts[1] === 'oll') return runOLLPractice(q);
  if (parts[1] === 'pll') return runPLLPractice(q);
  const requestedStage = (q.get('stage') || pf.stage || 'f2l').toLowerCase();
  pf.stage = ['cross', 'f2l', 'oll', 'pll', 'cfop'].includes(requestedStage) ? requestedStage : 'f2l';
  const unlocked = L.unlockedCases();
  const dueCount = L.dueCases().length;
  if (pf.stage === 'cross') return pCrossPractice();
  if (pf.stage === 'oll') return pOLLPractice(q);
  if (pf.stage === 'pll') return pPLLPractice(q);
  if (pf.stage === 'cfop') return pCFOPPractice();
  app.innerHTML =
    '<div class="practice-heading"><div><div class="kicker">CFOP TRAINING</div><h1 class="page-title">Practice</h1>' +
    '<p class="sub">Choose a CFOP stage, then practise the same case groups and algorithms you study in Learn.</p></div>' +
    '<a class="btn sm" href="#/learn">Go to Learn</a></div>' +
    '<div class="practice-stage-nav" aria-label="CFOP practice stages">' +
      '<button type="button" data-pstage="cross"><b>01</b><span>Cross<small>White cross</small></span></button>' +
      '<button type="button" data-pstage="f2l" class="' + (pf.stage === 'f2l' ? 'on' : '') + '" aria-current="' + (pf.stage === 'f2l' ? 'page' : 'false') + '"><b>02</b><span>F2L<small>' + unlocked.length + ' unlocked cases</small></span></button>' +
      '<button type="button" data-pstage="oll" class="' + (pf.stage === 'oll' ? 'on' : '') + '" aria-current="' + (pf.stage === 'oll' ? 'page' : 'false') + '"><b>03</b><span>OLL<small>57 verified cases</small></span></button>' +
      '<button type="button" data-pstage="pll"><b>04</b><span>PLL<small>21 cases</small></span></button>' +
      '<button type="button" data-pstage="cfop" class="' + (pf.stage === 'cfop' ? 'on' : '') + '" aria-current="' + (pf.stage === 'cfop' ? 'page' : 'false') + '"><b>05</b><span>CFOP<small>Full cube solve</small></span></button>' +
    '</div><div id="practiceStageBody"></div>';
  const stageHost = $('#practiceStageBody');
  if (pf.stage !== 'f2l') {
    const names = { cross: 'Cross', oll: 'OLL', pll: 'PLL' };
    stageHost.innerHTML =
      '<section class="panel practice-unavailable"><div class="kicker">PRACTICE NOT LOADED</div><h2>' + names[pf.stage] + ' practice is not available yet</h2>' +
      '<p class="muted">This stage has a learning overview, but its verified case states and interactive practice set have not been added yet. It will appear here when it can be checked against the cube engine.</p>' +
      '<a class="btn primary" href="#/learn?stage=' + pf.stage + '">Open ' + names[pf.stage] + ' lessons</a></section>';
    return;
  }
  $$('[data-pstage="cross"]').forEach(b => b.onclick = () => go('/practice?stage=cross'));
  $$('[data-pstage="f2l"]').forEach(b => b.onclick = () => go('/practice?stage=f2l'));
  $$('[data-pstage="oll"]').forEach(b => b.onclick = () => go('/practice?stage=oll'));
  $$('[data-pstage="pll"]').forEach(b => b.onclick = () => go('/practice?stage=pll'));
  $$('[data-pstage="cfop"]').forEach(b => b.onclick = () => go('/practice?stage=cfop'));
  const modeOptions = [
    ['random', 'Random', 'A random available F2L case.'],
    ['level', 'By level', 'Focus on one learning level.'],
    ['mixed', 'Mixed', 'Cycle across all levels.'],
    ['selected', 'Custom selection', 'Choose cases from A, B, and C.']
  ];
  const categoryOptions = () => pf.groupBy === 'white'
    ? [['all','All directions',unlocked.length+' unlocked F2L cases',false]].concat(F2L_WHITE_ORDER.map(face=>{
        const count=unlocked.filter(c=>f2lCaseOrientation(c).whiteFace===face).length;
        return ['white-'+face,F2L_WHITE_META[face].label,count+' unlocked cases',count===0];
      }))
    : [
        ['all','All F2L','All learning groups',false],
        ...['A','B','C'].map(key=>[key,key+' · '+({A:'Find & prepare',B:'Set up pair',C:'Insert pair'}[key]),L.CATEGORIES[key]+' · '+unlocked.filter(c=>c.category===key).length+' cases',unlocked.every(c=>c.category!==key)])
      ];
  const renderCategoryButtons = () => {
    const options=categoryOptions();
    $('#practiceCategoryHeading').textContent=pf.groupBy==='white'?'White sticker direction':'A/B/C learning group';
    $('#practiceCategories').innerHTML=options.map(([key,title,description,disabled])=>
      '<button type="button" data-category="'+key+'" class="'+(pf.cat===key?'on':'')+'" aria-pressed="'+(pf.cat===key)+'" '+(disabled?'disabled':'')+'><b>'+title+'</b><small>'+description+'</small></button>'
    ).join('');
    $$('[data-category]',$('#practiceCategories')).forEach(button=>button.onclick=()=>{
      pf.cat=button.dataset.category;
      $$('[data-category]',$('#practiceCategories')).forEach(item=>{
        const on=item===button;item.classList.toggle('on',on);item.setAttribute('aria-pressed',String(on));
      });
      updateSummary();
    });
  };
  const groupMarkup = ['A','B','C'].map(key => {
    const list = unlocked.filter(c => c.category === key);
    return '<details class="practice-folder" data-folder="' + key + '">' +
      '<summary><span class="practice-folder-key">' + key + '</span><span class="practice-folder-title"><b>' + L.CATEGORIES[key] + '</b><small>' + list.length + ' unlocked cases</small></span><span class="practice-folder-arrow">+</span></summary>' +
      '<div class="practice-folder-content"><div class="practice-folder-actions"><button class="btn sm" type="button" data-select-group="' + key + '">Select all in ' + key + '</button></div>' +
      '<div class="practice-case-list">' + (list.map(c =>
        '<label class="practice-case-option"><input type="checkbox" data-case-select="' + c.id + '"' + (pf.selected.has(c.id) ? ' checked' : '') + '><span><b>' + esc(c.name) + '</b><small>' + esc(algText(c.alg)) + ' · Level ' + c.level + ' · ' + c.difficulty + '</small></span></label>'
      ).join('') || '<p class="muted small">No available cases in this group.</p>') + '</div></div></details>';
  }).join('');
  stageHost.innerHTML =
    '<section class="practice-config panel">' +
      '<div class="practice-section-heading"><div><div class="kicker">F2L · FIRST TWO LAYERS</div><h2>Choose how to practise</h2>' +
      '<p class="muted small">Choose White direction to practise by the corner’s white-sticker orientation, or switch to the original A/B/C learning stages.</p></div><span class="practice-total">' + unlocked.length + ' available</span></div>' +
      '<div class="practice-modes" id="practiceModes">' + modeOptions.map(([key,title,description]) =>
        '<button type="button" class="practice-mode ' + (pf.type === key ? 'on' : '') + '" data-mode="' + key + '" aria-pressed="' + (pf.type === key) + '"><b>' + title + '</b><small>' + description + '</small></button>'
      ).join('') + '</div>' +
      '<div class="practice-filters" id="practiceFilters">' +
        '<div class="practice-control practice-group-control"><b>Group cases by</b><div class="practice-group-tabs" id="practiceGroupBy" role="group" aria-label="F2L practice grouping">'+
          '<button type="button" data-practice-groupby="white" class="'+(pf.groupBy==='white'?'on':'')+'" aria-pressed="'+(pf.groupBy==='white')+'">White direction</button>'+
          '<button type="button" data-practice-groupby="abc" class="'+(pf.groupBy==='abc'?'on':'')+'" aria-pressed="'+(pf.groupBy==='abc')+'">A/B/C stage</button></div>'+
          '<b id="practiceCategoryHeading">'+(pf.groupBy==='white'?'White sticker direction':'A/B/C learning group')+'</b>'+
          '<div class="practice-categories" id="practiceCategories">'+categoryOptions().map(([key,title,description,disabled])=>
            '<button type="button" data-category="'+key+'" class="'+(pf.cat===key?'on':'')+'" aria-pressed="'+(pf.cat===key)+'" '+(disabled?'disabled':'')+'><b>'+title+'</b><small>'+description+'</small></button>'
          ).join('')+'</div></div>' +
        '<label class="practice-control" id="practiceDifficulty"><b>Difficulty</b><select id="fDiff">' + ['All','Beginner','Intermediate','Advanced'].map(d =>
          '<option value="' + d + '"' + (L.settings().difficulty === d ? ' selected' : '') + '>' + (d === 'All' ? 'All difficulties' : d) + '</option>'
        ).join('') + '</select></label>' +
        '<label class="practice-control" id="practiceLevel" style="display:' + (pf.type === 'level' ? 'grid' : 'none') + '"><b>Level</b><select id="fLevel">' + [1,2,3,4,5].map(n =>
          '<option value="' + n + '"' + (String(n) === pf.level ? ' selected' : '') + '>Level ' + n + ': ' + L.LEVELS[n-1].name + '</option>'
        ).join('') + '</select></label>' +
      '</div>' +
      '<div class="practice-custom" id="practiceCustom" style="display:' + (pf.type === 'selected' ? 'block' : 'none') + '">' +
        '<div class="practice-custom-head"><div><b>Custom case list</b><small>Select cases inside the same A/B/C folders as the Library.</small></div><div class="row"><button class="btn sm" type="button" id="selectAllCases">Select all</button><button class="btn sm" type="button" id="clearCases">Clear</button></div></div>' +
        '<div class="practice-folders">' + groupMarkup + '</div>' +
      '</div>' +
      '<div class="practice-orientation-tip" id="practiceOrientationTip" '+(pf.groupBy==='white'?'':'hidden')+'><b>Use the front-right reference frame</b><span>Hold the cube so the slot you are solving is at the front-right. Then check which direction the corner’s white sticker faces: up, front, right, left, back, or down.</span></div>'+
      '<div class="practice-summary"><div><b id="practiceCount">'+poolCases().length+' cases available</b><small id="practiceDescription">Random practice draws from all available F2L cases.</small></div><button class="btn primary" id="goRand" type="button">Start random F2L practice</button></div>' +
    '</section>' +
    '<div class="practice-shortcuts">' +
      '<button class="practice-shortcut" id="goSmart" type="button"><b>Smart Practice</b><small>Target cases that need more review.</small></button>' +
      (dueCount ? '<button class="practice-shortcut" id="goDue" type="button"><b>Review due (' + dueCount + ')</b><small>Return to cases scheduled for review.</small></button>' : '') +
      '<a class="practice-shortcut" href="#/timed"><b>Timed challenge</b><small>Test recall and execution under time pressure.</small></a>' +
    '</div><p class="muted small practice-note">All verified F2L cases are available. Choose a group, level, or custom case list.</p>';

  const f2lPracticePreview=L.verifiedCases().find(c=>c.core)||L.verifiedCases()[0];
  if(f2lPracticePreview)mountPageCubePreview(app,{stage:'f2l',context:'practice',anchor:'.practice-stage-nav',caseData:f2lPracticePreview,state:f2lPracticePreview.start,moves:f2lPracticePreview.alg,badge:'F2L · '+f2lPracticePreview.slot,eyebrow:'PRACTICE PREVIEW',title:'See a corner-edge pair being inserted',description:'Inspect the matching pair and target slot. Play a representative F2L example before building your own practice pool.',note:'Verified F2L example · '+f2lPracticePreview.name});

  const selectedGroupLabel = () => {
    if(pf.cat==='all')return pf.groupBy==='white'?'all white directions':'all A/B/C groups';
    if(pf.groupBy==='white'){
      const face=pf.cat.startsWith('white-')?pf.cat.slice(6):'';
      return F2L_WHITE_META[face]?.label||'selected white direction';
    }
    return 'Order '+pf.cat+' · '+L.CATEGORIES[pf.cat];
  };
  const descriptions = {
    random: () => 'Random cases from '+selectedGroupLabel()+' and the selected difficulty.',
    level: () => 'Level '+pf.level+' cases from '+selectedGroupLabel()+', respecting your current unlocks.',
    mixed: () => 'Balanced level selection from '+selectedGroupLabel()+'.',
    selected: () => 'Only the cases you checked in the A/B/C custom list are included.'
  };
  const updateSummary = () => {
    const count = poolCases().length;
    $('#practiceCount').textContent = count + ' case' + (count === 1 ? '' : 's') + ' available';
    $('#practiceDescription').textContent = descriptions[pf.type]();
    $('#goRand').disabled = count === 0;
    $('#goRand').textContent = pf.type === 'selected' ? 'Start custom practice' :
      pf.type === 'level' ? 'Start Level ' + pf.level + ' practice' :
      pf.type === 'mixed' ? 'Start mixed practice' :
      pf.cat!=='all' ? 'Start '+selectedGroupLabel()+' practice' : 'Start random F2L practice';
    const tip=$('#practiceOrientationTip');
    if(tip)tip.hidden=pf.groupBy!=='white';
  };
  $$('#practiceModes button').forEach(b => b.onclick = () => {
    pf.type = b.dataset.mode;
    $$('#practiceModes button').forEach(x => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); });
    $('#practiceLevel').style.display = pf.type === 'level' ? 'grid' : 'none';
    $('#practiceFilters').style.display = pf.type === 'selected' ? 'none' : 'grid';
    $('#practiceCustom').style.display = pf.type === 'selected' ? 'block' : 'none';
    updateSummary();
  });
  $$('[data-practice-groupby]').forEach(button=>button.onclick=()=>{
    pf.groupBy=button.dataset.practiceGroupby;
    pf.cat='all';
    $$('[data-practice-groupby]').forEach(item=>{
      const on=item===button;item.classList.toggle('on',on);item.setAttribute('aria-pressed',String(on));
    });
    renderCategoryButtons();
    updateSummary();
  });
  renderCategoryButtons();
  $('#fDiff').onchange = e => { L.settings().difficulty = e.target.value; L.save(); updateSummary(); };
  $('#fLevel').onchange = e => { pf.level = e.target.value; updateSummary(); };
  $$('[data-case-select]').forEach(box => box.onchange = () => {
    if (box.checked) pf.selected.add(box.dataset.caseSelect); else pf.selected.delete(box.dataset.caseSelect);
    updateSummary();
  });
  $$('[data-select-group]').forEach(button => button.onclick = () => {
    const key = button.dataset.selectGroup;
    unlocked.filter(c => c.category === key).forEach(c => pf.selected.add(c.id));
    $$('[data-case-select]').forEach(box => { if (unlocked.some(c => c.id === box.dataset.caseSelect && c.category === key)) box.checked = true; });
    updateSummary();
  });
  $('#selectAllCases').onclick = () => {
    unlocked.forEach(c => pf.selected.add(c.id));
    $$('[data-case-select]').forEach(box => box.checked = true);
    updateSummary();
  };
  $('#clearCases').onclick = () => {
    pf.selected.clear();
    $$('[data-case-select]').forEach(box => box.checked = false);
    updateSummary();
  };
  $('#goRand').onclick = startRandom;
  $('#goSmart').onclick = startSmart;
  const dueButton = $('#goDue');
  if (dueButton) dueButton.onclick = () => {
    const due = L.dueCases();
    if (due.length) go('/practice/run?case=' + encodeURIComponent(due[rand(due.length)].id) + '&mode=due');
  };
  updateSummary();
}

function runPractice(q) {
  const c=L.byId(q.get('case')),mode=q.get('mode')||'random';
  const requestedGrouping=q.get('groupBy'),requestedGroup=q.get('group');
  if(['white','abc'].includes(requestedGrouping))pf.groupBy=requestedGrouping;
  if(requestedGroup){
    const valid=pf.groupBy==='white'
      ? requestedGroup==='all'||F2L_WHITE_ORDER.some(face=>'white-'+face===requestedGroup)
      : requestedGroup==='all'||['A','B','C'].includes(requestedGroup);
    if(valid)pf.cat=requestedGroup;
  }
  if(!c||!c.verified)return go('/practice');
  const orientationReason=pf.groupBy==='white'&&pf.cat.startsWith('white-')
    ? 'White sticker orientation: '+((F2L_WHITE_META[pf.cat.slice(6)]||{}).label||'selected direction')+'. The groups use a front-right reference frame: hold the cube so the slot you are solving is at the front-right, then check the white sticker on its corner.'
    : '';
  const reason=mode==='smart'?nextReason:mode==='due'?'This case is due for review from your own rating.':mode==='retry'?'You chose to retry this case from your mistakes.':orientationReason;
  app.innerHTML='<a class="back" href="#/practice">‹ Practice</a><div id="tr"></div>';
  mountTrainer($('#tr'),{c,tab:'practice',mode:'practice',reason,
    onNext:()=>mode==='smart'?startSmart():mode==='retry'?go('/practice'):mode==='due'?(L.dueCases().length?go('/practice/run?case='+L.dueCases()[0].id+'&mode=due'):go('/practice')):startRandom()});
}

// ---------- timed ----------
let timedAll = false;
function timedPool() { const v = L.unlockedCases(); return timedAll ? v : v.filter(c => L.caseStats(c.id).successes >= 1); }
function startTimed() { const p = timedPool(); if (!p.length) return; const q = p.length > 1 ? p.filter(c => c.id !== lastRandom) : p; const c = q[rand(q.length)]; lastRandom = c.id; go(`/timed/run?case=${c.id}`); }
function pTimed(parts, q) {
  if (parts[1] === 'run') { const c = L.byId(q.get('case')); if (!c) return go('/timed');
    app.innerHTML = `<a class="back" href="#/timed">\u2039 Timed challenge</a><div id="tr"></div>`;
    return void mountTrainer($('#tr'), { c, tab: 'practice', mode: 'timed', onNext: startTimed }); }
  const at = L.db().attempts.filter(a => a.timed), ok = at.filter(a => a.success && a.time != null), times = ok.map(a => a.time), best = times.length ? Math.min(...times) : null;
  const avg = times.length ? times.reduce((a, b) => a + b, 0) / times.length : null, pool = timedPool();
  app.innerHTML = `<section class="page-intro timed-intro"><div><div class="home-mini-kicker">EXECUTION &amp; RECALL</div><h1 class="page-title">Timed Challenge</h1><p class="sub">Use the clock once the algorithms feel familiar. The goal is consistent recall and clean execution, not speed at the expense of understanding.</p></div><span class="chip acc">F2L timed practice</span></section>
  <div class="stat-row"><div class="stat"><b>${fmt(best)}</b><span>Personal record</span></div><div class="stat"><b>${fmt(avg)}</b><span>Average time</span></div><div class="stat"><b>${at.length}</b><span>Timed attempts</span></div><div class="stat"><b>${pct(at.length ? ok.length / at.length : null)}</b><span>Accuracy under time</span></div></div>
  <div class="panel timed-start-panel"><div class="home-mini-kicker">READY WHEN YOU ARE</div><div class="row"><button class="btn primary" id="tGo" ${pool.length ? '' : 'disabled'}>Start timed challenge</button>
   <label class="tog"><input type="checkbox" id="tAll" ${timedAll ? 'checked' : ''}>Include cases I have not solved yet</label></div>
   <p class="muted small" style="margin-top:10px">${pool.length ? `${pool.length} case${pool.length > 1 ? 's' : ''} available.` : 'No familiar cases yet. Solve a case in Practice first, or include all cases.'}</p></div>
  <div class="panel timed-history-panel"><div class="home-mini-kicker">RECENT RECORDS</div><h3>Recent timed attempts</h3>${at.length ? `<div class="tablewrap"><table><tr><th>When</th><th>Case</th><th>Result</th><th>Time</th><th>vs record</th></tr>${at.slice(-8).reverse().map(a => { const cs = L.byId(a.caseId);
     return `<tr><td>${new Date(a.ts).toLocaleString()}</td><td>${esc(cs ? cs.name : a.caseId)}</td><td>${a.success ? 'Solved' : 'Missed'}</td><td>${a.success ? fmt(a.time) : '–'}</td><td>${a.success && best != null ? (a.time === best ? 'Record' : '+' + ((a.time - best) / 1000).toFixed(1) + 's') : '–'}</td></tr>`; }).join('')}</table></div>` : '<p class="muted">No timed attempts yet.</p>'}</div>`;
  $('#tGo').onclick = startTimed; $('#tAll').onchange = e => { timedAll = e.target.checked; pTimed(parts, q); }; }

// ---------- review ----------
function reviewList(items) { return items.length ? `<ul class="lessons">${items.map(x => `<li><div class="sw" style="flex-wrap:wrap"><div><b>${esc(x.c.name)}</b><div class="muted small">${x.line}</div></div>
  <div class="row"><a class="btn sm" href="#/practice/run?case=${x.c.id}&mode=retry">Retry from beginning</a>${x.i != null ? `<a class="btn sm primary" href="#/review/mistake?i=${x.i}">Review mistake</a>` : ''}</div></div></li>`).join('')}</ul>` : '<p class="muted">Nothing here yet.</p>'; }
function pMistake(q) { const at = L.db().attempts, i = +q.get('i'), a = at[i], c = a && L.byId(a.caseId); if (!a || !c || a.firstWrong == null) return go('/review');
  const fw = a.firstWrong, isRef = !a.algName || a.algName === 'Reference', exp = a.expected, got = a.submitted, s = L.caseStats(c.id);
  const none = { what: 'No move was expected here.', corner: '', edge: '', why: 'The reference was already finished.' }, info = exp[fw] ? L.stepInfo(c, exp, fw, isRef) : none, mine = got[fw] ? L.stepInfo(c, got, fw, false) : none;
  const L2 = Math.max(exp.length, got.length), row = (arr, other, lab) => `<div><span class="lab">${lab}</span>${Array.from({ length: L2 }, (_, k) => arr[k] ? `<span class="m ${k === fw ? 'x' : other[k] === arr[k] ? 'ok' : 'x'}">${nice(arr[k])}</span>` : '').join('')}</div>`;
  app.innerHTML = `<a class="back" href="#/review">\u2039 Practice history</a><h1 class="page-title" style="font-size:26px">${esc(c.name)}</h1>
   <p class="muted small">${new Date(a.ts).toLocaleString()} \u00b7 ${s.attempts} attempt${s.attempts > 1 ? 's' : ''} on this case \u00b7 ${a.hints || 0} hint${a.hints === 1 ? '' : 's'} \u00b7 ${a.time != null ? fmt(a.time) : 'untimed'}</p>
   <div class="panel"><div class="cmp">${row(got, exp, 'Yours')}${row(exp, got, 'Expected')}</div>
    <p style="margin-top:10px">First incorrect move: <b>position ${fw + 1}</b>. You entered <b class="mono">${nice(got[fw] || '?')}</b>; expected <b class="mono">${nice(exp[fw] || '?')}</b>.</p></div>
   <div class="seg" id="mmSeg" style="margin:12px 0"><button data-k="at" class="on">At move ${fw + 1}</button><button data-k="end">After all moves</button></div>
   <div class="cmpcubes"><div><small class="muted">EXPECTED</small><div id="mmE"></div></div><div><small class="muted">YOURS</small><div id="mmY"></div></div></div>
   <div class="panel" style="margin-top:12px"><div class="abc"><div><h5>Expected: ${nice(exp[fw] || '?')}</h5><p>${esc(info.what)}</p><p class="mono small"><span class="tc">${esc(info.corner)}</span><br><span class="te">${esc(info.edge)}</span></p><p class="muted">${esc(info.why)}</p></div>
    ${got[fw] ? `<div><h5>Yours: ${nice(got[fw])}</h5><p>${esc(mine.what)}</p><p class="mono small"><span class="tc">${esc(mine.corner)}</span><br><span class="te">${esc(mine.edge)}</span></p></div>` : ''}</div>
    <div class="row" style="margin-top:14px"><a class="btn primary" href="#/practice/run?case=${c.id}&mode=retry">Retry from beginning</a><a class="btn" href="#/learn/case/${c.id}">Watch the solution</a></div></div>`;
  const draw = k => { const n = k === 'at' ? fw + 1 : null; const se = E.applySeq(c.start, n ? exp.slice(0, n) : exp), sy = E.applySeq(c.start, n ? got.slice(0, n) : got);
    mountCube($('#mmE'), c, se, { mini: true, mode: L.settings().view }); mountCube($('#mmY'), c, sy, { mini: true, mode: L.settings().view }); };
  $$('#mmSeg button').forEach(b => b.onclick = () => { $$('#mmSeg button').forEach(x => x.classList.toggle('on', x === b)); draw(b.dataset.k); }); draw('at'); }
function pReview(parts, q) { if (parts && parts[1] === 'mistake') return pMistake(q); const r = L.mistakeReport();
  if (!r.any) { app.innerHTML = `<section class="page-intro review-intro"><div><div class="home-mini-kicker">REVIEW &amp; RECOVERY</div><h1 class="page-title">Practice history</h1><p class="sub">Every saved miss is an opportunity to understand a pattern and come back stronger.</p></div></section><div class="panel" style="margin-top:18px"><h3>No attempts yet</h3><p class="muted">Every failed submission is saved here with the first wrong move, so you can see patterns and retry. Try a practice case first.</p><p style="margin-top:12px"><a class="btn primary" href="#/practice">Start practising</a></p></div>`; return; }
  const acc = s => pct(s.accuracy);
  app.innerHTML = `<section class="page-intro review-intro"><div><div class="home-mini-kicker">REVIEW &amp; RECOVERY</div><h1 class="page-title">Practice history</h1><p class="sub">Cases that need the most attention, sorted by what the numbers say, not by when you last saw them.</p></div><a class="btn sm" href="#/practice">Back to Practice</a></section>
   ${r.patterns.length ? `<div class="panel" style="margin-top:18px"><h3>Patterns in your mistakes</h3>${r.patterns.slice(0, 3).map(p => `<p style="margin-top:6px">You swapped <b class="mono">${nice(p.pair.split(' / ')[0])}</b> and <b class="mono">${nice(p.pair.split(' / ')[1])}</b> ${p.n} time${p.n > 1 ? 's' : ''}.</p>`).join('')}
     <p class="muted small" style="margin-top:8px">Same face, wrong direction is the most common slip. Watch for the tick (\u2032) in the box before you submit.</p>
     <p style="margin-top:12px"><button class="btn sm primary" id="patBtn">Practise a case that uses ${nice(r.patterns[0].pair.split(' / ')[0][0])}</button></p></div>` : ''}
   <div class="sec"><h2>Frequently missed</h2>${reviewList(r.frequent.map(x => ({ c: x.c, line: `${x.s.failures} miss${x.s.failures > 1 ? 'es' : ''} in ${x.s.attempts} attempts` })))}</div>
   <div class="sec"><h2>Lowest accuracy</h2>${reviewList(r.lowAcc.map(x => ({ c: x.c, line: `${acc(x.s)} accuracy over ${x.s.attempts} attempts` })))}</div>
   <div class="sec"><h2>Slowest to solve</h2>${reviewList(r.slow.map(x => ({ c: x.c, line: `${fmt(x.s.avgTime)} average (best ${fmt(x.s.bestTime)})` })))}</div>
   <div class="sec"><h2>Needs hints most</h2>${reviewList(r.hinted.map(x => ({ c: x.c, line: `${x.s.hints} hint${x.s.hints > 1 ? 's' : ''} across ${x.s.attempts} attempts` })))}</div>
   <div class="sec"><h2>Recently failed</h2>${reviewList(r.recent.map(x => ({ c: x.c, i: L.db().attempts.indexOf(x.a), line: `You: <span class="mono">${esc(algText(x.a.submitted))}</span><br>Expected: <span class="mono">${esc(algText(x.a.expected))}</span><br>First wrong: move ${x.a.firstWrong + 1} \u00b7 ${x.a.time != null ? fmt(x.a.time) + ' \u00b7 ' : ''}${x.a.hints || 0} hint${x.a.hints === 1 ? '' : 's'} \u00b7 attempt ${L.attemptsFor(x.c.id).indexOf(x.a) + 1} of ${L.attemptsFor(x.c.id).length}${x.a.eventually ? ' \u00b7 solved later' : ''}` })))}</div>`;
  const pb = $('#patBtn'); if (pb) pb.onclick = () => { const f = r.patterns[0].pair.split(' / ')[0][0]; const cs = L.verifiedCases().filter(c => c.alg.some(m => m[0] === f)); const c = cs[rand(cs.length)]; go(`/practice/run?case=${c.id}&mode=retry`); }; }

// ---------- progress ----------
function chartSVG(h) { if (h.length < 2) return '<p class="muted">Complete a few attempts to see your trend.</p>';
  const W = 640, H = 200, p = 30, pts = h.slice(-40), x = i => p + (W - 2 * p) * (pts.length === 1 ? 0 : i / (pts.length - 1)), y = v => H - p - (H - 2 * p) * v;
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Rolling accuracy over your last attempts">${[0, .5, 1].map(v => `<line x1="${p}" x2="${W - p}" y1="${y(v)}" y2="${y(v)}" stroke="#252c35"/><text x="2" y="${y(v) + 4}">${v * 100}%</text>`).join('')}
   <polyline fill="none" stroke="#22d3ee" stroke-width="3" stroke-linejoin="round" points="${pts.map((d, i) => `${x(i)},${y(d.acc)}`).join(' ')}"/>${pts.map((d, i) => `<circle cx="${x(i)}" cy="${y(d.acc)}" r="3.5" fill="#22d3ee"/>`).join('')}
   <text x="${p}" y="${H - 6}">Attempt ${pts[0].i}</text><text x="${W - p - 60}" y="${H - 6}">Attempt ${pts[pts.length - 1].i}</text></svg>`; }
const masteryRule = m => m.successes > m.noHint || m.accuracy > 0 ? `${m.successes} successful solves (${m.noHint} without hints)${m.accuracy ? ' and ' + m.accuracy + '% accuracy over the last ' + m.window : ''}` : `${m.noHint} successful solves without hints`;
const ratio = (n, d) => d ? Math.round(100 * n / d) + '%' : '\u2013';
function pProgress() { const s = L.summary(), cs = L.verifiedCases().map(c => ({ c, s: L.caseStats(c.id) })), m = L.settings().mastery, ft = s.firstTry, oll=OLL_DATA.summary(), pll=PLL_DATA.summary(), cross=CROSS_TRAINER.summary();
  const totalMastered=s.coreMastered+oll.mastered+pll.mastered,totalCases=s.coreTotal+oll.total+pll.total,totalAttempts=s.attempts+cross.attempts+oll.attempts+pll.attempts,overallPct=totalCases?Math.round(totalMastered/totalCases*100):0;
  const st = (v, t, sub) => `<div class="stat"><b>${v}</b><span>${t}${sub ? `<br><small>${sub}</small>` : ''}</span></div>`;
  app.innerHTML = `<section class="progress-hero">
    <div class="progress-hero-copy"><div class="home-mini-kicker">YOUR TRAINING OVERVIEW</div><h1>Progress across CFOP.</h1><p>See what you have mastered, where you are practising, and which stage deserves your attention next.</p>
      <div class="progress-hero-stats"><div><b>${overallPct}%</b><small>Core algorithm cases mastered</small></div><div><b>${totalMastered}/${totalCases}</b><small>Mastered cases</small></div><div><b>${totalAttempts}</b><small>Attempts across all stages</small></div><div><b>${s.streak}</b><small>Day streak</small></div></div>
      <div class="progress-overall-track"><i style="width:${overallPct}%"></i></div>
    </div><div class="progress-hero-cube" aria-hidden="true"><span class="progress-cube-face"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></span><small>KEEP TURNING<br>KEEP IMPROVING</small></div>
   </section>
   <section class="progress-stage-grid">
    <article class="progress-stage-card cross"><div class="progress-stage-top"><span>01 · CROSS</span><span>4 edges</span></div><b>${cross.successes}/${cross.attempts}</b><strong>Successful solves</strong><div class="progress-stage-track"><i style="width:${cross.accuracy==null?0:Math.round(cross.accuracy*100)}%"></i></div><small>${pct(cross.accuracy)} success rate · Best ${fmt(cross.bestTime)}</small><a href="#/learn?stage=cross">Learn Cross →</a></article>
    <article class="progress-stage-card f2l"><div class="progress-stage-top"><span>02 · F2L</span><span>58 cases</span></div><b>${s.coreMastered}/${s.coreTotal}</b><strong>Core cases mastered</strong><div class="progress-stage-track"><i style="width:${Math.round(s.completion*100)}%"></i></div><small>${Math.round(s.completion*100)}% completion · ${s.attempts} attempts</small><a href="#/learn?stage=f2l">Learn F2L →</a></article>
    <article class="progress-stage-card oll"><div class="progress-stage-top"><span>03 · OLL</span><span>57 cases</span></div><b>${oll.mastered}/${oll.total}</b><strong>Algorithms mastered</strong><div class="progress-stage-track"><i style="width:${oll.total?Math.round(oll.mastered/oll.total*100):0}%"></i></div><small>${oll.tried} tried · ${pct(oll.accuracy)} interactive accuracy</small><a href="#/learn?stage=oll">Learn OLL →</a></article>
    <article class="progress-stage-card pll"><div class="progress-stage-top"><span>04 · PLL</span><span>21 cases</span></div><b>${pll.mastered}/${pll.total}</b><strong>Algorithms mastered</strong><div class="progress-stage-track"><i style="width:${pll.total?Math.round(pll.mastered/pll.total*100):0}%"></i></div><small>${pll.tried} tried · ${pct(pll.accuracy)} interactive accuracy</small><a href="#/learn?stage=pll">Learn PLL →</a></article>
   </section>
   <div class="progress-detail-heading"><div><div class="home-mini-kicker">DETAILED PERFORMANCE</div><h2>Your practice records</h2><p>Detailed F2L metrics, recognition groups, solving history, and review priorities.</p></div><a class="btn sm" href="#/settings">Data &amp; settings</a></div>
   
  <section class="panel cross-progress-panel" style="margin:18px 0"><div class="practice-section-heading"><div><div class="kicker">STAGE 01 · CROSS</div><h2>White cross</h2><p class="muted small">Cross progress is measured by complete, state-validated solves rather than memorized algorithms.</p></div><div class="row"><a class="btn sm" href="#/learn?stage=cross">Learn Cross</a><a class="btn sm primary" href="#/practice?stage=cross">Practise Cross</a></div></div><div class="stat-row" style="margin-top:12px"><div class="stat"><b>${cross.successes}/${cross.attempts}</b><span>Successful solves</span></div><div class="stat"><b>${pct(cross.accuracy)}</b><span>Success rate</span></div><div class="stat"><b>${fmt(cross.bestTime)}</b><span>Best time</span></div><div class="stat"><b>${cross.averageMoves?cross.averageMoves.toFixed(1):'–'}</b><span>Average moves</span></div></div></section>
  <div class="stat-row">${st('Level ' + s.level, 'Current level', `<a href="#/levels">See all levels</a>`)}${st(Math.round(s.completion * 100) + '%', 'Completion', `${s.mastered} of ${s.total} standard cases mastered`)}${st(ratio(ft.ok, ft.n), 'First-attempt accuracy', `${ft.ok} solved first try out of ${ft.n}`)}${st(ratio(s.successes, s.attempts), 'F2L success rate', `${s.successes} successful out of ${s.attempts} attempts`)}
   ${st(s.okNoHint, 'Solved without hints', `of ${s.successes} successful`)}${st(s.okHint, 'Solved with hints', `of ${s.successes} successful`)}${st(fmt(s.avgTime), 'Average solving time', 'successful timed attempts')}${st(fmt(s.bestTime), 'Best solving time', '')}
   ${st(s.attempts, 'F2L practice attempts', `${s.hints} hint${s.hints === 1 ? '' : 's'} used`)}${st(s.due, 'Due for review', 'from your own ratings')}${st(s.streak, 'Day streak', '')}</div>
  <section class="panel oll-progress-panel" style="margin:18px 0"><div class="practice-section-heading"><div><div class="kicker">STAGE 03 · OLL</div><h2>Last-layer orientation</h2><p class="muted small">OLL mastery is tracked separately, using the same cases in Learn, Library and Practice.</p></div><div class="row"><a class="btn sm" href="#/learn?stage=oll">Learn OLL</a><a class="btn sm primary" href="#/practice?stage=oll">Practise OLL</a></div></div><div class="stat-row" style="margin-top:12px"><div class="stat"><b>${oll.mastered}/57</b><span>Full OLL mastered</span></div><div class="stat"><b>${oll.tried}/57</b><span>Full OLL tried</span></div><div class="stat"><b>${oll.twoLookMastered}/10</b><span>2-Look OLL mastered</span></div><div class="stat"><b>${pct(oll.accuracy)}</b><span>Interactive solve accuracy</span></div></div><div class="oll-progress-groups">${OLL_DATA.groups().map(g=>{const mastered=g.items.filter(c=>OLL_DATA.stats(c.id).mastery==='Mastered').length;return '<div><span>'+esc(g.label)+'</span><b>'+mastered+'/'+g.items.length+'</b><i><em style="width:'+(mastered/Math.max(1,g.items.length)*100)+'%"></em></i></div>';}).join('')}</div></section>
  <section class="panel pll-progress-panel" style="margin:18px 0"><div class="practice-section-heading"><div><div class="kicker">STAGE 04 · PLL</div><h2>Last-layer permutation</h2><p class="muted small">PLL mastery is saved separately and shared across Learn, Library and interactive Practice.</p></div><div class="row"><a class="btn sm" href="#/learn?stage=pll">Learn PLL</a><a class="btn sm primary" href="#/practice?stage=pll">Practise PLL</a></div></div><div class="stat-row" style="margin-top:12px"><div class="stat"><b>${pll.mastered}/21</b><span>Full PLL mastered</span></div><div class="stat"><b>${pll.tried}/21</b><span>Cases tried</span></div><div class="stat"><b>${pll.twoLookMastered}/6</b><span>2-Look PLL mastered</span></div><div class="stat"><b>${pct(pll.accuracy)}</b><span>Interactive solve accuracy</span></div></div><div class="pll-progress-groups">${PLL_DATA.groups().map(g=>{const mastered=g.items.filter(c=>PLL_DATA.stats(c.id).mastery==='Mastered').length;return '<div><span>'+esc(g.label)+'</span><b>'+mastered+'/'+g.items.length+'</b><i><em style="width:'+(mastered/Math.max(1,g.items.length)*100)+'%"></em></i></div>';}).join('')}</div></section>
  <div class="bar"><i style="width:${Math.round(s.completion * 100)}%"></i></div>
  <p class="muted small" style="margin-top:8px">${s.attempts < 10 ? `Only ${s.attempts} attempt${s.attempts === 1 ? '' : 's'} so far, so percentages can swing a lot. ` : ''}A case is Mastered after ${masteryRule(m)}. One good run is never enough.</p>
  <div class="panel" style="margin-top:20px"><h3>Levels</h3><div class="lvmini">${L.LEVELS.map(lv => { const p = L.levelProgress(lv.n); return `<a href="#/levels" class="lm"><b>L${lv.n}</b><span>${lv.name}</span><div class="bar"><i style="width:${Math.round(p.pct * 100)}%"></i></div><small>${p.mastered + '/' + p.total + ' mastered'}</small></a>`; }).join('')}</div></div>
  <div class="panel progress-insight-panel"><div class="home-mini-kicker">REVIEW INSIGHTS</div><h3>Recent F2L performance</h3><p class="small">${s.recent.n ? `Last ${s.recent.n} attempt${s.recent.n === 1 ? '' : 's'}: <b>${s.recent.ok}</b> solved, <b>${s.recent.noHint}</b> without hints.` : 'No attempts yet.'}</p>
   <h3 style="margin-top:14px">Weakest cases</h3>${s.weakest.length ? `<div class="lvcases">${s.weakest.map(x => `<a class="lvc" href="#/learn/case/${x.c.id}"><span>${esc(x.c.name)}</span><span class="muted small">${pct(x.s.accuracy)} (${x.s.successes}/${x.s.attempts})${x.s.hints ? ' \u00b7 ' + x.s.hints + ' hints' : ''}</span></a>`).join('')}</div>` : '<p class="muted small">Weak cases show here once you have practised a few.</p>'}</div>
  <div class="panel progress-chart-panel" style="margin-top:20px"><div class="home-mini-kicker">TREND</div><h3>F2L improvement over time</h3><p class="muted small" style="margin-bottom:8px">Rolling accuracy over the last 5 attempts.</p>${chartSVG(L.history())}</div>
  <div class="panel"><h3>Recent achievements</h3>${L.achievements().length ? `<div class="row">${L.achievements().map(a => `<span class="chip ok">${esc(a)}</span>`).join('')}</div>` : '<p class="muted">Solve your first case to unlock achievements.</p>'}</div>
  <div class="panel progress-cases-panel"><div class="home-mini-kicker">F2L CASE DETAIL</div><h3>Case-level performance</h3><p class="muted small">This table reports F2L cases only; Cross, OLL and PLL are summarized above.</p><div class="tablewrap"><table><tr><th>Case</th><th>Status</th><th>Success (attempts)</th><th>Avg time</th><th>Best</th><th>Hints</th><th>Your rating</th><th></th></tr>
   ${cs.map(({ c, s }) => `<tr><td><a href="#/learn/case/${c.id}">${esc(c.name)}</a></td><td>${masteryChip(c.id)}</td><td>${s.attempts ? pct(s.accuracy) + ' (' + s.successes + '/' + s.attempts + ')' : '\u2013'}</td><td>${fmt(s.avgTime)}</td><td>${fmt(s.bestTime)}</td><td>${s.hints}</td><td>${(() => { const k = L.cardOf(c.id); return k ? (k.rating === 'mastered' ? 'Mastered' : 'Not confident') + (k.due <= Date.now() ? ' \u00b7 due' : '') : '\u2013'; })()}</td><td><a class="btn sm" href="#/practice/run?case=${c.id}&mode=retry">Practise</a></td></tr>`).join('')}</table></div></div>`; }

// ---------- settings ----------
function modal(html) { const bg = document.createElement('div'); bg.className = 'modal-bg'; bg.innerHTML = `<div class="modal" role="dialog">${html}</div>`; document.body.appendChild(bg); bg.addEventListener('click', e => { if (e.target === bg) bg.remove(); }); return bg; }
function pSettings() { const st = L.settings(), m = st.mastery;
  const sw = (id, t, v, d) => `<label class="sw"><span><b>${t}</b>${d ? `<span class="muted small" style="display:block">${d}</span>` : ''}</span><input type="checkbox" id="${id}" ${v ? 'checked' : ''}></label>`;
  app.innerHTML = `<section class="page-intro settings-intro"><div><div class="home-mini-kicker">YOUR WORKSPACE</div><h1 class="page-title">Settings</h1><p class="sub">Tune the cube interaction, practice preferences, mastery rules, and your locally saved training data.</p></div></section><div class="form settings-layout" style="margin-top:18px">
   <div class="settings-section-head"><b>Cube &amp; practice preferences</b><small>These settings affect how the interactive trainer feels.</small></div>
   <label class="f">Animation speed<select id="sSpeed">${['slow', 'normal', 'fast'].map(s => `<option value="${s}" ${st.speed === s ? 'selected' : ''}>${s[0].toUpperCase() + s.slice(1)}</option>`).join('')}</select></label>
   <label class="f">Default cube display<select id="sView"><option value="focus" ${st.view === 'focus' ? 'selected' : ''}>Focus Cube</option><option value="full" ${st.view === 'full' ? 'selected' : ''}>Full Cube</option></select></label>
   <label class="f">Default difficulty<select id="sDiff">${['All', 'Beginner', 'Intermediate', 'Advanced'].map(d => `<option ${st.difficulty === d ? 'selected' : ''}>${d}</option>`).join('')}</select></label>
   <label class="f">Turn sensitivity<select id="sTurn">${[[22, 'Easy (short drags count)'], [30, 'Normal'], [42, 'Firm (longer drags needed)']].map(([v, t]) => `<option value="${v}" ${(st.turnMin || 30) === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
   ${sw('sSound', 'Sound effects', st.sound, 'Short tones for moves, right and wrong answers.')}${sw('sTimer', 'Manual practice timer', st.timer, 'Adds a Start timer button to practice. Off by default so learning stays unhurried.')}${sw('sHints', 'Hints available', st.hints, 'Turn off to practise without hints or the reveal button.')}
   <div class="settings-section-head"><b>Mastery system</b><small>Choose what counts as a reliably learned F2L case.</small></div><div class="card settings-wide"><h3>Mastery requirements</h3><p class="muted small" style="margin-bottom:10px">A case is Mastered when these are met (an accuracy of 0 means it is ignored). Default: 3 solves without hints.</p><div class="form">
    <label class="f">Successful attempts<input type="number" min="1" max="20" id="mS" value="${m.successes}"></label><label class="f">...of which without hints<input type="number" min="0" max="20" id="mH" value="${m.noHint}"></label>
    <label class="f">Recent accuracy (%)<input type="number" min="0" max="100" id="mA" value="${m.accuracy}"></label><label class="f">Recent attempts counted<input type="number" min="1" max="20" id="mW" value="${m.window}"></label></div></div>
   <div class="settings-section-head"><b>Local training data</b><small>Export a backup or clear progress saved in this browser.</small></div><div class="card settings-wide"><h3>Your data</h3><p class="muted small" style="margin-bottom:10px">Everything is stored in this browser only.</p><div class="row"><button class="btn" id="sExport">Export progress (JSON)</button><button class="btn danger" id="sReset">Reset all progress</button></div></div></div>`;
  const bind = (id, fn, ev = 'onchange') => { $('#' + id)[ev] = fn; };
  bind('sSpeed', e => { st.speed = e.target.value; L.save(); }); bind('sView', e => { st.view = e.target.value; L.save(); }); bind('sDiff', e => { st.difficulty = e.target.value; L.save(); }); bind('sTurn', e => { st.turnMin = +e.target.value; L.save(); });
  bind('sSound', e => { st.sound = e.target.checked; L.save(); if (st.sound) sfx.ok(); }); bind('sTimer', e => { st.timer = e.target.checked; L.save(); }); bind('sHints', e => { st.hints = e.target.checked; L.save(); });
  const num = (id, key, lo, hi) => bind(id, e => { const v = Math.max(lo, Math.min(hi, parseInt(e.target.value, 10) || lo)); e.target.value = v; m[key] = v; L.save(); });
  num('mS', 'successes', 1, 20); num('mH', 'noHint', 0, 20); num('mA', 'accuracy', 0, 100); num('mW', 'window', 1, 20);
  bind('sExport', () => { const json = JSON.stringify({ cross: JSON.parse(CROSS_TRAINER.exportJSON()), f2l: JSON.parse(L.exportJSON()), oll: JSON.parse(OLL_DATA.exportJSON()), pll: JSON.parse(PLL_DATA.exportJSON()) }, null, 2); let dl = false;
    try { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' })); a.download = 'cfop-trainer-progress.json'; document.body.appendChild(a); a.click(); a.remove(); dl = true; } catch (e) { /* blocked */ }
    const md = modal(`<h3>Export progress</h3><p class="muted small" style="margin:6px 0 10px">${dl ? 'A download was started. If nothing downloaded, ' : ''}copy this text and save it as a .json file.</p><textarea id="exp" readonly style="width:100%;height:200px;background:#0d1115;color:var(--text);border:1px solid var(--line);border-radius:10px;padding:10px;font-family:var(--mono);font-size:12px">${esc(json)}</textarea><div class="row" style="margin-top:12px"><button class="btn primary" id="cp">Select all</button><button class="btn" id="cl">Close</button></div>`);
    $('#cp', md).onclick = () => { const t = $('#exp', md); t.focus(); t.select(); try { document.execCommand('copy'); toast('Copied'); } catch (e) { /* manual copy */ } }; $('#cl', md).onclick = () => md.remove(); }, 'onclick');
  bind('sReset', () => { const md = modal(`<h3>Reset all progress?</h3><p class="muted" style="margin:8px 0 14px">This permanently deletes every attempt, mistake, mastery record and setting in this browser.</p><div class="row"><button class="btn danger" id="yes">Yes, delete everything</button><button class="btn" id="no">Keep my progress</button></div>`);
    $('#no', md).onclick = () => md.remove(); $('#yes', md).onclick = () => { L.resetAll(); CROSS_TRAINER.reset(); OLL_DATA.reset(); PLL_DATA.reset(); md.remove(); toast('Progress reset.'); pSettings(); }; }, 'onclick'); }

// ---------- boot ----------
function boot() { buildHeader(); const bad = L.CASES.filter(c => !c.verified); if (bad.length) console.warn('Unverified cases excluded from practice:', bad.map(c => c.id)); route(); }
boot();
})();
