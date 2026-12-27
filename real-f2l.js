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
  const PHYSICAL_SLOTS = Object.keys(SLOT_NAMES);
  const FRONT_ROTATIONS = {F:0,R:1,B:2,L:3};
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
  function physicalSlotToCanonical(slot,q) {
    const target=rotateY(E.SLOT_DEFS[slot].corner,q);
    return Object.keys(E.SLOT_DEFS).find(key=>vecKey(E.SLOT_DEFS[key].corner)===vecKey(target));
  }
  function expectedRightFace(q) { return faceOfNormal(rotateY(FACE_VECS.R,q)); }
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
    const preferred=SLOT_NAMES[model.slot]?model.slot:null;
    const candidates=preferred
      ?[preferred,...Object.keys(SLOT_NAMES).filter(slot=>slot!==preferred)]
      :Object.keys(SLOT_NAMES);
    const cornerPos=position(CORNERS,model.cornerPos).pos;
    const edgePos=position(EDGES,model.edgePos).pos;
    const markers=markerAssignments(model);
    for(const slot of candidates){
      const q=SLOT_ROTATIONS[slot]||0;
      const pair=pairColorIds(slot);
      for(const swap of [false,true]){
        const c=signature(cornerPos,signatureColors(markers.corner,pair,swap),q);
        const e=signature(edgePos,signatureColors(markers.edge,pair,swap),q);
        const matches=CASE_INDEX.get(c+'|'+e);
        if(matches&&matches.length)return {case:matches[0],swap,slot,q,inferred:slot!==preferred};
      }
    }
    return null;
  }
  function algorithmForSlot(algorithm,slot) {
    const q=(4-(SLOT_ROTATIONS[slot]||0))%4;
    const axes={x:[1,0,0],y:[0,1,0],z:[0,0,1]};
    return algorithm.map(move=>{
      const base=move[0],suffix=move.slice(1);
      if(FACE_VECS[base]){
        return faceOfNormal(rotateY(FACE_VECS[base],q))+suffix;
      }
      if(axes[base]){
        const rotated=rotateY(axes[base],q);
        const axisIndex=rotated.findIndex(v=>v!==0);
        const axis='xyz'[axisIndex];
        if(rotated[axisIndex]>0)return axis+suffix;
        const inverseSuffix=suffix==="'"?'':suffix===''?"'":suffix;
        return axis+inverseSuffix;
      }
      return move;
    });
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
  function diagnosticDetails(model) {
    const markers=markerAssignments(model);
    const expected=pairColorIds(model.slot).map(id=>E.COLOR_NAMES[id]);
    const facts=pairFacts(model);
    return {
      expected,
      facts,
      cornerPos:model.cornerPos,
      edgePos:model.edgePos,
      whiteFace:model.whiteFace,
      cornerAFace:Object.keys(markers.corner).find(face=>markers.corner[face]==='A'),
      edgeAFace:Object.keys(markers.edge).find(face=>markers.edge[face]==='A')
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

  function runOrientationSelfTest(){
    const failures=[];
    const expected=[
      {front:'F',right:'R',q:0,canonical:'FR'},
      {front:'R',right:'B',q:1,canonical:'BR'},
      {front:'B',right:'L',q:2,canonical:'BL'},
      {front:'L',right:'F',q:3,canonical:'FL'}
    ];
    expected.forEach(test=>{
      if(FRONT_ROTATIONS[test.front]!==test.q)failures.push(test.front+': front-center rotation mismatch');
      if(expectedRightFace(test.q)!==test.right)failures.push(test.front+': right-center adjacency mismatch');
      if(physicalSlotToCanonical('FR',test.q)!==test.canonical)failures.push(test.front+': physical FR slot mapping mismatch');
      PHYSICAL_SLOTS.forEach(physicalSlot=>{
        const canonical=physicalSlotToCanonical(physicalSlot,test.q);
        const expectedCanonicalCorner=rotateY(E.SLOT_DEFS[physicalSlot].corner,test.q);
        const normalizeQ=SLOT_ROTATIONS[canonical];
        if(vecKey(E.SLOT_DEFS[canonical].corner)!==vecKey(expectedCanonicalCorner)){
          failures.push(test.front+'/'+physicalSlot+': physical slot did not map to its canonical location');
        }
        const normalizedCorner=rotateY(E.SLOT_DEFS[canonical].corner,normalizeQ);
        const normalizedEdge=rotateY(E.SLOT_DEFS[canonical].edge,normalizeQ);
        if(vecKey(normalizedCorner)!==vecKey(E.SLOT_DEFS.FR.corner)||
           vecKey(normalizedEdge)!==vecKey(E.SLOT_DEFS.FR.edge)){
          failures.push(test.front+'/'+physicalSlot+': canonical slot did not normalize to reference FR');
        }
        const mapped=pairColorIds(canonical).map(color=>rotateColor(color,normalizeQ)).sort((a,b)=>a-b);
        const base=pairColorIds('FR').sort((a,b)=>a-b);
        if(mapped.join(',')!==base.join(',')){
          failures.push(test.front+'/'+physicalSlot+': center color pair normalization mismatch');
        }
      });
    });
    return {orientations:expected.length,slotMappings:expected.length*PHYSICAL_SLOTS.length,failures};
  }
  const ORIENTATION_SELF_TEST=runOrientationSelfTest();

  if(ORIENTATION_SELF_TEST.failures.length)console.warn('Real Cube center orientation self-test failed:',ORIENTATION_SELF_TEST.failures);

  function runPlaybackSelfTest(){
    const failures=[];
    Object.keys(SLOT_ROTATIONS).forEach(slot=>{
      CORE_CASES.forEach(c=>{
        try{
          const sample=sampleModelForCase(c,slot);
          const match=findMatch(sample);
          if(!match||match.case.id!==c.id){
            failures.push(slot+'/'+c.id+': algorithm playback could not identify its reference case');
            return;
          }
          const initial=previewState({...sample,slot:match.slot});
          const moves=algorithmForSlot(match.case.alg,match.slot);
          const result=E.applySeq(initial,moves);
          const facts=E.facts(result,match.slot);
          if(!facts.inSlotSolved)failures.push(slot+'/'+c.id+': transformed algorithm did not solve the target pair');
        }catch(error){
          failures.push(slot+'/'+c.id+': '+error.message);
        }
      });
    });
    return {cases:CORE_CASES.length,slots:Object.keys(SLOT_ROTATIONS).length,checks:CORE_CASES.length*Object.keys(SLOT_ROTATIONS).length,failures};
  }
  function runSlotInferenceSelfTest(){
    const failures=[];
    const slots=Object.keys(SLOT_ROTATIONS);
    CORE_CASES.forEach(c=>{
      slots.forEach(actualSlot=>{
        const sample=sampleModelForCase(c,actualSlot);
        slots.filter(wrongSlot=>wrongSlot!==actualSlot).forEach(wrongSlot=>{
          const match=findMatch({...sample,slot:wrongSlot});
          if(!match||match.case.id!==c.id||match.slot!==actualSlot){
            failures.push(c.id+'/'+actualSlot+' from '+wrongSlot+': target slot was not inferred');
          }
        });
      });
    });
    return {cases:CORE_CASES.length,checks:CORE_CASES.length*slots.length*(slots.length-1),failures};
  }
  const SLOT_INFERENCE_SELF_TEST=runSlotInferenceSelfTest();
  if(SLOT_INFERENCE_SELF_TEST.failures.length)console.warn('Real Cube target-slot inference self-test failed:',SLOT_INFERENCE_SELF_TEST.failures);

  const PLAYBACK_SELF_TEST=runPlaybackSelfTest();
  if(PLAYBACK_SELF_TEST.failures.length)console.warn('Real Cube algorithm playback self-test failed:',PLAYBACK_SELF_TEST.failures);

  function positionOptions(list,value) {
    return list.map(p=>'<option value="'+p.name+'"'+(p.name===value?' selected':'')+'>'+p.name+'</option>').join('');
  }
  function modelFor(physicalSlot,orientationQ,frontCenterFace,rightCenterFace) {
    const physical=physicalSlot||'FR',q=Number.isInteger(orientationQ)?orientationQ:null;
    return {
      physicalSlot:physical,slot:q===null?physical:physicalSlotToCanonical(physical,q),
      orientationQ:q,frontCenterFace:frontCenterFace||null,rightCenterFace:rightCenterFace||null,
      cornerPos:null,edgePos:null,whiteFace:null,cornerAFace:null,edgeAFace:null
    };
  }
  function progressStep(model) {
    if(!model.frontCenterFace)return 0;
    if(!model.rightCenterFace)return 1;
    if(!model.cornerPos)return 2;
    if(!model.edgePos)return 3;
    if(!model.whiteFace)return 4;
    if(!model.cornerAFace)return 5;
    if(!model.edgeAFace)return 6;
    return 7;
  }
  function resultHTML(model) {
    const match=findMatch(model),facts=pairFacts(model);
    const frontColor=E.COLOR_NAMES[E.FACE_LETTERS.indexOf(model.frontCenterFace)];
    const rightColor=E.COLOR_NAMES[E.FACE_LETTERS.indexOf(model.rightCenterFace)];
    const centerSummary='<div class="rc-result-facts"><span>Front: '+esc(frontColor)+'</span><span>Right: '+esc(rightColor)+'</span></div>';
    if(!match){
      const debug=diagnosticDetails(model);
      return '<div class="ov rc-result rc-result-warn">'+
        '<div class="rc-result-eyebrow">PAIR NOT RECOGNIZED</div>'+
        '<b>This input does not match a verified F2L case</b>'+centerSummary+
        '<div class="rc-diagnostics">'+
          '<div><span>Expected pair</span><b>'+debug.expected.map(esc).join(' + ')+'</b></div>'+
          '<div><span>Corner / edge</span><b>'+esc(debug.cornerPos)+' / '+esc(debug.edgePos)+'</b></div>'+
          '<div><span>White / A on corner</span><b>'+esc(debug.whiteFace||'—')+' / '+esc(debug.cornerAFace||'—')+'</b></div>'+
          '<div><span>A on edge</span><b>'+esc(debug.edgeAFace||'—')+'</b></div>'+
        '</div>'+
        '<span>Check that the corner and edge belong to the same target pair, that White is marked on the corner, and that A marks the same real color on both pieces. The matcher also checked the other three center-pair combinations.</span>'+
        '<button class="btn ghost" type="button" data-action="restart">Start over</button>'+
      '</div>';
    }
    const c=match.case;
    const pair=pairColorIds(match.slot).map(id=>E.COLOR_NAMES[id]);
    const inferred=match.inferred
      ?'<div class="rc-inferred">Detected '+pair.map(esc).join(' + ')+' pair. This differs from the selected slot, so the trainer corrected the target automatically.</div>'
      :'';
    return '<div class="ov rc-result rc-result-good">'+
      '<div class="rc-result-eyebrow">MATCH FOUND · '+esc(c.classId||c.id)+'</div>'+
      '<b class="rc-result-name">'+esc(c.name)+'</b>'+centerSummary+inferred+
      '<div class="rc-result-facts"><span>Pair: '+pair.map(esc).join(' + ')+'</span><span>'+(facts.connected?'Already connected':'Not connected')+'</span><span>White faces '+facts.whiteDirection+'</span></div>'+
      '<div class="rc-algorithm-block"><small>REFERENCE SOLUTION</small><div class="rc-alg">'+esc(c.alg.join(' '))+'</div></div>'+
      '<button class="btn primary" type="button" data-action="playback">Perform algorithm on my cube</button>'+
      '<a class="btn ghost" href="#/learn/case/'+encodeURIComponent(c.id)+'">Study this lesson</a>'+
      '<small class="rc-result-note">The virtual cube will demonstrate the turns in your center orientation. Follow the same turns on your physical cube.</small>'+
    '</div>';
  }

  function render(host) {
    if(!document.getElementById('realCubeTapStyles')) {
      const link=document.createElement('link');
      link.id='realCubeTapStyles';
      link.rel='stylesheet';
      link.href='./real-cube.css?v=center-orientation-blue-front-green-back-20261227';
      document.head.appendChild(link);
    }
    let model=modelFor('FR'),view=null,alive=true,history=[],notice='',dragStart=null,dragged=false,pressedIndex=null,cameraFrontFace='F',playback=null,playbackTimer=null,playbackBusy=false,playbackSpeed=420;
    const slotKeys=Object.keys(SLOT_NAMES);
    const stepCopy=[
      ['Choose your FRONT center','Keep yellow on top. Rotate the virtual cube and tap the center color facing you on your real cube.'],
      ['Choose your RIGHT center','Tap the center color on the right side of your real cube. The trainer checks that the centers are adjacent.'],
      ['Tap a corner piece','Select the location of the corner in your real cube.'],
      ['Tap an edge piece','Select the location of its matching edge in your real cube.'],
      ['Tap the white sticker','Rotate the cube to expose the white sticker on that corner.'],
      ['Mark color A on the corner','Tap either non-white sticker on the selected corner.'],
      ['Find A on the edge','Tap the edge sticker with the same real color.'],
      ['Pair identified','The matching F2L case is ready.']
    ];

    host.innerHTML=
      '<div id="fsTop" class="cross-fs-top rc-fs-top"></div>'+
      '<div class="trainer rc-trainer">'+
        '<div class="cubepanel rc-cubepanel">'+
          '<div class="cwrap">'+
            '<div id="cubeHost"><div class="scene rc-cube-scene"><div class="cube"></div></div></div>'+
            '<div class="lg rc-cube-legend"><span><i class="a"></i>SELECT PIECES</span><span><i class="b"></i>MARK WHITE / A / B</span></div>'+
          '</div>'+
        '</div>'+
        '<div id="side"></div><div id="fsTools" class="rc-tools"></div>'+
        '<div id="fsOv" class="rc-overlays"></div><div id="fsMenu" hidden></div>'+
      '</div>';

    const scene=host.querySelector('.rc-cube-scene');
    const cube=host.querySelector('#cubeHost .cube');
    const tools=host.querySelector('#fsTools');
    const overlay=host.querySelector('#fsOv');
    const top=host.querySelector('#fsTop');
    view=new CubeView(cube,{yaw:-38,drag:scene});
    view.setYaw(-38,-28);
    cameraFrontFace='F';
    view.turnOn=false;
    view.locked=false;
    view.frontMode=false;
    view.refFace='F';

    top.innerHTML=
      '<div class="cross-fs-head rc-real-head">'+
        '<button class="fsback" id="rcExit" type="button" aria-label="Exit Real Cube">‹</button>'+
        '<div class="cross-fs-title"><b>REAL CUBE · F2L</b><small>Match your center colors, then tap the pair</small></div>'+
        '<div class="cross-fs-metrics"><div><b id="rcProgress">0/7</b><small>INPUTS</small></div></div>'+
      '</div>';
    top.querySelector('#rcExit').addEventListener('click',()=>{location.hash='#/home';});

    function selectedPosition(name,list){
      const p=position(list,name);
      return p?p.pos:null;
    }
    function currentColorMap(){
      const out={},centers=new Set(E.FACE_NORMALS.map(n=>E.slotAt(n,n)));
      for(let id=0;id<54;id++)if(!centers.has(id))out[id]='#303943';
      const cp=selectedPosition(model.cornerPos,CORNERS);
      const ep=selectedPosition(model.edgePos,EDGES);
      if(cp)E.cubieSlots(cp).forEach(id=>out[id]='#46515c');
      if(ep)E.cubieSlots(ep).forEach(id=>out[id]='#46515c');
      if(cp&&model.whiteFace)out[E.slotAt(cp,FACE_VECS[model.whiteFace])]=COLORS.white;
      if(cp&&model.cornerAFace){
        out[E.slotAt(cp,FACE_VECS[model.cornerAFace])] = 'var(--rc-a)';
        const b=faceList(cp).find(face=>face!==model.whiteFace&&face!==model.cornerAFace);
        if(b)out[E.slotAt(cp,FACE_VECS[b])] = 'var(--rc-b)';
      }
      if(ep&&model.edgeAFace){
        out[E.slotAt(ep,FACE_VECS[model.edgeAFace])] = 'var(--rc-a)';
        const b=faceList(ep).find(face=>face!==model.edgeAFace);
        if(b)out[E.slotAt(ep,FACE_VECS[b])] = 'var(--rc-b)';
      }
      return out;
    }
    function markerLabel(name,face){
      if(name===model.frontCenterFace)return 'F';
      if(name===model.rightCenterFace)return 'R';
      if(name===model.cornerPos){
        if(face===model.whiteFace)return 'W';
        if(face===model.cornerAFace)return 'A';
        if(model.cornerAFace&&face!==model.whiteFace)return 'B';
      }
      if(name===model.edgePos&&model.edgeAFace){
        if(face===model.edgeAFace)return 'A';
        return 'B';
      }
      return '';
    }
    function decorateCube(){
      const cp=selectedPosition(model.cornerPos,CORNERS),ep=selectedPosition(model.edgePos,EDGES);
      const cornerIds=new Set(cp?E.cubieSlots(cp):[]);
      const edgeIds=new Set(ep?E.cubieSlots(ep):[]);
      view.setDecor({
        mode:'full',corner:true,edge:true,slot:false,labels:false,
        cornerIds,edgeIds,slotSlots:new Set(),colorMap:currentColorMap()
      });
      view.stick.forEach((el,index)=>{
        const pos=E.SLOTS[index].pos;
        const name=E.pieceName(pos);
        const face=faceOfNormal(E.SLOTS[index].normal);
        el.classList.add('rc-hit');
        el.classList.toggle('rc-hit-corner',name===model.cornerPos);
        el.classList.toggle('rc-hit-edge',name===model.edgePos);
        const label=markerLabel(name,face);
        el.classList.toggle('rc-mark-w',label==='W');
        el.classList.toggle('rc-mark-a',label==='A');
        el.classList.toggle('rc-mark-b',label==='B');
        el.classList.toggle('rc-center-front',label==='F');
        el.classList.toggle('rc-center-right',label==='R');
        el.textContent=label;
        el.setAttribute('role','button');
        el.setAttribute('aria-label',name+' '+face+(label?' marked '+label:' sticker'));
        el.title=name+' · '+face;
      });
    }
    function syncOrientationCamera(){
      const target=model.frontCenterFace||'F';
      if(target===cameraFrontFace)return;
      const camera=CubeView.REF_CAM[target]||CubeView.REF_CAM.F;
      view.setYaw(camera[0],camera[1]);
      cameraFrontFace=target;
    }
    function renderPrompt(){
      const step=progressStep(model);
      if(step===7){
        overlay.innerHTML=resultHTML(model);
        const play=overlay.querySelector('[data-action="playback"]');
        if(play)play.addEventListener('click',startPlayback);
        const restart=overlay.querySelector('[data-action="restart"]');
        if(restart)restart.addEventListener('click',resetCalibration);
        return;
      }
      const copy=stepCopy[step],heading=notice||copy[0];
      const subtitle=notice?'Check the highlighted center or sticker and try again.':copy[1];
      overlay.innerHTML=
        '<div class="ov rc-prompt">'+
          '<div class="rc-prompt-meta"><b>STEP '+(step+1)+' / 7</b><span class="rc-progress-dots">'+
            Array.from({length:7},(_,i)=>'<i class="'+(i<step?'done':i===step?'active':'')+'"></i>').join('')+
          '</span></div>'+
          '<strong>'+esc(heading)+'</strong>'+
          '<small>'+esc(subtitle)+'</small>'+
        '</div>';
    }
    function renderTools(){
      tools.innerHTML=
        slotKeys.map(key=>'<button type="button" class="tb rc-slot-tool '+(model.physicalSlot===key?'on':'')+'" data-slot="'+key+'" aria-pressed="'+(model.physicalSlot===key)+'" title="'+SLOT_NAMES[key]+'"><b>'+key+'</b><span>Slot</span></button>').join('')+
        '<span class="rc-tool-divider"></span>'+
        '<button type="button" class="tb rc-action-tool" data-action="undo" '+(history.length?'':'disabled')+' aria-label="Undo last tap" title="Undo last tap"><b>↶</b><span>Undo</span></button>'+
        '<button type="button" class="tb rc-action-tool" data-action="reset" '+(progressStep(model)?'':'disabled')+' aria-label="Reset pair" title="Reset pair"><b>↻</b><span>Reset</span></button>';
      tools.querySelectorAll('[data-slot]').forEach(button=>{
        button.addEventListener('click',()=>{
          model=modelFor(button.dataset.slot,model.orientationQ,model.frontCenterFace,model.rightCenterFace);
          history=[];
          notice='';
          update();
        });
      });
      tools.querySelector('[data-action="undo"]').addEventListener('click',()=>{
        if(!history.length)return;
        model=history.pop();notice='';update();
      });
      tools.querySelector('[data-action="reset"]').addEventListener('click',resetPair);
    }
    function update(){
      if(!alive)return;
      if(playback){renderPlayback();return;}
      syncOrientationCamera();
      decorateCube();
      const step=progressStep(model);
      const progress=top.querySelector('#rcProgress');
      if(progress)progress.textContent=step+'/7';
      renderTools();
      renderPrompt();
      const resetResult=overlay.querySelector('[data-action="reset"]');
      if(resetResult)resetResult.addEventListener('click',resetPair);
    }
    function commit(patch){
      history.push({...model});
      model={...model,...patch};
      notice='';
      update();
    }
    function resetPair(){
      stopPlaybackAuto();
      playback=null;
      model=modelFor(model.physicalSlot,model.orientationQ,model.frontCenterFace,model.rightCenterFace);
      history=[];
      notice='';
      update();
    }
    function resetCalibration(){
      stopPlaybackAuto();playback=null;
      model=modelFor('FR');history=[];notice='';
      view.setState(E.solved());view.caseRef=null;update();
    }
    function reject(message){
      notice=message;
      renderPrompt();
    }
    function stopPlaybackAuto(){
      if(playbackTimer)clearTimeout(playbackTimer);
      playbackTimer=null;
      if(playback)playback.playing=false;
    }
    function playbackState(){
      const match=playback.match,slot=match.slot;
      const state=previewState({...model,slot});
      const d=E.SLOT_DEFS[slot];
      const cornerIds=new Set(E.cubieSlots(d.corner));
      const edgeIds=new Set(E.cubieSlots(d.edge));
      const centres=new Set(E.FACE_NORMALS.map(n=>E.slotAt(n,n)));
      const colourMap={};
      for(let id=0;id<54;id++){
        if(centres.has(id))colourMap[id]='var(--c'+E.colorOfId(id)+')';
        else if(cornerIds.has(id)||edgeIds.has(id))colourMap[id]='var(--c'+E.colorOfId(id)+')';
        else colourMap[id]='#303943';
      }
      view.caseRef={slot};
      view.setDecor({
        mode:'full',corner:true,edge:true,slot:true,
        cornerIds,edgeIds,
        slotSlots:new Set(E.targetPositions(state,slot)),
        colorMap
      });
      view.setState(state);
      return state;
    }
    function startPlayback(){
      const match=findMatch(model);
      if(!match)return;
      const moves=algorithmForSlot(match.case.alg,match.slot);
      playback={
        match,slot:match.slot,moves,index:0,
        initialState:null,playing:false,
        userConfirmed:false
      };
      playback.initialState=playbackState();
      renderPlayback();
    }
    function playbackSolved(){
      if(!playback)return false;
      return E.facts(view.state,playback.slot).inSlotSolved;
    }
    function renderPlayback(){
      if(!playback||!alive)return;
      const total=playback.moves.length,index=playback.index;
      const complete=index>=total;
      const solved=complete&&playbackSolved();
      const move=complete?'DONE':playback.moves[index];
      const next=complete
        ?'<div class="rc-playback-finish '+(solved?'good':'warn')+'">'+
          (solved?'The virtual pair is solved. Now copy the same turns on your physical cube.':'The virtual sequence ended, but the target pair did not validate. Restart and check the input before using it.')+
          '</div>'
        :'<div class="rc-playback-current"><small>TURN '+(index+1)+' / '+total+'</small><b>'+esc(move)+'</b><span>Perform <strong>'+esc(move)+'</strong> on your real cube, then tap Next.</span></div>';
      overlay.innerHTML=
        '<div class="ov rc-result rc-playback">'+
          '<div class="rc-result-eyebrow">FOLLOW ALONG ON YOUR PHYSICAL CUBE</div>'+
          '<div class="rc-playback-head"><b>'+esc(playback.match.case.name)+'</b><span>'+index+'/'+total+'</span></div>'+
          '<div class="rc-playback-progress"><i style="width:'+Math.round(index/Math.max(1,total)*100)+'%"></i></div>'+
          next+
          '<div class="rc-playback-alg">'+playback.moves.map((m,i)=>'<span class="'+(i<index?'done':i===index?'current':'')+'">'+esc(m)+'</span>').join(' ')+'</div>'+
          '<div class="rc-playback-speed">'+
            '<button type="button" data-speed="slow" class="'+(playbackSpeed===720?'on':'')+'">Slow</button>'+
            '<button type="button" data-speed="normal" class="'+(playbackSpeed===420?'on':'')+'">Normal</button>'+
            '<button type="button" data-speed="fast" class="'+(playbackSpeed===240?'on':'')+'">Fast</button>'+
          '</div>'+
          '<div class="rc-playback-actions">'+
            '<button type="button" class="btn ghost" data-action="previous" '+(index===0||playbackBusy?'disabled':'')+'>Back</button>'+
            '<button type="button" class="btn primary" data-action="next" '+(complete||playbackBusy?'disabled':'')+'>Next move</button>'+
            '<button type="button" class="btn ghost" data-action="auto">'+(playback.playing?'Pause':'Auto play')+'</button>'+
          '</div>'+
          '<div class="rc-playback-actions secondary">'+
            '<button type="button" class="btn ghost" data-action="reset-playback" '+(playbackBusy?'disabled':'')+'>Restart demo</button>'+
            '<button type="button" class="btn ghost" data-action="close-playback" '+(playbackBusy?'disabled':'')+'>Back to pair</button>'+
            '<a class="btn ghost" href="#/learn/case/'+encodeURIComponent(playback.match.case.id)+'">Study lesson</a>'+
          '</div>'+
          '<small class="rc-result-note">'+(playback.userConfirmed?'You marked this algorithm complete on your physical cube.':'The app animates the virtual cube; turn your handheld cube yourself to match each move.')+'</small>'+
          (complete?'<button type="button" class="btn primary" data-action="confirm-done">I completed it on my cube</button>':'')+
        '</div>';
      overlay.querySelectorAll('[data-speed]').forEach(button=>{
        button.addEventListener('click',()=>{
          playbackSpeed=button.dataset.speed==='slow'?720:button.dataset.speed==='fast'?240:420;
          renderPlayback();
        });
      });
      overlay.querySelector('[data-action="previous"]').addEventListener('click',stepPlaybackBack);
      overlay.querySelector('[data-action="next"]').addEventListener('click',stepPlaybackForward);
      overlay.querySelector('[data-action="auto"]').addEventListener('click',togglePlaybackAuto);
      overlay.querySelector('[data-action="reset-playback"]').addEventListener('click',restartPlayback);
      overlay.querySelector('[data-action="close-playback"]').addEventListener('click',closePlayback);
      const done=overlay.querySelector('[data-action="confirm-done"]');
      if(done)done.addEventListener('click',()=>{playback.userConfirmed=true;renderPlayback();});
    }
    async function stepPlaybackForward(){
      if(!playback||playbackBusy||playback.index>=playback.moves.length)return;
      playbackBusy=true;stopPlaybackAuto();renderPlayback();
      try{
        await view.move(playback.moves[playback.index],playbackSpeed);
        playback.index++;
      }finally{
        playbackBusy=false;
        renderPlayback();
      }
    }
    async function stepPlaybackBack(){
      if(!playback||playbackBusy||playback.index<=0)return;
      playbackBusy=true;stopPlaybackAuto();renderPlayback();
      try{
        await view.move(E.invMove(playback.moves[playback.index-1]),playbackSpeed);
        playback.index--;
      }finally{
        playbackBusy=false;
        renderPlayback();
      }
    }
    function togglePlaybackAuto(){
      if(!playback)return;
      if(playback.playing){stopPlaybackAuto();renderPlayback();return;}
      playback.playing=true;renderPlayback();
      const run=async()=>{
        if(!playback||!playback.playing)return;
        if(playback.index>=playback.moves.length){stopPlaybackAuto();renderPlayback();return;}
        await stepPlaybackForwardAuto();
        if(playback&&playback.playing)playbackTimer=setTimeout(run,180);
      };
      run();
    }
    async function stepPlaybackForwardAuto(){
      if(!playback||playbackBusy||playback.index>=playback.moves.length)return;
      playbackBusy=true;
      try{
        await view.move(playback.moves[playback.index],playbackSpeed);
        playback.index++;
      }finally{playbackBusy=false;renderPlayback();}
    }
    function restartPlayback(){
      if(!playback)return;
      stopPlaybackAuto();playbackBusy=false;view.setState(playback.initialState);
      playback.index=0;playback.userConfirmed=false;renderPlayback();
    }
    function closePlayback(){
      stopPlaybackAuto();playback=null;view.caseRef=null;
      view.setState(E.solved());
      update();
    }
    function onStickerTap(index,event){
      if(!alive||dragged||playback||progressStep(model)===7)return;
      const pos=E.SLOTS[index].pos;
      const name=E.pieceName(pos);
      const face=faceOfNormal(E.SLOTS[index].normal);
      const dimensions=pos.filter(value=>value!==0).length;
      const step=progressStep(model);
      if(step===0){
        if(dimensions!==1)return reject('Tap a colored center sticker, not a corner or edge.');
        const frontFace=E.FACE_LETTERS[E.colorOfId(index)];
        if(!Object.prototype.hasOwnProperty.call(FRONT_ROTATIONS,frontFace))return reject('Keep yellow on top and choose one of the four side centers.');
        const q=FRONT_ROTATIONS[frontFace];
        return commit({frontCenterFace:frontFace,rightCenterFace:null,orientationQ:q,slot:physicalSlotToCanonical(model.physicalSlot,q)});
      }
      if(step===1){
        if(dimensions!==1)return reject('Tap the center sticker on the right side of your real cube.');
        const rightFace=E.FACE_LETTERS[E.colorOfId(index)];
        const expected=expectedRightFace(model.orientationQ);
        if(rightFace!==expected){
          const color=E.COLOR_NAMES[E.FACE_LETTERS.indexOf(expected)];
          return reject('With '+E.COLOR_NAMES[E.FACE_LETTERS.indexOf(model.frontCenterFace)]+' at the front, '+color+' must be on the right. Rotate the cube or tap that center.');
        }
        return commit({rightCenterFace:rightFace});
      }
      if(step===2){
        if(dimensions!==3)return reject('Choose a corner, not an edge.');
        return commit({cornerPos:name});
      }
      if(step===3){
        if(dimensions!==2)return reject('Choose an edge, not a corner.');
        if(name===model.cornerPos)return reject('Choose a different piece for the edge.');
        return commit({edgePos:name});
      }
      if(step===4){
        if(name!==model.cornerPos)return reject('Tap a sticker on your selected corner.');
        return commit({whiteFace:face});
      }
      if(step===5){
        if(name!==model.cornerPos)return reject('Tap one of the other stickers on the selected corner.');
        if(face===model.whiteFace)return reject('White is already marked. Choose one of the two side stickers.');
        return commit({cornerAFace:face});
      }
      if(step===6){
        if(name!==model.edgePos)return reject('Tap a sticker on your selected edge.');
        return commit({edgeAFace:face});
      }
    }

    scene.addEventListener('pointerdown',event=>{
      dragStart={x:event.clientX,y:event.clientY};
      dragged=false;
      const face=event.target.closest&&event.target.closest('.f');
      const normal=face&&E.FACE_NORMALS[E.FACE_LETTERS.indexOf(face._L)];
      pressedIndex=face&&normal?E.slotAt(face._pos,normal):null;
    },true);
    scene.addEventListener('click',event=>{
      const index=pressedIndex;
      pressedIndex=null;
      if(index!==null&&!dragged)onStickerTap(index,event);
    });
    scene.addEventListener('pointermove',event=>{
      if(!dragStart)return;
      if(Math.hypot(event.clientX-dragStart.x,event.clientY-dragStart.y)>9)dragged=true;
    },true);
    scene.addEventListener('pointerup',()=>{dragStart=null;},true);
    scene.addEventListener('pointercancel',()=>{dragStart=null;pressedIndex=null;dragged=true;},true);

    update();
    return ()=>{
      alive=false;
      stopPlaybackAuto();
      if(view&&view.root)view.root.innerHTML='';
      scene.replaceChildren();
    };
  }

  window.RealF2L={render,caseCount:CORE_CASES.length,signatureSelfTest:SIGNATURE_SELF_TEST,orientationSelfTest:ORIENTATION_SELF_TEST,slotInferenceSelfTest:SLOT_INFERENCE_SELF_TEST,playbackSelfTest:PLAYBACK_SELF_TEST};
})();