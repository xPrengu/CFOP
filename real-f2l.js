/* Real Cube F2L: a blank focus cube with tap-to-mark pair stickers. */
(() => {
  const E = Engine;
  const L = Logic;
  const FACE_VECS = {
    U:[0,1,0], D:[0,-1,0], R:[1,0,0],
    L:[-1,0,0], F:[0,0,1], B:[0,0,-1]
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
  const SLOT_ROTATIONS = {FR:0,FL:1,BR:3,BL:2};
  const SLOT_NAMES = {FR:'Front right',FL:'Front left',BR:'Back right',BL:'Back left'};
  const CORE_CASES = L.coreCases().filter(c => c.verified && c.slot === 'FR');
  const CASE_INDEX = new Map();
  const COLORS = {white:'#f7f9fc',a:'#52c8e8',b:'#f0a35b'};

  function vecKey(v) { return v.join(','); }
  function faceOfNormal(v) {
    for (const face of FACE_ORDER) if (vecKey(FACE_VECS[face]) === vecKey(v)) return face;
    return '';
  }
  function rotateY(v,q) {
    let p = v.slice();
    for (let i=0;i<(q%4+4)%4;i++) p = [p[2],p[1],-p[0]];
    return p;
  }
  function rotateColor(color,q) {
    const target = rotateY(E.FACE_NORMALS[color],q);
    return E.FACE_NORMALS.findIndex(n => vecKey(n) === vecKey(target));
  }
  function faceList(pos) {
    return FACE_ORDER.split('').filter(face => {
      const n = FACE_VECS[face];
      return pos[0]*n[0]+pos[1]*n[1]+pos[2]*n[2] === 1;
    });
  }
  function colorList(homePos) {
    return E.cubieSlots(homePos).map(id => E.colorOfId(id)).sort((a,b)=>a-b);
  }
  function pairColorIds(slot) {
    const corner = colorList(E.SLOT_DEFS[slot].corner);
    const edge = colorList(E.SLOT_DEFS[slot].edge);
    const pair = corner.filter(c=>c!==3);
    if (pair.length!==2 || !pair.every(c=>edge.includes(c))) {
      throw new Error('The selected F2L slot does not contain a matching corner-edge color pair.');
    }
    return pair;
  }
  function position(list,name) { return list.find(p=>p.name===name); }
  function esc(value) {
    return String(value).replace(/[&<>"]/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[ch]));
  }
  function caseSignature(c) {
    const d = E.SLOT_DEFS[c.slot];
    const corner = E.locate(c.start,d.corner);
    const edge = E.locate(c.start,d.edge);
    const map = piece => {
      const colors = {};
      piece.stickers.forEach(s => {
        const face = faceOfNormal(s.normal);
        if (face) colors[face] = s.color;
      });
      return {pos:piece.pos,colors};
    };
    const a=map(corner),b=map(edge);
    return signature(a.pos,a.colors,0)+'|'+signature(b.pos,b.colors,0);
  }
  function signature(pos,colors,q) {
    const normalizedPos=rotateY(pos,q), normalizedColors={};
    Object.keys(colors).forEach(face=>{
      const targetFace=faceOfNormal(rotateY(FACE_VECS[face],q));
      normalizedColors[targetFace]=rotateColor(colors[face],q);
    });
    return vecKey(normalizedPos)+':'+Object.keys(normalizedColors).sort().map(f=>f+'='+normalizedColors[f]).join(',');
  }
  CORE_CASES.forEach(c=>{
    const sig=caseSignature(c);
    if(!CASE_INDEX.has(sig))CASE_INDEX.set(sig,[]);
    CASE_INDEX.get(sig).push(c);
  });

  function markerAssignments(model) {
    const cornerFaces=faceList(position(CORNERS,model.cornerPos).pos);
    const edgeFaces=faceList(position(EDGES,model.edgePos).pos);
    const white=cornerFaces.includes(model.whiteFace)?model.whiteFace:cornerFaces[0];
    const cornerA=cornerFaces.includes(model.cornerAFace)&&model.cornerAFace!==white
      ?model.cornerAFace:cornerFaces.find(f=>f!==white);
    const cornerB=cornerFaces.find(f=>f!==white&&f!==cornerA);
    const edgeA=edgeFaces.includes(model.edgeAFace)?model.edgeAFace:edgeFaces[0];
    const edgeB=edgeFaces.find(f=>f!==edgeA);
    return {
      corner:Object.fromEntries([[white,'W'],[cornerA,'A'],[cornerB,'B']]),
      edge:Object.fromEntries([[edgeA,'A'],[edgeB,'B']])
    };
  }
  function signatureColors(markers,pair,swap) {
    const a=swap?pair[1]:pair[0], b=swap?pair[0]:pair[1], out={};
    Object.keys(markers).forEach(face=>{
      out[face]=markers[face]==='W'?3:markers[face]==='A'?a:b;
    });
    return out;
  }
  function findMatch(model) {
    const q=SLOT_ROTATIONS[model.slot]||0;
    const cornerPos=position(CORNERS,model.cornerPos).pos;
    const edgePos=position(EDGES,model.edgePos).pos;
    const markers=markerAssignments(model), pair=pairColorIds(model.slot);
    for(const swap of [false,true]){
      const c=signature(cornerPos,signatureColors(markers.corner,pair,swap),q);
      const e=signature(edgePos,signatureColors(markers.edge,pair,swap),q);
      const matches=CASE_INDEX.get(c+'|'+e);
      if(matches&&matches.length)return {case:matches[0],swap};
    }
    return null;
  }
  function pairFacts(model) {
    const cp=position(CORNERS,model.cornerPos).pos;
    const ep=position(EDGES,model.edgePos).pos;
    const diff=cp.map((v,i)=>Math.abs(v-ep[i]));
    const shared=FACE_ORDER.split('').filter(face=>{
      const n=FACE_VECS[face];
      return cp[0]*n[0]+cp[1]*n[1]+cp[2]*n[2]===1 &&
        ep[0]*n[0]+ep[1]*n[1]+ep[2]*n[2]===1;
    });
    const adjacent=diff.filter(v=>v!==0).length===1&&diff.reduce((a,b)=>a+b,0)===1;
    const markers=markerAssignments(model);
    const connected=adjacent&&shared.length===2&&shared.every(f=>markers.corner[f]===markers.edge[f]);
    const whiteFace=model.whiteFace||faceList(cp)[0];
    return {
      adjacent,connected,shared,
      whiteDirection:whiteFace==='U'?'up':whiteFace==='D'?'down':'side',
      bothTop:cp[1]===1&&ep[1]===1
    };
  }
  function markerColorMap(slot) {
    const pair=pairColorIds(slot), cornerIds=E.cubieSlots(E.SLOT_DEFS[slot].corner), edgeIds=E.cubieSlots(E.SLOT_DEFS[slot].edge);
    const out={};
    cornerIds.concat(edgeIds).forEach(id=>{
      const color=E.colorOfId(id);
      out[id]=color===3?COLORS.white:color===pair[0]?'var(--rc-a)':'var(--rc-b)';
    });
    return out;
  }
  function previewState(model) {
    const pair=pairColorIds(model.slot), d=E.SLOT_DEFS[model.slot];
    const cornerIds=E.cubieSlots(d.corner), edgeIds=E.cubieSlots(d.edge);
    const markers=markerAssignments(model), usedSlots=new Set(), stickerToSlot=new Map();
    const cornerPos=position(CORNERS,model.cornerPos).pos, edgePos=position(EDGES,model.edgePos).pos;
    const cornerByColor=new Map([[3,cornerIds.find(id=>E.colorOfId(id)===3)],[pair[0],cornerIds.find(id=>E.colorOfId(id)===pair[0])],[pair[1],cornerIds.find(id=>E.colorOfId(id)===pair[1])]]);
    const edgeByColor=new Map([[pair[0],edgeIds.find(id=>E.colorOfId(id)===pair[0])],[pair[1],edgeIds.find(id=>E.colorOfId(id)===pair[1])]]);
    function place(pos,faceMarkers,idsByMarker) {
      Object.keys(faceMarkers).forEach(face=>{
        const marker=faceMarkers[face];
        const id=idsByMarker.get(marker==='W'?3:marker==='A'?pair[0]:pair[1]);
        const slot=E.slotAt(pos,FACE_VECS[face]);
        stickerToSlot.set(id,slot);usedSlots.add(slot);
      });
    }
    place(cornerPos,markers.corner,cornerByColor);
    place(edgePos,markers.edge,edgeByColor);
    const state=new Array(54);
    stickerToSlot.forEach((slot,id)=>{state[slot]=id;});
    const selected=new Set(cornerIds.concat(edgeIds));
    const remainingIds=Array.from({length:54},(_,i)=>i).filter(id=>!selected.has(id));
    const remainingSlots=Array.from({length:54},(_,i)=>i).filter(slot=>!usedSlots.has(slot));
    remainingSlots.forEach((slot,i)=>{state[slot]=remainingIds[i];});
    return state;
  }

  function sampleModelForCase(c,slot) {
    const q=SLOT_ROTATIONS[slot]||0, inverse=(4-q)%4;
    const d=E.SLOT_DEFS.FR;
    const corner=E.locate(c.start,d.corner), edge=E.locate(c.start,d.edge);
    function transform(piece) {
      const colors={};
      piece.stickers.forEach(s=>{
        const face=faceOfNormal(s.normal);
        const rotatedFace=faceOfNormal(rotateY(FACE_VECS[face],inverse));
        colors[rotatedFace]=rotateColor(s.color,inverse);
      });
      return {pos:rotateY(piece.pos,inverse),colors};
    }
    const cp=transform(corner),ep=transform(edge),pair=pairColorIds(slot);
    const markerFace=(colors,marker)=>{
      return Object.keys(colors).find(face=>{
        const color=colors[face];
        return marker==='W'?color===3:marker==='A'?color===pair[0]:color===pair[1];
      });
    };
    return {
      slot,
      cornerPos:E.pieceName(cp.pos),
      edgePos:E.pieceName(ep.pos),
      whiteFace:markerFace(cp.colors,'W'),
      cornerAFace:markerFace(cp.colors,'A'),
      edgeAFace:markerFace(ep.colors,'A')
    };
  }
  function runSignatureSelfTest() {
    const failures=[];
    Object.keys(SLOT_ROTATIONS).forEach(slot=>{
      const q=SLOT_ROTATIONS[slot];
      if(vecKey(rotateY(E.SLOT_DEFS[slot].corner,q))!==vecKey(E.SLOT_DEFS.FR.corner)||
         vecKey(rotateY(E.SLOT_DEFS[slot].edge,q))!==vecKey(E.SLOT_DEFS.FR.edge)){
        failures.push(slot+': target slot normalization failed');
      }
      CORE_CASES.forEach(c=>{
        const sample=sampleModelForCase(c,slot),match=findMatch(sample);
        if(!match||match.case.id!==c.id)failures.push(slot+'/'+c.id+': pair recognition mismatch');
      });
    });
    return {cases:CORE_CASES.length,slots:Object.keys(SLOT_ROTATIONS).length,failures};
  }
  const SIGNATURE_SELF_TEST=runSignatureSelfTest();
  if(SIGNATURE_SELF_TEST.failures.length)console.warn('Real Cube F2L self-test failed:',SIGNATURE_SELF_TEST.failures);

  function positionOptions(list,value) {
    return list.map(p=>'<option value="'+p.name+'"'+(p.name===value?' selected':'')+'>'+p.name+'</option>').join('');
  }
  function modelFor(slot) {
    return {slot:slot||'FR',cornerPos:'UFR',edgePos:'UF',whiteFace:null,cornerAFace:null,edgeAFace:null};
  }
  function progressStep(model) {
    if(!model.whiteFace)return 0;
    if(!model.cornerAFace)return 1;
    if(!model.edgeAFace)return 2;
    return 3;
  }
  function resultHTML(model) {
    const match=findMatch(model),facts=pairFacts(model);
    if(match){
      const c=match.case,alternatives=(c.algs||[]).filter(a=>!a.ref&&a.moves&&a.moves.length);
      return '<div class="rc-result rc-result-good">'+
        '<div class="rc-result-eyebrow">MATCH FOUND</div>'+
        '<div class="rc-result-head"><div><div class="rc-case-id">'+esc(c.classId||c.id)+'</div><h2>'+esc(c.name)+'</h2></div><span class="rc-match-count">41 standard cases</span></div>'+
        '<div class="rc-result-facts"><span>'+(facts.connected?'Pair already connected':'Pair not connected')+'</span><span>White faces '+facts.whiteDirection+'</span><span>'+(facts.bothTop?'Both on top':'One or both below top')+'</span></div>'+
        '<div class="rc-algorithm-block"><small>REFERENCE SOLUTION</small><div class="rc-alg">'+esc(c.alg.join(' '))+'</div></div>'+
        (alternatives.length?'<div class="rc-alternatives"><b>Verified alternatives</b>'+alternatives.map(a=>'<div><span>'+esc(a.moves.join(' '))+'</span><small>'+esc(a.name||'Alternative')+'</small></div>').join('')+'</div>':'')+
        '<div class="rc-safety-note">This is a pair-level match. The reference F2L solution assumes the cross and any other completed slots are preserved. Check the rest of your physical cube before executing it.</div>'+
        '<a class="btn primary" href="#/learn/case/'+encodeURIComponent(c.id)+'">Study this case</a>'+
      '</div>';
    }
    const relationship=facts.connected
      ?'The two pieces touch with matching pair colors.'
      :facts.adjacent?'The pieces touch, but their matching colors are not aligned.':'The pieces are not adjacent.';
    return '<div class="rc-result rc-result-warn">'+
      '<div class="rc-result-eyebrow">PAIR ANALYSIS</div><h2>No exact match found</h2>'+
      '<p>'+esc(relationship)+'</p>'+
      '<div class="rc-result-facts"><span>Corner '+esc(model.cornerPos)+'</span><span>Edge '+esc(model.edgePos)+'</span><span>White faces '+facts.whiteDirection+'</span></div>'+
      '<p class="rc-muted">Check that A marks the same real color on both pieces. You can reset the three taps and try again.</p>'+
    '</div>';
  }

  function render(host) {
    let model=modelFor('FR'),view=null,alive=true;
    host.innerHTML=
      '<div class="rc-fs-page">'+
        '<div id="fsTop" class="rc-fs-top">'+
          '<button class="rc-exit" id="rcExit" type="button" aria-label="Exit Real Cube Mode">← <span>Exit</span></button>'+
          '<div class="rc-fs-heading"><div class="kicker">F2L · PHYSICAL CUBE</div><h1>Real Cube</h1></div>'+
          '<div class="rc-fs-status">PAIR RECOGNITION</div>'+
        '</div>'+
        '<div class="trainer rc-fs-trainer">'+
          '<section class="rc-fs-cube-panel">'+
            '<div class="rc-cube-heading"><div><div class="kicker">BLANK FOCUS CUBE</div><h2>Recreate your pair</h2></div><span>Drag to rotate</span></div>'+
            '<div id="realCubeHost" class="rc-fs-cube-host"><div class="scene"><div class="cube"></div></div></div>'+
            '<div class="rc-color-legend"><span><i class="rc-swatch rc-white"></i><b>White</b><small>corner sticker</small></span><span><i class="rc-swatch rc-a"></i><b>A</b><small>matching side color</small></span><span><i class="rc-swatch rc-b"></i><b>B</b><small>other side color</small></span></div>'+
          '</section>'+
          '<aside class="rc-fs-controls">'+
            '<div class="rc-controls-heading"><div class="kicker">PAIR SETUP</div><h2>Where are your pieces?</h2><p>Only the two target pieces are shown. The rest of the cube stays blank.</p></div>'+
            '<label class="rc-field"><span>Target F2L slot</span><select id="rcTargetSlot">'+Object.keys(SLOT_NAMES).map(k=>'<option value="'+k+'"'+(model.slot===k?' selected':'')+'>'+SLOT_NAMES[k]+'</option>').join('')+'</select></label>'+
            '<div class="rc-position-grid">'+
              '<label class="rc-field"><span>Corner position</span><select id="rcCornerPos">'+positionOptions(CORNERS,model.cornerPos)+'</select></label>'+
              '<label class="rc-field"><span>Edge position</span><select id="rcEdgePos">'+positionOptions(EDGES,model.edgePos)+'</select></label>'+
            '</div>'+
            '<section class="rc-tap-guide">'+
              '<div class="rc-guide-head"><div><div class="kicker">3 QUICK TAPS</div><h3 id="rcStepTitle">Tap the white sticker</h3></div><span id="rcStepCount">1 / 3</span></div>'+
              '<p id="rcStepCopy">On the corner piece, tap the face where the white sticker is on your real cube.</p>'+
              '<div class="rc-step-list" id="rcStepList">'+
                '<span class="on"><i>1</i><b>White</b></span><span><i>2</i><b>Corner A</b></span><span><i>3</i><b>Edge A</b></span>'+
              '</div>'+
              '<p class="rc-guide-note">A and B are temporary labels. When asked for A on the edge, tap the sticker that has the same real color as the corner sticker you marked A.</p>'+
            '</section>'+
            '<div class="rc-control-actions"><button type="button" class="btn" id="rcReset">Reset taps</button></div>'+
            '<section class="rc-results" id="rcResults"><div class="rc-results-empty"><div class="kicker">RECOGNITION</div><h3>Your F2L case will appear here</h3><p>Choose the target slot and piece positions, then make the three taps on the cube.</p></div></section>'+
          '</aside>'+
        '</div>'+
      '</div>';
    const cubeHost=host.querySelector('#realCubeHost'),scene=cubeHost.querySelector('.scene'),cube=cubeHost.querySelector('.cube');
    const slotEl=host.querySelector('#rcTargetSlot'),cornerEl=host.querySelector('#rcCornerPos'),edgeEl=host.querySelector('#rcEdgePos');
    view=new CubeView(cube,{yaw:-38,drag:scene});
    view.setOrient('right');

    function resetTaps(){
      model.whiteFace=null;model.cornerAFace=null;model.edgeAFace=null;
      update();
    }
    function currentStageText(){
      const step=progressStep(model);
      const text=[
        ['Tap the white sticker','On the corner piece, tap the face where the white sticker is on your real cube.'],
        ['Choose color A on the corner','Tap either non-white sticker on the corner. That real color becomes A.'],
        ['Find the same color on the edge','On the edge piece, tap the sticker with the same real color you just marked A.'],
        ['Pair entered','The trainer has matched your pair against the verified F2L case set.']
      ][step];
      const title=host.querySelector('#rcStepTitle'),copy=host.querySelector('#rcStepCopy'),count=host.querySelector('#rcStepCount'),list=host.querySelector('#rcStepList');
      if(title)title.textContent=text[0];
      if(copy)copy.textContent=text[1];
      if(count)count.textContent=step===3?'Complete':'Step '+(step+1)+' / 3';
      if(list)list.innerHTML=['White','Corner A','Edge A'].map((name,i)=>{
        const done=i<step,active=i===step;
        return '<span class="'+(done?'done ':active?'on':'')+'"><i>'+(done?'✓':i+1)+'</i><b>'+name+'</b></span>';
      }).join('');
    }
    function customColorMap(){return markerColorMap(model.slot);}
    function decorateCube(){
      const d=E.SLOT_DEFS[model.slot],cornerIds=new Set(E.cubieSlots(d.corner)),edgeIds=new Set(E.cubieSlots(d.edge));
      view.setDecor({mode:'focus',blank:true,corner:true,edge:true,slot:false,labels:false,cornerIds,edgeIds,slotSlots:new Set(),colorMap:customColorMap()});
      view.stick.forEach((el,i)=>{
        const id=view.state[i],pair=cornerIds.has(id)||edgeIds.has(id);
        el.classList.toggle('rc-tap-target',pair);
        el.title=pair?'Tap to mark the sticker':'';
        el.setAttribute('aria-label',pair?'Selectable pair sticker':'Blank cube sticker');
      });
    }
    function updateCube(){
      view.setState(previewState(model));
      decorateCube();
    }
    function updateResult(){
      const results=host.querySelector('#rcResults');
      if(progressStep(model)!==3){
        results.innerHTML='<div class="rc-results-empty"><div class="kicker">RECOGNITION</div><h3>Your F2L case will appear here</h3><p>Complete the three sticker taps to identify the matching case.</p></div>';
        return;
      }
      results.innerHTML=resultHTML(model);
    }
    function update(){
      if(!alive)return;
      updateCube();
      currentStageText();
      updateResult();
    }
    function onStickerClick(index,event){
      if(!alive)return;
      const id=view.state[index],face=faceOfNormal(E.SLOTS[index].normal);
      const d=E.SLOT_DEFS[model.slot],cornerIds=E.cubieSlots(d.corner),edgeIds=E.cubieSlots(d.edge);
      if(cornerIds.includes(id)){
        if(!model.whiteFace){model.whiteFace=face;update();}
        else if(!model.cornerAFace&&face!==model.whiteFace){model.cornerAFace=face;update();}
      }else if(edgeIds.includes(id)&&model.whiteFace&&model.cornerAFace&&!model.edgeAFace){
        model.edgeAFace=face;update();
      }
      if(event){event.preventDefault();event.stopPropagation();}
    }
    view.stick.forEach((el,index)=>{
      el.addEventListener('pointerdown',event=>{
        const id=view.state[index],d=E.SLOT_DEFS[model.slot];
        if(E.cubieSlots(d.corner).includes(id)||E.cubieSlots(d.edge).includes(id))event.stopPropagation();
      });
      el.addEventListener('click',event=>onStickerClick(index,event));
    });

    slotEl.addEventListener('change',event=>{
      model=modelFor(event.target.value);
      cornerEl.value=model.cornerPos;edgeEl.value=model.edgePos;
      update();
    });
    cornerEl.addEventListener('change',event=>{model.cornerPos=event.target.value;resetTaps();});
    edgeEl.addEventListener('change',event=>{model.edgePos=event.target.value;resetTaps();});
    host.querySelector('#rcReset').addEventListener('click',resetTaps);
    host.querySelector('#rcExit').addEventListener('click',()=>{location.hash='#/home';});

    update();
    return ()=>{
      alive=false;
      if(view&&view.root)view.root.innerHTML='';
    };
  }

  window.RealF2L={render,caseCount:CORE_CASES.length,signatureSelfTest:SIGNATURE_SELF_TEST};
})();