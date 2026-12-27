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
  const SIDE_COLOR_IDS = [1,2,4,5];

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
  function canonicalSlotToPhysical(slot,q) {
    return PHYSICAL_SLOTS.find(physical=>physicalSlotToCanonical(physical,q||0)===slot)||slot;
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
  function signature(pos,colors,q,colorQ=q) {
    const normalizedPos=rotateY(pos,q), normalizedColors={};
    Object.keys(colors).forEach(face=>{
      const targetFace=faceOfNormal(rotateY(FACE_VECS[face],q));
      normalizedColors[targetFace]=rotateColor(colors[face],colorQ);
    });
    return vecKey(normalizedPos)+':'+Object.keys(normalizedColors).sort().map(f=>f+'='+normalizedColors[f]).join(',');
  }
  CORE_CASES.forEach(c=>{
    const sig=caseSignature(c);
    if(!CASE_INDEX.has(sig))CASE_INDEX.set(sig,[]);
    CASE_INDEX.get(sig).push(c);
  });

  function modelColorMaps(model) {
    return {
      corner:model.cornerColors||{},
      edge:model.edgeColors||{}
    };
  }
  function hasExactStickerColors(model,slot) {
    const cp=position(CORNERS,model.cornerPos);
    const ep=position(EDGES,model.edgePos);
    if(!cp||!ep||!model.whiteFace)return false;
    const maps=modelColorMaps(model),cornerFaces=faceList(cp.pos),edgeFaces=faceList(ep.pos);
    const corner=maps.corner,edge=maps.edge;
    if(!cornerFaces.includes(model.whiteFace)||corner[model.whiteFace]!==3)return false;
    if(Object.keys(corner).length!==3||Object.keys(edge).length!==2)return false;
    if(!cornerFaces.every(face=>Number.isInteger(corner[face])&&corner[face]>=0&&corner[face]<=5))return false;
    if(!edgeFaces.every(face=>Number.isInteger(edge[face])&&edge[face]>=0&&edge[face]<=5))return false;
    const expected=pairColorIds(slot).slice().sort((a,b)=>a-b);
    const cornerSide=cornerFaces.filter(face=>face!==model.whiteFace).map(face=>corner[face]).sort((a,b)=>a-b);
    const edgeSide=edgeFaces.map(face=>edge[face]).sort((a,b)=>a-b);
    if(cornerSide.length!==2||edgeSide.length!==2)return false;
    if(cornerSide.some(color=>!SIDE_COLOR_IDS.includes(color))||edgeSide.some(color=>!SIDE_COLOR_IDS.includes(color)))return false;
    if(cornerSide[0]===cornerSide[1]||edgeSide[0]===edgeSide[1])return false;
    return cornerSide.join(',')===expected.join(',')&&edgeSide.join(',')===expected.join(',');
  }
  function findMatchInSlot(model,slot) {
    if(!SLOT_NAMES[slot]||!hasExactStickerColors(model,slot))return null;
    const colorQ=SLOT_ROTATIONS[slot]||0;
    const orientationQ=Number.isInteger(model.orientationQ)?model.orientationQ:0;
    const positionQ=(colorQ-orientationQ+4)%4;
    const cornerPos=position(CORNERS,model.cornerPos).pos;
    const edgePos=position(EDGES,model.edgePos).pos;
    const c=signature(cornerPos,model.cornerColors,positionQ,colorQ);
    const e=signature(edgePos,model.edgeColors,positionQ,colorQ);
    const matches=CASE_INDEX.get(c+'|'+e);
    return matches&&matches.length?{case:matches[0],slot,q:colorQ,positionQ}:null;
  }
  function findMatch(model) {
    const selected=SLOT_NAMES[model.slot]?model.slot:null;
    return selected?findMatchInSlot(model,selected):null;
  }
  function findAlternativeMatches(model) {
    const selected=SLOT_NAMES[model.slot]?model.slot:null;
    return Object.keys(SLOT_NAMES)
      .filter(slot=>slot!==selected)
      .map(slot=>findMatchInSlot(model,slot))
      .filter(Boolean);
  }
  function findRelatedLibraryCase(model,slot) {
    const colorQ=SLOT_ROTATIONS[slot]||0;
    const expectedPositionQ=(colorQ-(model.orientationQ||0)+4)%4;
    const cornerPos=position(CORNERS,model.cornerPos).pos;
    const edgePos=position(EDGES,model.edgePos).pos;
    for(let offset=1;offset<4;offset++){
      const positionQ=(expectedPositionQ+offset)%4;
      const cornerSignature=signature(cornerPos,model.cornerColors,positionQ,colorQ);
      const edgeSignature=signature(edgePos,model.edgeColors,positionQ,colorQ);
      const matches=CASE_INDEX.get(cornerSignature+'|'+edgeSignature);
      if(matches&&matches.length)return {case:matches[0],positionQ};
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
    const corner=model.cornerColors||{},edge=model.edgeColors||{};
    const connected=adjacent&&shared.length===2&&shared.every(face=>corner[face]!==undefined&&corner[face]===edge[face]);
    const whiteFace=model.whiteFace||faceList(cp)[0];
    return {
      adjacent,connected,shared,
      whiteDirection:whiteFace==='U'?'up':whiteFace==='D'?'down':'side',
      bothTop:cp[1]===1&&ep[1]===1
    };
  }
  function diagnosticDetails(model) {
    const expected=pairColorIds(model.slot).map(id=>E.COLOR_NAMES[id]);
    const facts=pairFacts(model);
    const colorNames=map=>Object.keys(map||{}).map(face=>face+': '+E.COLOR_NAMES[map[face]]);
    return {
      expected,facts,cornerPos:model.cornerPos,edgePos:model.edgePos,
      whiteFace:model.whiteFace,
      cornerColors:colorNames(model.cornerColors),
      edgeColors:colorNames(model.edgeColors)
    };
  }
  // The temporary playback state only models the selected pair; unrelated stickers are placeholders.
  // Locate the two cubies directly instead of calling Engine.targetPositions(), which normalizes a full cube.
  function playbackPieceSlots(state,slot) {
    const d=E.SLOT_DEFS[slot];
    const corner=E.locate(state,d.corner);
    const edge=E.locate(state,d.edge);
    if(corner.stickers.length!==3||edge.stickers.length!==2) {
      throw new Error('The playback preview is missing a corner or edge sticker.');
    }
    return new Set(E.cubieSlots(corner.pos).concat(E.cubieSlots(edge.pos)));
  }

  function previewState(model) {
    const d=E.SLOT_DEFS[model.slot];
    const cornerIds=E.cubieSlots(d.corner),edgeIds=E.cubieSlots(d.edge);
    const cornerPos=position(CORNERS,model.cornerPos).pos,edgePos=position(EDGES,model.edgePos).pos;
    const cornerByColor=new Map(cornerIds.map(id=>[E.colorOfId(id),id]));
    const edgeByColor=new Map(edgeIds.map(id=>[E.colorOfId(id),id]));
    const usedSlots=new Set(),stickerToSlot=new Map();
    function place(pos,faceColors,idsByColor) {
      Object.keys(faceColors).forEach(face=>{
        const color=faceColors[face],id=idsByColor.get(color);
        if(id===undefined)throw new Error('The selected '+face+' sticker color does not belong to the target F2L cubie.');
        const slot=E.slotAt(pos,FACE_VECS[face]);
        stickerToSlot.set(id,slot);usedSlots.add(slot);
      });
    }
    place(cornerPos,model.cornerColors,cornerByColor);
    place(edgePos,model.edgeColors,edgeByColor);
    const crossIds=E.CROSS.flatMap(pos=>E.cubieSlots(pos));
    const preserveCross=!crossIds.some(id=>usedSlots.has(id));
    const state=new Array(54);
    stickerToSlot.forEach((slot,id)=>{state[slot]=id;});
    if(preserveCross)crossIds.forEach(id=>{state[id]=id;usedSlots.add(id);});
    const reserved=new Set(cornerIds.concat(edgeIds,preserveCross?crossIds:[]));
    const remainingIds=Array.from({length:54},(_,i)=>i).filter(id=>!reserved.has(id));
    const remainingSlots=Array.from({length:54},(_,i)=>i).filter(slot=>!usedSlots.has(slot));
    remainingSlots.forEach((slot,i)=>{state[slot]=remainingIds[i];});
    return state;
  }

  function buildPlaybackPreview(model,slot) {
    const state=previewState({...model,slot});
    const d=E.SLOT_DEFS[slot];
    if(!d)throw new Error('Unknown F2L target slot: '+slot);
    const cornerIds=new Set(E.cubieSlots(d.corner));
    const edgeIds=new Set(E.cubieSlots(d.edge));
    // Only the five pair stickers retain their colors. The destination is a fixed
    // set of board positions, not the moving pair or the placeholder cubies.
    const colorMap={};
    for(let id=0;id<54;id++){
      colorMap[id]=(cornerIds.has(id)||edgeIds.has(id))
        ?'var(--c'+E.colorOfId(id)+')'
        :'#303943';
    }
    const slotSlots=new Set(E.cubieSlots(d.corner).concat(E.cubieSlots(d.edge)));
    if(Object.keys(colorMap).length!==54)throw new Error('Playback color map must contain all 54 stickers.');
    if(slotSlots.size!==5)throw new Error('Playback must highlight one corner and one edge.');
    return {
      state,
      decor:{
        mode:'full',blank:true,corner:true,edge:true,slot:true,
        cornerIds,edgeIds,slotSlots,colorMap
      }
    };
  }

  const PATTERN_TABLE_CACHE=new Map();
  const FACE_SEARCH_MOVES=E.MOVE_LIST.filter(move=>!E.isRotation(move));
  const FACE_AXIS={U:0,D:0,R:1,L:1,F:2,B:2};
  const FACE_RANK={U:0,D:1,R:2,L:3,F:4,B:5};
  function patternTable(ids) {
    const cacheKey=ids.join(',');
    if(PATTERN_TABLE_CACHE.has(cacheKey))return PATTERN_TABLE_CACHE.get(cacheKey);
    const encode=state=>state.join(',');
    const goal=ids.slice(),queue=[goal],distance=new Map([[encode(goal),0]]);
    for(let head=0;head<queue.length;head++){
      const current=queue[head],depth=distance.get(encode(current));
      for(const move of FACE_SEARCH_MOVES){
        const permutation=E.PERMS[move];
        const next=current.map(slot=>permutation[slot]),key=encode(next);
        if(distance.has(key))continue;
        distance.set(key,depth+1);queue.push(next);
      }
    }
    PATTERN_TABLE_CACHE.set(cacheKey,distance);
    return distance;
  }
  function crossIsSolved(state) {
    return E.CROSS.every(pos=>E.cubieSlots(pos).every(slot=>state[slot]===slot));
  }
  function findPairAndCrossSolution(state,slot,maxDepth=12,nodeLimit=100000) {
    const definition=E.SLOT_DEFS[slot];
    if(!definition)return null;
    const cornerIds=E.cubieSlots(definition.corner),edgeIds=E.cubieSlots(definition.edge);
    const pairIds=cornerIds.concat(edgeIds),crossPieces=E.CROSS.map(pos=>E.cubieSlots(pos));
    const crossIds=crossPieces.flat(),tracked=pairIds.concat(crossIds);
    const start=tracked.map(id=>state.indexOf(id)),goal=tracked.slice();
    if(start.some(slot=>slot<0))return null;
    const encode=positions=>positions.join(',');
    const goalKey=encode(goal),startKey=encode(start);
    if(startKey===goalKey)return [];
    const pairDistances=patternTable(pairIds);
    const crossDistances=crossPieces.map(patternTable);
    const heuristic=positions=>Math.max(
      pairDistances.get(encode(positions.slice(0,pairIds.length)))??99,
      ...crossDistances.map((table,index)=>table.get(encode(positions.slice(pairIds.length+index*2,pairIds.length+(index+1)*2)))??99)
    );
    let nodes=0,solution=null;
    function search(bound) {
      const seen=new Map();
      function visit(positions,depth,lastFace,path) {
        if(++nodes>nodeLimit)return false;
        const h=heuristic(positions);
        if(depth+h>bound)return false;
        if(h===0){solution=path.slice();return true;}
        if(depth>=bound)return false;
        const key=encode(positions)+'|'+(lastFace||'-');
        const previous=seen.get(key);
        if(previous!==undefined&&previous<=depth)return false;
        seen.set(key,depth);
        for(const move of FACE_SEARCH_MOVES){
          const face=move[0];
          if(face===lastFace)continue;
          if(lastFace&&FACE_AXIS[face]===FACE_AXIS[lastFace]&&FACE_RANK[face]<FACE_RANK[lastFace])continue;
          const permutation=E.PERMS[move];
          const next=positions.map(slot=>permutation[slot]);
          if(visit(next,depth+1,face,path.concat(move)))return true;
          if(nodes>nodeLimit)return false;
        }
        return false;
      }
      return visit(start,0,null,[]);
    }
    let bound=heuristic(start);
    while(bound<=maxDepth&&nodes<=nodeLimit&&!search(bound))bound++;
    return solution;
  }
  function resolvePairSolution(model) {
    const slot=model.slot;
    if(!SLOT_NAMES[slot]||!hasExactStickerColors(model,slot))return null;
    let state;
    try{state=previewState({...model,slot});}catch(error){return null;}
    const libraryMatch=findMatchInSlot(model,slot);
    if(libraryMatch){
      const libraryMoves=algorithmForSlot(libraryMatch.case.alg,slot);
      const after=E.applySeq(state,libraryMoves);
      if(E.facts(after,slot).inSlotSolved&&(!crossIsSolved(state)||crossIsSolved(after))){
        return {source:'library',match:libraryMatch,relatedCase:libraryMatch.case,slot,moves:libraryMoves};
      }
    }
    if(!crossIsSolved(state))return null;
    const generatedMoves=findPairAndCrossSolution(state,slot);
    if(!generatedMoves)return null;
    const generatedAfter=E.applySeq(state,generatedMoves);
    if(!E.facts(generatedAfter,slot).inSlotSolved||!crossIsSolved(generatedAfter))return null;
    const related=libraryMatch?null:findRelatedLibraryCase(model,slot);
    return {source:'generated',match:null,relatedCase:libraryMatch&&libraryMatch.case||related&&related.case||null,relatedOrientation:related&&related.positionQ,slot,moves:generatedMoves};
  }

  function sampleModelForCase(c,slot) {
    const q=SLOT_ROTATIONS[slot]||0,inverse=(4-q)%4;
    const d=E.SLOT_DEFS.FR;
    const corner=E.locate(c.start,d.corner),edge=E.locate(c.start,d.edge);
    function transform(piece) {
      const colors={};
      piece.stickers.forEach(sticker=>{
        const face=faceOfNormal(sticker.normal);
        const rotatedFace=faceOfNormal(rotateY(FACE_VECS[face],inverse));
        colors[rotatedFace]=rotateColor(sticker.color,inverse);
      });
      return {pos:rotateY(piece.pos,inverse),colors};
    }
    const cp=transform(corner),ep=transform(edge);
    return {
      slot,
      cornerPos:E.pieceName(cp.pos),
      edgePos:E.pieceName(ep.pos),
      whiteFace:Object.keys(cp.colors).find(face=>cp.colors[face]===3),
      cornerColors:cp.colors,
      edgeColors:ep.colors
    };
  }
  function rotateSampleForCenterOrientation(sample,orientationQ){
    const rotateMap=map=>{
      const out={};
      Object.keys(map||{}).forEach(face=>{
        const targetFace=faceOfNormal(rotateY(FACE_VECS[face],orientationQ));
        out[targetFace]=map[face];
      });
      return out;
    };
    const corner=position(CORNERS,sample.cornerPos).pos;
    const edge=position(EDGES,sample.edgePos).pos;
    return {
      ...sample,
      orientationQ,
      cornerPos:E.pieceName(rotateY(corner,orientationQ)),
      edgePos:E.pieceName(rotateY(edge,orientationQ)),
      whiteFace:faceOfNormal(rotateY(FACE_VECS[sample.whiteFace],orientationQ)),
      cornerColors:rotateMap(sample.cornerColors),
      edgeColors:rotateMap(sample.edgeColors)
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
        if(canonicalSlotToPhysical(canonical,test.q)!==physicalSlot) failures.push(test.front+'/'+physicalSlot+': suggested canonical slot did not map back to its physical slot');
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
        CORE_CASES.forEach(c=>{
          const sample=rotateSampleForCenterOrientation(sampleModelForCase(c,canonical),test.q);
          sample.physicalSlot=physicalSlot;
          sample.slot=canonical;
          sample.frontCenterFace=test.front;
          sample.rightCenterFace=test.right;
          const match=findMatch(sample);
          if(!match||match.case.id!==c.id||match.slot!==canonical){
            failures.push(test.front+'/'+physicalSlot+'/'+c.id+': exact physical sticker colors did not normalize to the selected slot');
          }
        });
      });
    });
    return {orientations:expected.length,slotMappings:expected.length*PHYSICAL_SLOTS.length,exactColorCases:expected.length*PHYSICAL_SLOTS.length*CORE_CASES.length,failures};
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
          const preview=buildPlaybackPreview(sample,match.slot);
          const initial=preview.state;
          const moves=algorithmForSlot(match.case.alg,match.slot);
          if(!preview.decor||!preview.decor.colorMap||Object.keys(preview.decor.colorMap).length!==54){
            failures.push(slot+'/'+c.id+': playback did not produce the 54-sticker color map passed to CubeView');
          }
          const targetSlots=new Set(E.cubieSlots(E.SLOT_DEFS[slot].corner).concat(E.cubieSlots(E.SLOT_DEFS[slot].edge)));
          const targetKey=[...targetSlots].sort((a,b)=>a-b).join(',');
          if(!preview.decor.blank)failures.push(slot+'/'+c.id+': playback did not hide unrelated stickers');
          const colored=Object.entries(preview.decor.colorMap).filter(([,color])=>color!=='#303943').map(([id])=>Number(id));
          if(colored.length!==5||colored.some(id=>!preview.decor.cornerIds.has(id)&&!preview.decor.edgeIds.has(id))){
            failures.push(slot+'/'+c.id+': only the five pair stickers should retain their colors');
          }
          if([...preview.decor.slotSlots].sort((a,b)=>a-b).join(',')!==targetKey){
            failures.push(slot+'/'+c.id+': destination highlight did not identify the fixed target slot');
          }
          let stepped=initial;
          moves.forEach((move,index)=>{
            stepped=E.applyMove(stepped,move);
            if(playbackPieceSlots(stepped,match.slot).size!==5){
              failures.push(slot+'/'+c.id+': pair tracking failed after move '+(index+1));
            }
            if([...preview.decor.slotSlots].sort((a,b)=>a-b).join(',')!==targetKey){
              failures.push(slot+'/'+c.id+': destination highlight moved after move '+(index+1));
            }
          });
          const facts=E.facts(stepped,match.slot);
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
          const wrongModel={...sample,slot:wrongSlot};
          const strict=findMatch(wrongModel);
          if(strict&&strict.slot!==wrongSlot){
            failures.push(c.id+'/'+actualSlot+' from '+wrongSlot+': strict matcher returned a different slot');
          }
          const alternatives=findAlternativeMatches(wrongModel);
          if(alternatives.some(candidate=>candidate.slot===wrongSlot)){
            failures.push(c.id+'/'+actualSlot+' from '+wrongSlot+': alternate suggestions included the selected slot');
          }
          const expected=findMatchInSlot(wrongModel,actualSlot);
          if(!expected||expected.case.id!==c.id){
            failures.push(c.id+'/'+actualSlot+' from '+wrongSlot+': alternate slot suggestion could not recover the verified case');
          }
          if(!strict&&!alternatives.some(candidate=>candidate.slot===actualSlot)){
            failures.push(c.id+'/'+actualSlot+' from '+wrongSlot+': correct slot was not offered as an explicit suggestion');
          }
        });
      });
    });
    return {cases:CORE_CASES.length,checks:CORE_CASES.length*slots.length*(slots.length-1),failures};
  }
  const SLOT_INFERENCE_SELF_TEST=runSlotInferenceSelfTest();
  if(SLOT_INFERENCE_SELF_TEST.failures.length)console.warn('Real Cube target-slot inference self-test failed:',SLOT_INFERENCE_SELF_TEST.failures);

  function runPhysicalStickerColorSelfTest(){
    const failures=[];
    const frCase=CORE_CASES.find(c=>c.id==='f2l-18');
    if(!frCase){
      failures.push('F2L 18 FR regression fixture was not found in the verified core cases.');
      return {fixtures:0,wrongColorChecks:0,failures};
    }
    const fr=sampleModelForCase(frCase,'FR');
    fr.physicalSlot='FR';fr.orientationQ=0;fr.frontCenterFace='F';fr.rightCenterFace='R';
    const cornerSet=Object.values(fr.cornerColors).sort((a,b)=>a-b);
    const edgeSet=Object.values(fr.edgeColors).sort((a,b)=>a-b);
    if(cornerSet.join(',')!=='1,2,3')failures.push('Blue-front/Red-right FR fixture: F2L 18 corner must be White + Red + Blue.');
    if(edgeSet.join(',')!=='1,2')failures.push('Blue-front/Red-right FR fixture: F2L 18 edge must be Red + Blue.');
    const correct=findMatch(fr);
    if(!correct||correct.case.id!=='f2l-18'||correct.slot!=='FR'){
      failures.push('Blue-front/Red-right FR fixture did not identify F2L 18 in FR.');
    }
    const otherSlotMatches=findAlternativeMatches(fr);
    if(otherSlotMatches.length){
      failures.push('Blue-front/Red-right FR fixture incorrectly suggested another slot: '+otherSlotMatches.map(match=>match.slot).join(', '));
    }
    const screenshotSlot=physicalSlotToCanonical('FR',1);
    const screenshotFixture={
      physicalSlot:'FR',slot:screenshotSlot,orientationQ:1,
      frontCenterFace:'R',rightCenterFace:expectedRightFace(1),
      cornerPos:'UBR',edgePos:'UF',whiteFace:'B',
      cornerColors:{B:3,U:5,R:1},
      edgeColors:{U:5,F:1}
    };
    const screenshotMatch=findMatch(screenshotFixture);
    const screenshotCornerSig=signature(position(CORNERS,'UBR').pos,screenshotFixture.cornerColors,SLOT_ROTATIONS[screenshotSlot]);
    const screenshotEdgeSig=signature(position(EDGES,'UF').pos,screenshotFixture.edgeColors,SLOT_ROTATIONS[screenshotSlot]);
    if(screenshotSlot!=='BR')failures.push('Screenshot fixture: physical FR with Red-front/Green-right should normalize to canonical BR, got '+screenshotSlot+'.');
    if(!screenshotMatch){
      failures.push('Screenshot fixture UBR/UF White-Green-Red / Green-Red was not recognized in physical FR (canonical '+screenshotSlot+').');
    }
    const expected=pairColorIds('FR').slice().sort((a,b)=>a-b);
    let wrongColorChecks=0;
    for(const face of Object.keys(fr.cornerColors).filter(f=>f!==fr.whiteFace)){
      SIDE_COLOR_IDS.filter(color=>!expected.includes(color)).forEach(color=>{
        const bad={...fr,cornerColors:{...fr.cornerColors,[face]:color}};
        if(findMatchInSlot(bad,'FR'))failures.push('FR accepted wrong corner sticker color '+E.COLOR_NAMES[color]+' on '+face+'.');
        wrongColorChecks++;
      });
    }
    for(const face of Object.keys(fr.edgeColors)){
      SIDE_COLOR_IDS.filter(color=>!expected.includes(color)).forEach(color=>{
        const bad={...fr,edgeColors:{...fr.edgeColors,[face]:color}};
        if(findMatchInSlot(bad,'FR'))failures.push('FR accepted wrong edge sticker color '+E.COLOR_NAMES[color]+' on '+face+'.');
        wrongColorChecks++;
      });
    }
    return {fixtures:1,wrongColorChecks,screenshot:{slot:screenshotSlot,match:screenshotMatch?screenshotMatch.case.id:null,cornerSig:screenshotCornerSig,edgeSig:screenshotEdgeSig},failures};
  }
  const PHYSICAL_STICKER_COLOR_SELF_TEST=runPhysicalStickerColorSelfTest();
  if(PHYSICAL_STICKER_COLOR_SELF_TEST.failures.length)console.warn('Real Cube exact sticker-color self-test failed:',PHYSICAL_STICKER_COLOR_SELF_TEST.failures);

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
      cornerPos:null,edgePos:null,whiteFace:null,cornerColors:{},edgeColors:{}
    };
  }
  function resetPairModel(current) {
    return modelFor(
      current.physicalSlot,
      current.orientationQ,
      current.frontCenterFace,
      current.rightCenterFace
    );
  }
  function runResetSelfTest() {
    const failures=[];
    const orientations=[
      {q:0,front:'F',right:'R'},
      {q:1,front:'R',right:'B'},
      {q:2,front:'B',right:'L'},
      {q:3,front:'L',right:'F'}
    ];
    PHYSICAL_SLOTS.forEach(physicalSlot=>{
      orientations.forEach(({q,front,right})=>{
        const current={
          ...modelFor(physicalSlot,q,front,right),
          cornerPos:'UFR',edgePos:'UF',
          whiteFace:'U',cornerColors:{U:3,R:1,F:2},edgeColors:{F:2,R:1}
        };
        const reset=resetPairModel(current);
        const expectedSlot=physicalSlotToCanonical(physicalSlot,q);
        const label=physicalSlot+'/q'+q;
        if(reset.physicalSlot!==physicalSlot)failures.push(label+': physical slot was not preserved');
        if(reset.orientationQ!==q||reset.frontCenterFace!==front||reset.rightCenterFace!==right)
          failures.push(label+': center calibration was not preserved');
        if(reset.slot!==expectedSlot)failures.push(label+': canonical slot was not recalculated correctly');
        if(reset.cornerPos||reset.edgePos||reset.whiteFace||Object.keys(reset.cornerColors).length||Object.keys(reset.edgeColors).length)
          failures.push(label+': pair inputs were not cleared');
        if(progressStep(reset)!==2)failures.push(label+': reset should return to input 3/9 while keeping both centers');
      });
    });
    return {checks:PHYSICAL_SLOTS.length*orientations.length,failures};
  }
  const RESET_SELF_TEST=runResetSelfTest();
  if(RESET_SELF_TEST.failures.length)console.warn('Real Cube reset self-test failed:',RESET_SELF_TEST.failures);

  function nextStickerColorTarget(model) {
    const corner=position(CORNERS,model.cornerPos);
    const edge=position(EDGES,model.edgePos);
    if(!corner||!edge||!model.whiteFace)return null;
    const cornerColors=model.cornerColors||{},edgeColors=model.edgeColors||{};
    const cornerFace=faceList(corner.pos).find(face=>face!==model.whiteFace&&!Object.prototype.hasOwnProperty.call(cornerColors,face));
    if(cornerFace)return {piece:'corner',pieceName:model.cornerPos,face:cornerFace};
    const edgeFace=faceList(edge.pos).find(face=>!Object.prototype.hasOwnProperty.call(edgeColors,face));
    if(edgeFace)return {piece:'edge',pieceName:model.edgePos,face:edgeFace};
    return null;
  }
  function progressStep(model) {
    if(!model.frontCenterFace)return 0;
    if(!model.rightCenterFace)return 1;
    if(!model.cornerPos)return 2;
    if(!model.edgePos)return 3;
    if(!model.whiteFace)return 4;
    const cornerAssigned=Object.keys(model.cornerColors||{}).filter(face=>face!==model.whiteFace).length;
    const edgeAssigned=Object.keys(model.edgeColors||{}).length;
    return Math.min(9,5+cornerAssigned+edgeAssigned);
  }
  function resultHTML(model) {
    const resolution=resolvePairSolution(model);
    if(!resolution){
      const alternatives=findAlternativeMatches(model).filter(alternative=>{
        return !!resolvePairSolution({...model,slot:alternative.slot});
      });
      if(alternatives.length){
        const suggestions=alternatives.map(alternative=>{
          const physical=canonicalSlotToPhysical(alternative.slot,model.orientationQ);
          const pair=pairColorIds(alternative.slot).map(id=>E.COLOR_NAMES[id]).join(' + ');
          return '<button class="btn ghost rc-slot-suggestion" type="button" data-action="switch-slot" data-slot="'+esc(physical)+'">'+
            'Use '+esc(physical)+' · '+esc(pair)+
          '</button>';
        }).join('');
        return '<div class="ov rc-result rc-result-warn">'+
          '<div class="rc-case-heading"><span>TARGET SLOT MISMATCH</span><b>These pieces do not match '+esc(model.physicalSlot)+'</b></div>'+
          '<p class="rc-slot-warning">The selected pieces do not form a solvable pair in '+esc(model.physicalSlot)+'. No algorithm will run until you correct the selected pieces or explicitly switch slots.</p>'+
          '<div class="rc-slot-suggestions">'+suggestions+'</div>'+
          '<button class="btn ghost rc-start-over" type="button" data-action="restart">Re-enter pair</button>'+
        '</div>';
      }
      const debug=diagnosticDetails(model);
      return '<div class="ov rc-result rc-result-warn">'+
        '<div class="rc-case-heading"><span>F2L · INPUT CHECK</span><b>Pair not recognized</b></div>'+
        '<div class="rc-diagnostics">'+
          '<div><span>Expected pair</span><b>'+debug.expected.map(esc).join(' + ')+'</b></div>'+
          '<div><span>Corner / edge</span><b>'+esc(debug.cornerPos)+' / '+esc(debug.edgePos)+'</b></div>'+
          '<div><span>White sticker</span><b>'+esc(debug.whiteFace||'—')+'</b></div>'+
          '<div><span>Corner colors</span><b>'+esc(debug.cornerColors.join(' · ')||'—')+'</b></div>'+
          '<div><span>Edge colors</span><b>'+esc(debug.edgeColors.join(' · ')||'—')+'</b></div>'+
        '</div>'+
        '<button class="btn ghost rc-start-over" type="button" data-action="restart">Start over</button>'+
      '</div>';
    }
    const displayAlgorithm=resolution.moves;
    if(resolution.source==='generated'){
      const related=resolution.relatedCase
        ? '<a class="rc-lesson-link" href="#/learn/case/'+encodeURIComponent(resolution.relatedCase.id)+'">Related library example (different orientation): '+esc(resolution.relatedCase.name)+'</a>'
        : '';
      return '<div class="ov rc-result rc-result-good">'+
        '<div class="rc-case-heading"><span>F2L · GENERATED SOLUTION</span><b>Cross-safe if cross is solved · '+displayAlgorithm.length+' moves</b></div>'+
        '<div class="rc-result-alg" aria-label="Generated algorithm">'+displayAlgorithm.map(m=>'<span>'+esc(m)+'</span>').join('')+'</div>'+
        '<small class="muted">Assumes your cross is already solved.</small>'+
        '<div class="rc-result-actions"><button class="btn primary rc-play-start" type="button" data-action="start-playback">Start guided algorithm</button>'+related+'</div>'+
      '</div>';
    }
    const c=resolution.match.case;
    return '<div class="ov rc-result rc-result-good">'+
      '<div class="rc-case-heading"><span>'+esc(model.physicalSlot)+' · '+esc(c.classId||c.id)+'</span><b>'+esc(c.name)+'</b></div>'+
      '<div class="rc-result-alg" aria-label="Algorithm">'+displayAlgorithm.map(m=>'<span>'+esc(m)+'</span>').join('')+'</div>'+
      '<div class="rc-result-actions">'+
        '<button class="btn primary rc-play-start" type="button" data-action="start-playback">Start guided algorithm</button>'+
        '<a class="rc-lesson-link" href="#/learn/case/'+encodeURIComponent(c.id)+'">Open lesson</a>'+
      '</div>'+
    '</div>';
  }

  function render(host) {
    if(!document.getElementById('realCubeTapStyles')) {
      const link=document.createElement('link');
      link.id='realCubeTapStyles';
      link.rel='stylesheet';
      link.href='./real-cube.css?v=real-cube-cross-preserving-pair-solver-cross-assumption-20261227';
      document.head.appendChild(link);
    }
    let model=modelFor('FR'),view=null,alive=true,history=[],notice='',pendingColorTarget=null,dragStart=null,dragged=false,pressedIndex=null,cameraFrontFace='F',playback=null,playbackTimer=null,playbackBusy=false,playbackSpeed=420;
    const slotKeys=Object.keys(SLOT_NAMES);
    const stepCopy=[
      ['Choose your FRONT center','Keep yellow on top. Tap the center color facing you on your real cube.'],
      ['Choose your RIGHT center','Tap the center color on the right side of your real cube.'],
      ['Tap a corner piece','Select the corner piece you want to pair.'],
      ['Tap an edge piece','Select the edge piece that belongs with that corner.'],
      ['Mark the white sticker','Tap the face of the white sticker on your selected corner.']
    ];

    host.innerHTML=
      '<div id="fsTop" class="cross-fs-top rc-fs-top"></div>'+
      '<div class="trainer rc-trainer">'+
        '<div class="cubepanel rc-cubepanel">'+
          '<div class="cwrap">'+
            '<div id="cubeHost"><div class="scene rc-cube-scene"><div class="cube"></div></div></div>'+
            '<div class="lg rc-cube-legend"><span><i class="a"></i>SELECT PIECES</span><span><i class="b"></i>ENTER REAL STICKER COLORS</span></div>'+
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
    overlay.addEventListener('click',onOverlayClick,true);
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
        '<div class="cross-fs-metrics"><div><b id="rcProgress">0/9</b><small>INPUTS</small></div></div>'+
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
      if(cp){
        Object.keys(model.cornerColors||{}).forEach(face=>{
          out[E.slotAt(cp,FACE_VECS[face])] = 'var(--c'+model.cornerColors[face]+')';
        });
      }
      if(ep){
        Object.keys(model.edgeColors||{}).forEach(face=>{
          out[E.slotAt(ep,FACE_VECS[face])] = 'var(--c'+model.edgeColors[face]+')';
        });
      }
      return out;
    }
    function markerLabel(name,face){
      if(name===model.frontCenterFace)return 'F';
      if(name===model.rightCenterFace)return 'R';
      if(name===model.cornerPos&&Object.prototype.hasOwnProperty.call(model.cornerColors||{},face))
        return E.COLOR_LETTERS[model.cornerColors[face]];
      if(name===model.edgePos&&Object.prototype.hasOwnProperty.call(model.edgeColors||{},face))
        return E.COLOR_LETTERS[model.edgeColors[face]];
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
      if(step===9){
        overlay.innerHTML=resultHTML(model);
        return;
      }
      if(step>=5){
        const target=pendingColorTarget||nextStickerColorTarget(model);
        if(pendingColorTarget){
          const swatches=SIDE_COLOR_IDS.map(color=>
            '<button type="button" class="rc-real-color-option" data-action="pick-color" data-color="'+color+'">'+
              '<i style="background:var(--c'+color+')"></i><span>'+esc(E.COLOR_NAMES[color])+'</span>'+
            '</button>'
          ).join('');
          overlay.innerHTML=
            '<div class="ov rc-prompt rc-color-picker">'+
              '<div class="rc-prompt-meta"><b>STEP '+(step+1)+' / 9</b><span class="rc-progress-dots">'+
                Array.from({length:9},(_,i)=>'<i class="'+(i<step?'done':i===step?'active':'')+'"></i>').join('')+
              '</span></div>'+
              '<strong>What color is the '+esc(target.face)+' sticker?</strong>'+
              '<small>Choose the real color on your physical '+(target.piece==='corner'?'corner':'edge')+'.</small>'+
              (notice?'<small class="rc-color-error">'+esc(notice)+'</small>':'')+
              '<div class="rc-real-color-grid">'+swatches+'</div>'+
            '</div>';
        }else if(target){
          overlay.innerHTML=
            '<div class="ov rc-prompt">'+
              '<div class="rc-prompt-meta"><b>STEP '+(step+1)+' / 9</b><span class="rc-progress-dots">'+
                Array.from({length:9},(_,i)=>'<i class="'+(i<step?'done':i===step?'active':'')+'"></i>').join('')+
              '</span></div>'+
              '<strong>Tap the '+esc(target.face)+' sticker on the '+(target.piece==='corner'?'corner':'edge')+'</strong>'+
              '<small>Then select its real sticker color.</small>'+
              (notice?'<small class="rc-color-error">'+esc(notice)+'</small>':'')+
            '</div>';
        }
        return;
      }
      const copy=stepCopy[step],heading=notice||copy[0];
      const subtitle=notice?'Check the highlighted center or sticker and try again.':copy[1];
      overlay.innerHTML=
        '<div class="ov rc-prompt">'+
          '<div class="rc-prompt-meta"><b>STEP '+(step+1)+' / 9</b><span class="rc-progress-dots">'+
            Array.from({length:9},(_,i)=>'<i class="'+(i<step?'done':i===step?'active':'')+'"></i>').join('')+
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
          pendingColorTarget=null;history=[];
          notice='';
          update();
        });
      });
      tools.querySelector('[data-action="undo"]').addEventListener('click',()=>{
        if(!history.length)return;
        model=history.pop();pendingColorTarget=null;notice='';update();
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
      if(progress)progress.textContent=step+'/9';
      renderTools();
      renderPrompt();
      const resetResult=overlay.querySelector('[data-action="reset"]');
      if(resetResult)resetResult.addEventListener('click',resetPair);
    }
    function cloneModel(source){
      return {...source,cornerColors:{...(source.cornerColors||{})},edgeColors:{...(source.edgeColors||{})}};
    }
    function commit(patch){
      history.push(cloneModel(model));
      model={...model,...patch};
      pendingColorTarget=null;
      notice='';
      update();
    }
    function chooseStickerColor(colorId){
      if(!pendingColorTarget)return;
      const color=Number(colorId);
      if(!SIDE_COLOR_IDS.includes(color))return reject('Choose one of the four side colors.');
      const target=pendingColorTarget;
      const current=target.piece==='corner'?model.cornerColors:model.edgeColors;
      if(Object.keys(current).some(face=>face!==target.face&&current[face]===color)){
        notice='This piece cannot have the same color on two stickers. Check the real sticker and choose again.';
        renderPrompt();
        return;
      }
      pendingColorTarget=null;
      if(target.piece==='corner')commit({cornerColors:{...model.cornerColors,[target.face]:color}});
      else commit({edgeColors:{...model.edgeColors,[target.face]:color}});
    }

    function resetPair(){
      // Ignore reset taps while a move is mid-animation; otherwise stop autoplay,
      // clear the old playback, and restore the solved reference cube for the next scan.
      if(playbackBusy)return;
      stopPlaybackAuto();
      playback=null;
      model=resetPairModel(model);
      pendingColorTarget=null;history=[];
      notice='';
      view.caseRef=null;
      view.setState(E.solved());
      update();
    }
    function resetCalibration(){
      stopPlaybackAuto();playback=null;
      model=modelFor('FR');pendingColorTarget=null;history=[];notice='';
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
      const slot=playback.slot;
      const preview=buildPlaybackPreview(model,slot);
      // Keep caseRef unset: CubeView's generic case highlighter normalizes a complete cube,
      // but this deliberately reconstructed preview only contains a valid target pair.
      view.caseRef=null;
      view.setDecor(preview.decor);
      view.setState(preview.state);
      return preview.state;
    }
    function refreshPlaybackSlotHighlight(){
      if(!playback)return;
      const target=E.SLOT_DEFS[playback.slot];
      view.setDecor({slot:true,slotSlots:new Set(E.cubieSlots(target.corner).concat(E.cubieSlots(target.edge)))});
    }
    function switchToSuggestedSlot(physicalSlot){
      if(!PHYSICAL_SLOTS.includes(physicalSlot))return;
      const canonical=physicalSlotToCanonical(physicalSlot,model.orientationQ||0);
      const alternative=findAlternativeMatches(model);
      if(!alternative.some(candidate=>candidate.slot===canonical))return;
      history.push({...model});
      model={...model,physicalSlot,slot:canonical};
      notice='';
      update();
    }
    function startPlayback(){
      if(playbackBusy)return;
      const resolution=resolvePairSolution(model);
      if(!resolution){
        overlay.innerHTML=resultHTML(model);
        return;
      }
      try{
        const moves=resolution.moves;
        if(!moves.length)throw new Error('The selected pair is already solved.');
        playback={match:resolution.match,relatedCase:resolution.relatedCase,source:resolution.source,slot:resolution.slot,moves,index:0,initialState:null,playing:false,userConfirmed:false,error:''};
        playback.initialState=playbackState();
        renderPlayback();
      }catch(error){
        playback=null;
        overlay.innerHTML=
          '<div class="ov rc-result rc-result-warn">'+
            '<div class="rc-case-heading"><span>PLAYBACK ERROR</span><b>Could not prepare this algorithm</b></div>'+
            '<div class="rc-playback-error">'+esc(error.message||'Unknown error')+'</div>'+
            '<button type="button" class="btn ghost" data-action="restart">Start over</button>'+
          '</div>';
      }
    }
    function playbackSolved(){
      if(!playback)return false;
      return E.facts(view.state,playback.slot).inSlotSolved&&(playback.source!=='generated'||crossIsSolved(view.state));
    }
    function renderPlayback(){
      if(!playback||!alive)return;
      const total=playback.moves.length,index=playback.index;
      const complete=index>=total,solved=complete&&playbackSolved();
      const move=complete?'DONE':playback.moves[index];
      const progress=Math.round(index/Math.max(1,total)*100);
      const error=playback.error?'<div class="rc-playback-error">'+esc(playback.error)+'</div>':'';
      const next=complete
        ?'<div class="rc-playback-finish '+(solved?'good':'warn')+'">'+
          (solved?'Virtual pair solved; the cross stayed solved in the model. Copy these turns only if your physical cross is already solved.':'The move sequence ended, but the pair did not validate. Restart the demo.')+
          '</div>'
        :'<div class="rc-playback-current"><small>MOVE '+(index+1)+' / '+total+'</small><b>'+esc(move)+'</b></div>';
      overlay.innerHTML=
        '<div class="ov rc-result rc-playback">'+
          '<div class="rc-playback-title"><div><span>'+esc(playback.source==='library'?(playback.match.case.classId||playback.match.case.id):'GENERATED · '+playback.slot)+'</span><b>'+esc(playback.source==='library'?playback.match.case.name:'Cross-safe if cross is solved')+'</b></div><small>'+index+'/'+total+'</small></div>'+
          '<div class="rc-playback-alg">'+playback.moves.map((m,i)=>'<span class="'+(i<index?'done':i===index?'current':'')+'">'+esc(m)+'</span>').join('')+'</div>'+
          '<div class="rc-playback-progress"><i style="width:'+progress+'%"></i></div>'+
          next+error+
          '<div class="rc-playback-actions">'+
            '<button type="button" class="btn ghost" data-action="previous" '+(index===0||playbackBusy?'disabled':'')+'>Back</button>'+
            '<button type="button" class="btn primary" data-action="next" '+(complete||playbackBusy?'disabled':'')+'>Next move</button>'+
            '<button type="button" class="btn ghost" data-action="auto" '+(playbackBusy?'disabled':'')+'>'+(playback.playing?'Pause':'Auto')+'</button>'+
          '</div>'+
          '<div class="rc-playback-footer">'+
            '<button type="button" data-action="reset-playback" '+(playbackBusy?'disabled':'')+'>Restart</button>'+
            '<button type="button" data-action="close-playback" '+(playbackBusy?'disabled':'')+'>Back to pair</button>'+
            (playback.match?'<a href="#/learn/case/'+encodeURIComponent(playback.match.case.id)+'">Lesson</a>':playback.relatedCase?'<a href="#/learn/case/'+encodeURIComponent(playback.relatedCase.id)+'">Related example (different orientation): '+esc(playback.relatedCase.name)+'</a>':'')+
          '</div>'+
        '</div>';
    }
    function onOverlayClick(event){
      const target=event.target&&event.target.closest?event.target:null;
      if(!target)return;
      const speedButton=target.closest('button[data-speed]');
      const actionButton=target.closest('button[data-action]');
      const button=speedButton||actionButton;
      if(!button||!overlay.contains(button)||button.disabled)return;
      event.preventDefault();
      event.stopPropagation();
      try{
        if(speedButton){
          playbackSpeed=speedButton.dataset.speed==='slow'?720:speedButton.dataset.speed==='fast'?240:420;
          renderPlayback();
          return;
        }
        switch(actionButton.dataset.action){
          case 'start-playback': startPlayback(); break;
          case 'pick-color': chooseStickerColor(actionButton.dataset.color); break;
          case 'switch-slot': switchToSuggestedSlot(actionButton.dataset.slot); break;
          case 'restart': resetCalibration(); break;
          case 'previous': stepPlaybackBack(); break;
          case 'next': stepPlaybackForward(); break;
          case 'auto': togglePlaybackAuto(); break;
          case 'reset-playback': restartPlayback(); break;
          case 'close-playback': closePlayback(); break;
          case 'confirm-done':
            if(playback){playback.userConfirmed=true;renderPlayback();}
            break;
        }
      }catch(error){
        if(playback){
          playback.playing=false;playback.error=error.message||'Playback action failed.';renderPlayback();
        }else{
          overlay.innerHTML='<div class="ov rc-result rc-result-warn"><b>Could not start playback</b><div class="rc-playback-error">'+esc(error.message||'Unknown error')+'</div></div>';
        }
      }
    }
    async function stepPlaybackForward(){
      if(!playback||playbackBusy||playback.index>=playback.moves.length)return;
      playbackBusy=true;stopPlaybackAuto();renderPlayback();
      try{
        await view.move(playback.moves[playback.index],playbackSpeed);
        refreshPlaybackSlotHighlight();
        playback.index++;playback.error='';
      }catch(error){
        playback.error=error.message||'Could not animate this move.';playback.playing=false;
      }finally{playbackBusy=false;renderPlayback();}
    }
    async function stepPlaybackBack(){
      if(!playback||playbackBusy||playback.index<=0)return;
      playbackBusy=true;stopPlaybackAuto();renderPlayback();
      try{
        await view.move(E.invMove(playback.moves[playback.index-1]),playbackSpeed);
        refreshPlaybackSlotHighlight();
        playback.index--;playback.error='';
      }catch(error){playback.error=error.message||'Could not reverse this move.';}
      finally{playbackBusy=false;renderPlayback();}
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
        refreshPlaybackSlotHighlight();
        playback.index++;playback.error='';
      }catch(error){playback.error=error.message||'Could not animate this move.';playback.playing=false;}
      finally{playbackBusy=false;renderPlayback();}
    }
    function restartPlayback(){
      if(!playback||playbackBusy)return;
      stopPlaybackAuto();view.setState(playback.initialState);
      refreshPlaybackSlotHighlight();
      playback.index=0;playback.userConfirmed=false;renderPlayback();
    }
    function closePlayback(){
      if(playbackBusy)return;
      stopPlaybackAuto();playback=null;view.caseRef=null;
      view.setState(E.solved());
      update();
    }
    function onStickerTap(index,event){
      if(!alive||dragged||playback||progressStep(model)===9)return;
      const pos=E.SLOTS[index].pos;
      const name=E.pieceName(pos);
      const face=faceOfNormal(E.SLOTS[index].normal);
      const dimensions=pos.filter(value=>value!==0).length;
      const stickerColor=E.colorOfId(view.state[index]);
      const step=progressStep(model);
      if(step===0){
        if(dimensions!==1)return reject('Tap a colored center sticker, not a corner or edge.');
        const frontFace=E.FACE_LETTERS[stickerColor];
        if(!Object.prototype.hasOwnProperty.call(FRONT_ROTATIONS,frontFace))return reject('Keep yellow on top and choose one of the four side centers.');
        const q=FRONT_ROTATIONS[frontFace];
        return commit({frontCenterFace:frontFace,rightCenterFace:null,orientationQ:q,slot:physicalSlotToCanonical(model.physicalSlot,q)});
      }
      if(step===1){
        if(dimensions!==1)return reject('Tap the center sticker on the right side of your real cube.');
        const rightFace=E.FACE_LETTERS[stickerColor];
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
        return commit({whiteFace:face,cornerColors:{[face]:3}});
      }
      if(step>=5){
        if(pendingColorTarget)return reject('Choose the actual sticker color from the color buttons above.');
        const target=nextStickerColorTarget(model);
        if(!target)return reject('All sticker colors have already been entered.');
        if(name!==target.pieceName)return reject('Tap the selected '+target.piece+' piece.');
        if(face!==target.face)return reject('Tap the '+target.face+' sticker on the selected '+target.piece+'.');
        pendingColorTarget=target;
        notice='';
        renderPrompt();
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

  function runGeneratedSolverSelfTest(){
    const failures=[];
    const model={
      physicalSlot:'FR',slot:'FR',orientationQ:0,
      frontCenterFace:'F',rightCenterFace:'R',
      cornerPos:'UFR',edgePos:'UB',whiteFace:'F',
      cornerColors:{F:3,U:2,R:1},
      edgeColors:{U:1,B:2}
    };
    const rawMatch=findMatch(model);
    const resolution=resolvePairSolution(model);
    if(!resolution)failures.push('The UFR/UB White-Blue-Red / Red-Blue input did not resolve.');
    if(resolution&&resolution.source!=='generated')failures.push('The UFR/UB screenshot state must not be mislabeled as a library algorithm.');
    if(resolution&&resolution.relatedCase&&resolution.relatedCase.id!=='f2l-31')failures.push('The closest related library pattern should be F2L 31.');
    const initial=previewState(model);
    const result=resolution?E.applySeq(initial,resolution.moves):initial;
    const pairSolved=E.facts(result,'FR').inSlotSolved;
    const crossSolved=crossIsSolved(result);
    if(!pairSolved)failures.push('The generated sequence did not solve the FR pair.');
    if(!crossSolved)failures.push('The generated sequence did not preserve the solved cross.');
    if(resolution&&resolution.moves.join(' ')!=="F U' F2 U' F")failures.push('The expected five-move cross-preserving solution changed: '+resolution.moves.join(' '));
    return {source:resolution&&resolution.source||null,rawMatch:rawMatch&&rawMatch.case.id||null,relatedCase:resolution&&resolution.relatedCase&&resolution.relatedCase.id||null,moves:resolution&&resolution.moves||[],pairSolved,crossSolved,failures};
  }
  const GENERATED_SOLVER_SELF_TEST=runGeneratedSolverSelfTest();
  if(GENERATED_SOLVER_SELF_TEST.failures.length)console.warn('Real Cube generated solver self-test failed:',GENERATED_SOLVER_SELF_TEST.failures);

  window.RealF2L={render,caseCount:CORE_CASES.length,signatureSelfTest:SIGNATURE_SELF_TEST,orientationSelfTest:ORIENTATION_SELF_TEST,physicalStickerColorSelfTest:PHYSICAL_STICKER_COLOR_SELF_TEST,slotInferenceSelfTest:SLOT_INFERENCE_SELF_TEST,playbackSelfTest:PLAYBACK_SELF_TEST,resetSelfTest:RESET_SELF_TEST,generatedSolverSelfTest:GENERATED_SOLVER_SELF_TEST};
})();