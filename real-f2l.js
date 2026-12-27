/* Real Cube F2L mode: two-piece input, recognition against verified core cases. */
(() => {
  const E = Engine;
  const L = Logic;
  const FACE_VECS = {
    U: [0,1,0], D: [0,-1,0], R: [1,0,0],
    L: [-1,0,0], F: [0,0,1], B: [0,0,-1]
  };
  const FACE_ORDER = 'URFDLB';
  const CORNERS = [
    {name:'UFR',pos:[1,1,1]},{name:'UFL',pos:[-1,1,1]},
    {name:'UBR',pos:[1,1,-1]},{name:'UBL',pos:[-1,1,-1]},
    {name:'DFR',pos:[1,-1,1]},{name:'DFL',pos:[-1,-1,1]},
    {name:'DBR',pos:[1,-1,-1]},{name:'DBL',pos:[-1,-1,-1]}
  ];
  const EDGES = [
    {name:'UF',pos:[0,1,1]},{name:'UR',pos:[1,1,0]},{name:'UB',pos:[0,1,-1]},{name:'UL',pos:[-1,1,0]},
    {name:'FR',pos:[1,0,1]},{name:'FL',pos:[-1,0,1]},{name:'BR',pos:[1,0,-1]},{name:'BL',pos:[-1,0,-1]},
    {name:'DF',pos:[0,-1,1]},{name:'DR',pos:[1,-1,0]},{name:'DB',pos:[0,-1,-1]},{name:'DL',pos:[-1,-1,0]}
  ];
  const SLOT_NAMES = {FR:'Front-right',FL:'Front-left',BR:'Back-right',BL:'Back-left'};
  const SLOT_ROTATIONS = {FR:0,FL:1,BR:3,BL:2};
  const CORE_CASES = L.coreCases().filter(c => c.verified && c.slot === 'FR');
  const CASE_INDEX = new Map();

  function keyVec(v) { return v.join(','); }
  function faceOfNormal(v) {
    for (const f of FACE_ORDER) if (keyVec(FACE_VECS[f]) === keyVec(v)) return f;
    return '';
  }
  function rotateY(v, q) {
    let p = v.slice();
    for (let i=0;i<(q%4+4)%4;i++) p = [p[2],p[1],-p[0]];
    return p;
  }
  function rotateColor(color, q) {
    const original = E.FACE_NORMALS[color];
    const target = rotateY(original, q);
    return E.FACE_NORMALS.findIndex(n => keyVec(n) === keyVec(target));
  }
  function faceList(pos) {
    return FACE_ORDER.split('').filter(f => {
      const v = FACE_VECS[f];
      return pos[0]*v[0] + pos[1]*v[1] + pos[2]*v[2] === 1;
    });
  }
  function colorList(homePos) {
    return E.cubieSlots(homePos).map(id => E.colorOfId(id)).sort((a,b)=>a-b);
  }
  function colorLabel(index) { return E.COLOR_NAMES[index] + ' (' + E.COLOR_LETTERS[index] + ')'; }
  function esc(value) {
    return String(value).replace(/[&<>"]/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[ch]));
  }
  function pieceDefaults(slot, isCorner, position) {
    const home = isCorner ? E.SLOT_DEFS[slot].corner : E.SLOT_DEFS[slot].edge;
    const colors = colorList(home);
    const homeByFace = {};
    E.cubieSlots(home).forEach(id => {
      const f = faceOfNormal(E.SLOTS[id].normal);
      if (f) homeByFace[f] = E.colorOfId(id);
    });
    const faces = faceList(position);
    const values = {};
    const used = new Set();
    faces.forEach(f => {
      if (homeByFace[f] !== undefined) {
        values[f] = homeByFace[f];
        used.add(homeByFace[f]);
      }
    });
    if (isCorner && !used.has(3)) {
      const whiteFace = position[1] > 0 ? 'U' : 'D';
      if (faces.includes(whiteFace)) {
        values[whiteFace] = 3;
        used.add(3);
      }
    }
    const remaining = colors.filter(c => !used.has(c));
    faces.forEach(f => {
      if (values[f] === undefined) values[f] = remaining.shift();
    });
    return values;
  }
  function locPattern(state, homePos) {
    const loc = E.locate(state, homePos);
    const colors = {};
    loc.stickers.forEach(s => {
      const f = faceOfNormal(s.normal);
      if (f) colors[f] = s.color;
    });
    return {pos:loc.pos,colors};
  }
  function signature(pos, colors, q) {
    const normalizedPos = rotateY(pos,q);
    const normalizedColors = {};
    Object.keys(colors).forEach(face => {
      const n = rotateY(FACE_VECS[face],q);
      const f = faceOfNormal(n);
      normalizedColors[f] = rotateColor(colors[face],q);
    });
    const faces = Object.keys(normalizedColors).sort();
    return keyVec(normalizedPos) + ':' + faces.map(f => f + '=' + normalizedColors[f]).join(',') ;
  }
  function caseSignature(c) {
    const d = E.SLOT_DEFS[c.slot];
    const corner = locPattern(c.start,d.corner);
    const edge = locPattern(c.start,d.edge);
    return signature(corner.pos,corner.colors,0) + '|' + signature(edge.pos,edge.colors,0);
  }
  CORE_CASES.forEach(c => {
    const sig = caseSignature(c);
    if (!CASE_INDEX.has(sig)) CASE_INDEX.set(sig,[]);
    CASE_INDEX.get(sig).push(c);
  });

  function runSignatureSelfTest() {
    const failures = [];
    Object.keys(SLOT_ROTATIONS).forEach(slot => {
      const q = SLOT_ROTATIONS[slot];
      if (keyVec(rotateY(E.SLOT_DEFS[slot].corner,q)) !== keyVec(E.SLOT_DEFS.FR.corner) ||
          keyVec(rotateY(E.SLOT_DEFS[slot].edge,q)) !== keyVec(E.SLOT_DEFS.FR.edge)) failures.push(slot + ': slot rotation does not normalize to front-right');
      const inverse = (4-q)%4;
      CORE_CASES.forEach(c => {
        const d = E.SLOT_DEFS.FR;
        const corner = locPattern(c.start,d.corner);
        const edge = locPattern(c.start,d.edge);
        const actualCornerPos = rotateY(corner.pos,inverse);
        const actualEdgePos = rotateY(edge.pos,inverse);
        const cp = CORNERS.find(p=>keyVec(p.pos)===keyVec(actualCornerPos));
        const ep = EDGES.find(p=>keyVec(p.pos)===keyVec(actualEdgePos));
        if (!cp || !ep) { failures.push(slot + '/' + c.id + ': unsupported rotated position'); return; }
        function denormalize(colors) {
          const out = {};
          Object.keys(colors).forEach(face => {
            const actualFace = faceOfNormal(rotateY(FACE_VECS[face],inverse));
            out[actualFace] = rotateColor(colors[face],inverse);
          });
          return out;
        }
        const sample = {slot,cornerPos:cp.name,edgePos:ep.name,cornerColors:denormalize(corner.colors),edgeColors:denormalize(edge.colors)};
        if (buildInputSignature(sample)!==caseSignature(c)) failures.push(slot + '/' + c.id + ': normalized pair signature mismatch');
      });
    });
    return { cases:CORE_CASES.length, slots:Object.keys(SLOT_ROTATIONS).length, failures };
  }
  const SIGNATURE_SELF_TEST = runSignatureSelfTest();
  if (SIGNATURE_SELF_TEST.failures.length) console.warn('Real Cube F2L signature self-test failed:',SIGNATURE_SELF_TEST.failures);
  function modelFor(slot) {
    return {
      slot:slot || 'FR',
      cornerPos:'UFR',
      edgePos:'UF',
      cornerColors:pieceDefaults(slot || 'FR',true,CORNERS[0].pos),
      edgeColors:pieceDefaults(slot || 'FR',false,EDGES[0].pos),
      protect:true,
      identified:false
    };
  }
  function buildInputSignature(model) {
    const q = SLOT_ROTATIONS[model.slot] || 0;
    const cornerPos = CORNERS.find(p=>p.name===model.cornerPos).pos;
    const edgePos = EDGES.find(p=>p.name===model.edgePos).pos;
    return signature(cornerPos,model.cornerColors,q) + '|' + signature(edgePos,model.edgeColors,q);
  }
  function pairFacts(model) {
    const cp = CORNERS.find(p=>p.name===model.cornerPos).pos;
    const ep = EDGES.find(p=>p.name===model.edgePos).pos;
    const diff = cp.map((v,i)=>Math.abs(v-ep[i]));
    const shared = FACE_ORDER.split('').filter(f => {
      const v = FACE_VECS[f];
      return cp[0]*v[0]+cp[1]*v[1]+cp[2]*v[2] === 1 &&
        ep[0]*v[0]+ep[1]*v[1]+ep[2]*v[2] === 1;
    });
    const adjacent = diff.filter(v=>v!==0).length===1 && diff.reduce((a,b)=>a+b,0)===1;
    const connected = adjacent && shared.length===2 &&
      shared.every(f => model.cornerColors[f]===model.edgeColors[f]);
    const whiteFace = Object.keys(model.cornerColors).find(f=>model.cornerColors[f]===3);
    const whiteDirection = whiteFace === 'U' ? 'up' : whiteFace === 'D' ? 'down' : 'side';
    const bothTop = cp[1]===1 && ep[1]===1;
    return {adjacent,connected,shared,whiteDirection,bothTop};
  }
  function previewState(model) {
    const state = E.solved();
    const cornerHome = E.SLOT_DEFS[model.slot].corner;
    const edgeHome = E.SLOT_DEFS[model.slot].edge;
    const cornerIds = E.cubieSlots(cornerHome);
    const edgeIds = E.cubieSlots(edgeHome);
    const selected = new Set(cornerIds.concat(edgeIds));
    const centreIds = new Set(E.FACE_NORMALS.map(n=>E.slotAt(n,n)));
    const blankId = E.SLOTS.findIndex((s,i)=>!selected.has(i) && !centreIds.has(i));
    selected.forEach(id=>{state[id]=blankId;});
    function place(posName,posList,colors,ids) {
      const pos = posList.find(p=>p.name===posName).pos;
      Object.keys(colors).forEach(face=>{
        const color = colors[face];
        const id = ids.find(stickerId=>E.colorOfId(stickerId)===color);
        const at = E.slotAt(pos,FACE_VECS[face]);
        state[at] = id;
      });
    }
    place(model.cornerPos,CORNERS,model.cornerColors,cornerIds);
    place(model.edgePos,EDGES,model.edgeColors,edgeIds);
    return state;
  }
  function positionOptions(list,value) {
    return list.map(p=>'<option value="'+p.name+'"'+(p.name===value?' selected':'')+'>'+p.name+'</option>').join('');
  }
  function faceControls(kind,position,values,colors) {
    const faces = faceList(position);
    return '<div class="rc-face-grid">' + faces.map(f=>{
      return '<label class="rc-face-control"><span>'+f+' face</span><select data-piece="'+kind+'" data-face="'+f+'">'+
        colors.map(c=>'<option value="'+c+'"'+(values[f]===c?' selected':'')+'>'+esc(colorLabel(c))+'</option>').join('')+
        '</select></label>';
    }).join('') + '</div>';
  }
  function colorsValid(values,faces) {
    const chosen = faces.map(f=>values[f]);
    return chosen.every(v=>v!==undefined && v!==null) && new Set(chosen).size===faces.length;
  }
  function slotDescription(model) {
    const corner = colorList(E.SLOT_DEFS[model.slot].corner);
    const edge = colorList(E.SLOT_DEFS[model.slot].edge);
    return 'Corner: ' + corner.map(c=>E.COLOR_NAMES[c]).join(' / ') +
      ' · Edge: ' + edge.map(c=>E.COLOR_NAMES[c]).join(' / ');
  }
  function rotationHint(slot) {
    const q = SLOT_ROTATIONS[slot] || 0;
    if (!q) return 'No cube reorientation needed. The target slot is already front-right.';
    return 'Turn the whole cube in your hands by ' + (q===1?"y'":q===2?'y2':'y') +
      ' so the selected target slot becomes front-right. This is a viewing reorientation, not a layer move.';
  }
  function resultHTML(model) {
    const invalidCorner = !colorsValid(model.cornerColors,faceList(CORNERS.find(p=>p.name===model.cornerPos).pos));
    const invalidEdge = !colorsValid(model.edgeColors,faceList(EDGES.find(p=>p.name===model.edgePos).pos));
    if (invalidCorner || invalidEdge) {
      return '<div class="rc-result rc-result-warn"><b>Check the sticker colors</b><p>Each piece must use every one of its own colors exactly once. A sticker cannot have the same color as another sticker on that piece.</p></div>';
    }
    const sig = buildInputSignature(model);
    const matches = CASE_INDEX.get(sig) || [];
    const facts = pairFacts(model);
    if (matches.length) {
      const c = matches[0];
      const alternatives = (c.algs || []).filter(a=>!a.ref && a.moves && a.moves.length);
      const alternativesHTML = alternatives.length ? '<div class="rc-alternatives"><b>Verified alternatives</b>'+
        alternatives.map(a=>'<div><span class="rc-alg">'+esc(a.moves.join(' '))+'</span><small>'+esc(a.name || 'Alternative')+'</small></div>').join('')+'</div>' : '';
      return '<div class="rc-result rc-result-good">'+
        '<div class="rc-result-eyebrow">MATCH FOUND IN THE VERIFIED F2L SET</div>'+
        '<div class="rc-match-head"><div><div class="rc-case-id">'+esc(c.classId || c.id)+'</div><h2>'+esc(c.name)+'</h2></div><span class="rc-match-count">41-case library</span></div>'+
        '<p class="rc-note">'+esc(c.note || 'This pair matches a standard F2L case.')+'</p>'+
        '<div class="rc-result-facts"><span>'+(facts.connected?'Already connected':'Not yet connected')+'</span><span>White faces '+facts.whiteDirection+'</span><span>'+(facts.bothTop?'Both pieces on top':'At least one piece is below top')+'</span></div>'+
        '<div class="rc-algorithm-block"><small>REFERENCE SOLUTION</small><div class="rc-alg">'+esc(c.alg.join(' '))+'</div></div>'+
        alternativesHTML+
        '<div class="rc-orientation-note"><b>Before performing the moves</b><p>'+esc(rotationHint(model.slot))+'</p></div>'+
        '<div class="rc-safety-note">'+(model.protect ?
          'The reference case is engine-verified for a solved cross and other completed F2L pairs.' :
          'Pair-only match: the cross and other F2L slots are not marked as solved, so this sequence may affect other pieces on your cube.')+'</div>'+
        '<a class="btn primary" href="#/learn/case/'+encodeURIComponent(c.id)+'">Study this case</a>'+
      '</div>';
    }
    const pieces = facts.connected ? 'The corner and edge touch with matching colors, so they already form a connected pair.' :
      facts.adjacent ? 'The pieces touch, but the colors on their shared faces do not match.' :
      'The pieces are not adjacent yet.';
    return '<div class="rc-result rc-result-warn">'+
      '<div class="rc-result-eyebrow">PAIR ANALYSIS</div><h2>No exact match found in the 41 standard cases</h2>'+
      '<p>'+esc(pieces)+'</p>'+
      '<div class="rc-result-facts"><span>Corner: '+esc(model.cornerPos)+'</span><span>Edge: '+esc(model.edgePos)+'</span><span>White faces '+facts.whiteDirection+'</span></div>'+
      '<p class="rc-muted">Check the target slot, current positions, and each sticker direction. This input may also describe a recovery situation outside the standard 41-case set.</p>'+
      '<button type="button" class="btn" data-reset-colors>Reset sticker orientation</button>'+
      '</div>';
  }

  function render(host) {
    let model = modelFor('FR');
    let view = null;
    function renderPage() {
      host.innerHTML =
        '<div class="real-f2l-page">'+
          '<a class="back" href="#/practice?stage=f2l">‹ Back to F2L Practice</a>'+
          '<section class="real-f2l-intro"><div class="kicker">F2L · PHYSICAL CUBE WORKFLOW</div><h1 class="page-title">Real Cube Mode</h1>'+
            '<p class="sub">Recreate the corner and edge you see on your physical cube. The trainer will compare their exact positions and sticker orientations with the verified F2L cases.</p></section>'+
          '<div class="rc-instructions"><b>Set your cube orientation first</b><span>Yellow centre on top · White centre on bottom · Green centre facing you · Red centre on the right. Keep this orientation while entering the piece positions.</span></div>'+
          '<div class="rc-layout">'+
            '<section class="rc-preview panel"><div class="rc-panel-heading"><div><div class="kicker">LIVE FOCUS CUBE</div><h2>Your two pieces</h2></div><span class="rc-live-label">Preview</span></div>'+
              '<div id="realCubeHost" class="real-cube-host"><div class="scene"><div class="cube"></div></div></div>'+
              '<div class="rc-legend"><span><i class="rc-dot-corner"></i>Target corner</span><span><i class="rc-dot-edge"></i>Target edge</span><span><i class="rc-dot-slot"></i>Destination slot</span></div>'+
              '<p class="rc-preview-note">Drag to rotate the view. The preview updates as you change positions or sticker colors.</p></section>'+
            '<section class="rc-setup panel"><div class="rc-panel-heading"><div><div class="kicker">PAIR SETUP</div><h2>Enter what you see</h2></div><span class="rc-step-label">01 / 03</span></div>'+
              '<label class="rc-field"><span>Which F2L slot are you inserting into?</span><select id="rcTargetSlot">'+Object.keys(SLOT_NAMES).map(k=>'<option value="'+k+'"'+(model.slot===k?' selected':'')+'>'+SLOT_NAMES[k]+'</option>').join('')+'</select><small id="rcSlotColors">'+esc(slotDescription(model))+'</small></label>'+
              '<div class="rc-piece-input"><div class="rc-piece-heading"><b>Corner piece</b><small>Choose its current location, then its sticker colors by face.</small></div>'+
                '<label class="rc-field"><span>Current position</span><select id="rcCornerPos">'+positionOptions(CORNERS,model.cornerPos)+'</select></label>'+
                '<div id="rcCornerFaces">'+faceControls('corner',CORNERS.find(p=>p.name===model.cornerPos).pos,model.cornerColors,colorList(E.SLOT_DEFS[model.slot].corner))+'</div></div>'+
              '<div class="rc-piece-input"><div class="rc-piece-heading"><b>Edge piece</b><small>Choose its current location, then its sticker colors by face.</small></div>'+
                '<label class="rc-field"><span>Current position</span><select id="rcEdgePos">'+positionOptions(EDGES,model.edgePos)+'</select></label>'+
                '<div id="rcEdgeFaces">'+faceControls('edge',EDGES.find(p=>p.name===model.edgePos).pos,model.edgeColors,colorList(E.SLOT_DEFS[model.slot].edge))+'</div></div>'+
              '<label class="rc-protect-toggle"><input type="checkbox" id="rcProtect"'+(model.protect?' checked':'')+'><span><b>My cross and other F2L slots are solved</b><small>The standard algorithms are verified under this assumption. Uncheck if you only want pair-level recognition.</small></span></label>'+
              '<button class="btn primary rc-identify" type="button" id="rcIdentify">Identify this F2L case</button>'+
              '<p class="rc-form-hint">Each piece must use all its own colors exactly once. For example, the corner has three colors and the edge has two.</p></section>'+
          '</div>'+
          '<section class="rc-results panel" id="rcResults"><div class="rc-panel-heading"><div><div class="kicker">RECOGNITION</div><h2>What is your pair telling you?</h2></div><span class="rc-step-label">03 / 03</span></div>'+
            '<p class="rc-muted">Enter the two positions and sticker directions, then select Identify this F2L case. The result will show the matching standard case or explain why it did not match.</p></section>'+
        '</div>';
      mountView();
      bind();
    }
    function mountView() {
      const hostEl = host.querySelector('#realCubeHost');
      const scene = hostEl.querySelector('.scene');
      const cube = hostEl.querySelector('.cube');
      view = new CubeView(cube,{yaw:-38,drag:scene});
      const d = E.SLOT_DEFS[model.slot];
      view.setDecor({
        mode:'focus',
        cornerIds:new Set(E.cubieSlots(d.corner)),
        edgeIds:new Set(E.cubieSlots(d.edge)),
        slotSlots:new Set(E.cubieSlots(d.corner).concat(E.cubieSlots(d.edge))),
        labels:false,
        slot:true
      });
      view.setState(previewState(model));
    }
    function refreshPreview() {
      if (!view) return;
      view.setState(previewState(model));
      const d = E.SLOT_DEFS[model.slot];
      view.setDecor({
        cornerIds:new Set(E.cubieSlots(d.corner)),
        edgeIds:new Set(E.cubieSlots(d.edge)),
        slotSlots:new Set(E.cubieSlots(d.corner).concat(E.cubieSlots(d.edge))),
        mode:'focus',
        slot:true
      });
      const hint = host.querySelector('.rc-live-label');
      if (hint) hint.textContent = model.cornerPos + ' · ' + model.edgePos;
    }
    function refreshColorControls() {
      const cornerHost = host.querySelector('#rcCornerFaces');
      const edgeHost = host.querySelector('#rcEdgeFaces');
      if (cornerHost) cornerHost.innerHTML = faceControls('corner',CORNERS.find(p=>p.name===model.cornerPos).pos,model.cornerColors,colorList(E.SLOT_DEFS[model.slot].corner));
      if (edgeHost) edgeHost.innerHTML = faceControls('edge',EDGES.find(p=>p.name===model.edgePos).pos,model.edgeColors,colorList(E.SLOT_DEFS[model.slot].edge));
      bindColorControls();
    }
    function identify() {
      const result = host.querySelector('#rcResults');
      result.innerHTML = '<div class="rc-panel-heading"><div><div class="kicker">RECOGNITION</div><h2>What is your pair telling you?</h2></div></div>' + resultHTML(model);
    }
    function bindColorControls() {
      host.querySelectorAll('[data-piece][data-face]').forEach(sel=>{
        sel.addEventListener('change',()=>{
          const map = sel.dataset.piece==='corner' ? model.cornerColors : model.edgeColors;
          map[sel.dataset.face] = Number(sel.value);
          refreshPreview();
        });
      });
    }
    function bind() {
      host.querySelector('.real-f2l-page').addEventListener('click',e=>{
        if (!e.target.closest('[data-reset-colors]')) return;
        model.cornerColors = pieceDefaults(model.slot,true,CORNERS.find(p=>p.name===model.cornerPos).pos);
        model.edgeColors = pieceDefaults(model.slot,false,EDGES.find(p=>p.name===model.edgePos).pos);
        refreshColorControls(); refreshPreview(); identify();
      });
      host.querySelector('#rcTargetSlot').addEventListener('change',e=>{
        model = modelFor(e.target.value);
        renderPage();
      });
      host.querySelector('#rcCornerPos').addEventListener('change',e=>{
        model.cornerPos = e.target.value;
        model.cornerColors = pieceDefaults(model.slot,true,CORNERS.find(p=>p.name===model.cornerPos).pos);
        refreshColorControls(); refreshPreview();
      });
      host.querySelector('#rcEdgePos').addEventListener('change',e=>{
        model.edgePos = e.target.value;
        model.edgeColors = pieceDefaults(model.slot,false,EDGES.find(p=>p.name===model.edgePos).pos);
        refreshColorControls(); refreshPreview();
      });
      host.querySelector('#rcProtect').addEventListener('change',e=>{model.protect=e.target.checked;});
      host.querySelector('#rcIdentify').addEventListener('click',identify);
      host.querySelector('[data-reset-colors]')?.addEventListener('click',()=>{
        model.cornerColors = pieceDefaults(model.slot,true,CORNERS.find(p=>p.name===model.cornerPos).pos);
        model.edgeColors = pieceDefaults(model.slot,false,EDGES.find(p=>p.name===model.edgePos).pos);
        refreshColorControls(); refreshPreview(); identify();
      });
      bindColorControls();
    }
    renderPage();
  }
  window.RealF2L = {render, caseCount:CORE_CASES.length, signatureSelfTest:SIGNATURE_SELF_TEST};
})();