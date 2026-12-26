// Cross stage: state-based goals and progress. Cross is intuitive, so it has no fixed algorithm list.
const CROSS_TRAINER = (() => {
  const KEY = 'cfop-cross.v1';
  const BASE_FACES = ['U','D','R','L','F','B'];
  const AXIS = { U:'y',D:'y',R:'x',L:'x',F:'z',B:'z' };
  let memory = null;
  function storage() {
    try {
      if (typeof localStorage === 'undefined') return null;
      const probe='__cross_probe';
      localStorage.setItem(probe,probe); localStorage.removeItem(probe);
      return localStorage;
    } catch (e) { return null; }
  }
  const store = storage();
  function load() {
    if (memory) return memory;
    let saved=null;
    try { saved=store ? JSON.parse(store.getItem(KEY)) : null; } catch (e) {}
    memory=Object.assign({v:1,attempts:[],seen:false},saved||{});
    if (!Array.isArray(memory.attempts)) memory.attempts=[];
    return memory;
  }
  function save() { try { if (store) store.setItem(KEY,JSON.stringify(load())); } catch(e) {} }
  function markSeen() { const d=load(); d.seen=true; save(); }
  function inspect(state) {
    const normalized=Engine.normalize(state);
    if (!normalized) return {valid:false,solved:0,total:4,edges:[]};
    const st=normalized.state;
    const edges=Engine.CROSS.map(pos=>{
      const slots=Engine.cubieSlots(pos);
      const colors=slots.map(Engine.colorOfId);
      const other=colors.find(c=>c!==3);
      const piece=Engine.locate(st,pos);
      const solved=slots.every(slot=>st[slot]===slot);
      const whiteSticker=piece.stickers.find(s=>s.color===3);
      const whiteFaceIndex=whiteSticker ? Engine.FACE_NORMALS.findIndex(n=>Engine.same(n,whiteSticker.normal)) : -1;
      return {
        target:Engine.pieceName(pos),
        current:Engine.pieceName(piece.pos),
        solved,
        otherColor:other,
        otherColorName:Engine.COLOR_NAMES[other]||'unknown',
        whiteFace:whiteFaceIndex>=0?Engine.FACE_LETTERS[whiteFaceIndex]:'?',
        whiteDown:!!whiteSticker && whiteSticker.normal[1]===-1
      };
    });
    const solved=edges.filter(edge=>edge.solved).length;
    return {valid:true,solved,total:4,complete:solved===4,edges};
  }
  function isSolved(state) { const result=inspect(state); return result.valid && result.complete; }
  function makeChallenge(length=20) {
    const count=Math.max(12,Math.min(30,Number(length)||20));
    let moves=[],lastAxis='';
    while (moves.length<count) {
      const face=BASE_FACES[Math.floor(Math.random()*BASE_FACES.length)];
      if (AXIS[face]===lastAxis) continue;
      lastAxis=AXIS[face];
      const suffix=['',"'",'2'][Math.floor(Math.random()*3)];
      moves.push(face+suffix);
    }
    const state=Engine.applySeq(Engine.solved(),moves);
    return {scramble:moves,state};
  }
  function recordAttempt(result) {
    const d=load();
    d.attempts.push({
      success:!!result.success,
      elapsedMs:Math.max(0,Number(result.elapsedMs)||0),
      moves:Math.max(0,Number(result.moves)||0),
      hinted:!!result.hinted,
      scrambleLength:Math.max(0,Number(result.scrambleLength)||0),
      ts:Date.now()
    });
    save();
  }
  function summary() {
    const d=load(), attempts=d.attempts, success=attempts.filter(a=>a.success);
    const times=success.map(a=>a.elapsedMs).filter(n=>n>0);
    const moves=success.map(a=>a.moves).filter(n=>n>0);
    return {
      attempts:attempts.length,successes:success.length,failures:attempts.length-success.length,
      accuracy:attempts.length?success.length/attempts.length:null,
      averageTime:times.length?times.reduce((a,b)=>a+b,0)/times.length:null,
      bestTime:times.length?Math.min(...times):null,
      averageMoves:moves.length?moves.reduce((a,b)=>a+b,0)/moves.length:null,
      studied:!!d.seen,last:attempts.length?attempts[attempts.length-1].ts:null
    };
  }
  function hint(state) {
    const result=inspect(state);
    if (!result.valid) return 'The cube state could not be read. Reset the challenge and try again.';
    const edge=result.edges.find(item=>!item.solved);
    if (!edge) return 'All four cross edges are solved and matched to their side centres.';
    return 'The white–'+edge.otherColorName.toLowerCase()+' edge belongs at '+edge.target+
      ' and is currently at '+edge.current+'. Plan a route that places white on D and '+
      edge.otherColorName.toLowerCase()+' toward its matching centre. Keep the cross edges you have already solved in place.';
  }
  function reset() { memory={v:1,attempts:[],seen:false}; save(); }
  function exportJSON() { return JSON.stringify(load(),null,2); }
  return {inspect,isSolved,makeChallenge,recordAttempt,summary,markSeen,hint,reset,exportJSON};
})();
if (typeof module !== 'undefined') module.exports = CROSS_TRAINER;
