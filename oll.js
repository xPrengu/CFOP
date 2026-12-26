// Verified OLL dataset and progress tracker.
// Main algorithms are based on J Perm's 57 OLL reference set.
// Wide and slice turns are expanded into this cube engine's verified primitive moves.
const OLL_DATA = (() => {
  const MOVE_EXPANSIONS = {"r":["L","x"],"r'":["L'","x'"],"r2":["L2","x2"],"l":["R","x'"],"l'":["R'","x"],"l2":["R2","x2"],"u":["D","y"],"u'":["D'","y'"],"u2":["D2","y2"],"d":["U","y'"],"d'":["U'","y"],"d2":["U2","y2"],"f":["B","z"],"f'":["B'","z'"],"f2":["B2","z2"],"b":["F","z'"],"b'":["F'","z"],"b2":["F2","z2"],"M":["R","L'","x'"],"M'":["R'","L","x"],"M2":["R2","L2","x2"],"E":["U","D'","y'"],"E'":["U'","D","y"],"E2":["U2","D2","y2"],"S":["F'","B","z"],"S'":["F","B'","z'"],"S2":["F2","B2","z2"]};
  const GROUPS = [
    { id:'oclL', label:'All edges oriented', short:'OCLL', description:'All four top edges are already oriented; finish the corners.', cases:[21,22,23,24,25,26,27] },
    { id:'t', label:'T-shape', description:'A T-shaped pattern of oriented stickers.', cases:[33,45] },
    { id:'square', label:'Square', description:'A square block of oriented stickers.', cases:[5,6] },
    { id:'p', label:'P-shape', description:'P-shaped oriented sticker patterns.', cases:[31,32,43,44] },
    { id:'w', label:'W-shape', description:'W-shaped oriented sticker patterns.', cases:[36,38] },
    { id:'fish', label:'Fish', description:'Fish-shaped last-layer patterns.', cases:[9,10,35,37] },
    { id:'knight', label:'Knight move', description:'Knight-move shaped patterns.', cases:[13,14,15,16] },
    { id:'awkward', label:'Awkward', description:'Asymmetric patterns that need careful recognition.', cases:[29,30,41,42] },
    { id:'big-lightning', label:'Big lightning', description:'Large lightning-bolt patterns.', cases:[39,40,49,50] },
    { id:'small-lightning', label:'Small lightning', description:'Small lightning-bolt patterns.', cases:[7,8,11,12] },
    { id:'c', label:'C-shape', description:'C-shaped oriented stickers.', cases:[34,46] },
    { id:'i', label:'I-shape', description:'A straight I-shaped pattern.', cases:[51,52,55,56] },
    { id:'l', label:'L-shape', description:'L-shaped oriented sticker patterns.', cases:[47,48,53,54,28,57] },
    { id:'dot', label:'Dot', description:'No top-layer edge or corner is oriented except the centre.', cases:[1,2,3,4,17,18,19,20] }
  ];
  const GROUP_BY_CASE = Object.fromEntries(GROUPS.flatMap(g => g.cases.map(n => [n,g.id])));
  const GROUP_META = Object.fromEntries(GROUPS.map(g => [g.id,g]));
  const TWO_LOOK_NAMES = {
    21:'H',22:'Pi',23:'Headlights',24:'Chameleon',25:'Bowtie',26:'Anti-Sune',27:'Sune'
  };
  const SOURCE_ALGORITHMS = ["R U2' R2' F R F' U2' R' F R F'","L F L' U2 R U2' R' U2 L F' L'","r' R2 U R' U r U2' r' U M'","l L2' U' L U' l' U2 l U' M'","l' U2 L U L' U l","r U2' R' U' R U' r'","r U R' U R U2' r'","l' U' L U' L' U2 l","R U R' U' R' F R2 U R' U' F'","r R2' U2 R U R' U R U R r'","S' U2 R U R' U R U2' R' S","M' R' U' R U' R' U2 R U' R r'","F U R U' R2' F' R U R U' R'","R' F R U R' F' R F U' F'","l' U' l L' U' L U l' U l","r U r' R U R' U' r U' r'","F R' F' R2 r' U R U' R' U' M'","r U R' U R U2' r2 U' R U' R' U2' r","r' R U R U R' U' M' R' F R F'","r U R' U' M2 U R U' R' U' M'","R U R' U R U' R' U R U2' R'","R U2' R2' U' R2 U' R2' U2' R","R2 D R' U2 R D' R' U2 R'","r U R' U' r' F R F'","F R' F' r U R U' r'","R U2' R' U' R U' R'","R U R' U R U2 R'","r U R' U' r' R U R U' R'","l D l' U l D' l2' U l U' l' U' l","r' D' r U' r' D r2 U' r' U r U r'","R' U' F U R U' R' F' R","L U F' U' L' U L F L'","R U R' U' R' F R F'","f R f' U' r' U' R U M'","R U2' R2' F R F' R U2' R'","L' U' L U' L' U L U L F' L' F","F R' F' R U R U' R'","R U R' U R U' R' U' R' F R F'","f' L F L' U' L' U L S","f R' F' R U R U' R' S'","R U R' U R U2 R' F R U R' U' F'","R' F R F' R' F R F' R U R' U' R U R'","R' U' F' U F R","F U R U' R' F'","F R U R' U' F'","R' U' R' F R F' U R","F R' F' R U2 R U' R' U R U2 R'","F R U R' U' R U R' U' F'","r U' r2' U r2 U r2' U' r","l' U l2 U' l2' U' l2 U l'","F U R U' R' U R U' R' F'","R' F' U' F U' R U R' U R","l' U' L U' L' U L U' L' U2 l","r U R' U R U' R' U R U2 r'","R' F U R U' R2' F' R2 U R' U' R","r U r' U R U' R' U R U' M' U' r'","R U R' U' M' U R U' r'"];
  const TOP_FACE = Engine.SLOTS.map((slot,index)=>({slot,index}))
    .filter(x=>x.slot.normal[1]===1)
    .sort((a,b)=>a.slot.pos[2]-b.slot.pos[2] || a.slot.pos[0]-b.slot.pos[0]);
  const TOP_CORNER_IDS = new Set(Engine.SLOTS.filter(s=>s.pos[1]===1 && s.pos[0]!==0 && s.pos[2]!==0)
    .flatMap(s=>Engine.cubieSlots(s.pos)));
  const TOP_EDGE_IDS = new Set(Engine.SLOTS.filter(s=>s.pos[1]===1 && (Math.abs(s.pos[0])+Math.abs(s.pos[2])===1))
    .flatMap(s=>Engine.cubieSlots(s.pos)));
  function parseAlgorithm(text) {
    const tokens=String(text||'').trim().split(/\s+/).filter(Boolean).map(t=>t.replace(/2'/g,'2'));
    if (!tokens.length) throw new Error('Enter an algorithm first.');
    return tokens.flatMap(token=>{
      if (Engine.MOVE_LIST.includes(token)) return [token];
      const expansion=MOVE_EXPANSIONS[token];
      if (expansion) return expansion.slice();
      throw new Error('Unsupported move: '+token);
    });
  }
  function topPattern(state) {
    return TOP_FACE.map(x=>Engine.colorOfId(state[x.index])===0?'#':'.').join('');
  }
  function topOriented(state) {
    return TOP_FACE.every(x=>Engine.colorOfId(state[x.index])===0);
  }
  const TOP_EDGE_FACE = TOP_FACE.filter(x=>x.slot.pos[1]===1 &&
    (Math.abs(x.slot.pos[0])+Math.abs(x.slot.pos[2])===1));
  function edgesOriented(state) {
    return TOP_EDGE_FACE.every(x=>Engine.colorOfId(state[x.index])===0);
  }
  function isGoal(state, c) {
    const normalized=Engine.normalize(state);
    if(!normalized || !Engine.isGoal(state)) return false;
    return c && c.type==='two-look-edge' ? edgesOriented(normalized.state) : topOriented(normalized.state);
  }
  function makeCase({id,name,number,group,algorithm,twoLookStep=null,type='full'}) {
    let tokens,moves,start,final,normalized;
    let error=null;
    try {
      tokens=String(algorithm).trim().split(/\s+/).filter(Boolean).map(t=>t.replace(/2'/g,'2'));
      moves=parseAlgorithm(algorithm);
      start=Engine.applySeq(Engine.solved(),Engine.invert(moves));
      final=Engine.applySeq(start,moves);
      normalized=Engine.normalize(final);
    } catch(e) { error=e.message; tokens=[];moves=[];start=Engine.solved();final=start;normalized=null; }
    const groupMeta=GROUP_META[group]||null;
    const verified=!!normalized && normalized.state.every((x,i)=>x===i) &&
      Engine.isGoal(start) && !topOriented(start);
    return {id,name,number,group,groupLabel:groupMeta?groupMeta.label:'2-Look edge orientation',
      description:groupMeta?groupMeta.description:'Orient the four top-layer edges to form the yellow cross.',
      algorithm:String(algorithm),tokens,moves,moveCount:tokens.length,start,final,pattern:topPattern(start),
      verified,error,twoLookStep,type,stage:'oll',source:'J Perm 57 OLL reference',
      beginner:twoLookStep!==null};
  }
  const cases=SOURCE_ALGORITHMS.map((algorithm,index)=>{
    const number=index+1, group=GROUP_BY_CASE[number];
    const name=TWO_LOOK_NAMES[number] ? 'OLL '+number+' · '+TWO_LOOK_NAMES[number] : 'OLL '+String(number).padStart(2,'0');
    return makeCase({id:'oll-'+String(number).padStart(2,'0'),name,number,group,algorithm,
      twoLookStep:number>=21&&number<=27?2:null});
  });
  const edgeCases=[
    makeCase({id:'oll-edge-line',name:'Edge orientation · Line',algorithm:"F R U R' U' F'",group:'two-look-edge',twoLookStep:1,type:'two-look-edge'}),
    makeCase({id:'oll-edge-l',name:'Edge orientation · L-shape',algorithm:"f R U R' U' f'",group:'two-look-edge',twoLookStep:1,type:'two-look-edge'}),
    makeCase({id:'oll-edge-dot',name:'Edge orientation · Dot',algorithm:"F R U R' U' F' f R U R' U' f'",group:'two-look-edge',twoLookStep:1,type:'two-look-edge'})
  ];
  const byId=id=>cases.find(c=>c.id===id)||edgeCases.find(c=>c.id===id)||null;
  const allVerified=()=>cases.filter(c=>c.verified);
  const twoLookCases=()=>edgeCases.concat(cases.filter(c=>c.twoLookStep===2));
  const groups=()=>GROUPS.map(g=>({...g,items:g.cases.map(n=>cases[n-1])}));
  const KEY='cfop-oll.v1';
  let memory=null;
  function storage(){try{if(typeof localStorage!=='undefined'){const probe='__oll_probe';localStorage.setItem(probe,probe);localStorage.removeItem(probe);return localStorage;}}catch(e){}return null;}
  const store=storage();
  function load(){
    if(memory)return memory;
    let saved=null;try{saved=store?JSON.parse(store.getItem(KEY)):null;}catch(e){}
    memory={v:1,attempts:[],seen:{},...(saved||{})};
    if(!Array.isArray(memory.attempts))memory.attempts=[];
    if(!memory.seen||typeof memory.seen!=='object')memory.seen={};
    return memory;
  }
  function save(){try{if(store)store.setItem(KEY,JSON.stringify(memory));}catch(e){}}
  function markSeen(id){const d=load();if(!d.seen[id]){d.seen[id]=Date.now();save();}}
  function recordAttempt(id,result){
    const d=load();d.attempts.push({caseId:id,success:!!result.success,hinted:!!result.hinted,task:result.task||'algorithm',
      elapsedMs:Number(result.elapsedMs)||0,ts:Date.now()});save();
  }
  function stats(id){
    const a=load().attempts.filter(x=>x.caseId===id);
    const recall=a.filter(x=>x.task!=='recognition'),recognition=a.filter(x=>x.task==='recognition');
    const recallOK=recall.filter(x=>x.success),noHint=recallOK.filter(x=>!x.hinted);
    const recognitionOK=recognition.filter(x=>x.success);
    return {attempts:a.length,successes:recallOK.length,failures:recall.length-recallOK.length,noHintSuccesses:noHint.length,
      algorithmAttempts:recall.length,algorithmAccuracy:recall.length?recallOK.length/recall.length:null,
      recognitionAttempts:recognition.length,recognitionSuccesses:recognitionOK.length,
      recognitionAccuracy:recognition.length?recognitionOK.length/recognition.length:null,
      mastery:noHint.length>=3?'Mastered':a.length?'Learning':'Not Started',last:a.length?a[a.length-1].ts:load().seen[id]||null,
      accuracy:recall.length?recallOK.length/recall.length:null};
  }
  function summary(){
    const items=cases.map(c=>stats(c.id)),mastered=items.filter(x=>x.mastery==='Mastered').length;
    const tried=items.filter(x=>x.attempts>0).length,attempts=load().attempts.filter(x=>cases.some(c=>c.id===x.caseId));
    const recall=attempts.filter(x=>x.task!=='recognition'),recognition=attempts.filter(x=>x.task==='recognition');
    const edge=edgeCases.map(c=>stats(c.id));
    return {total:cases.length,mastered,tried,attempts:attempts.length,
      accuracy:recall.length?recall.filter(x=>x.success).length/recall.length:null,
      recognitionAttempts:recognition.length,recognitionAccuracy:recognition.length?recognition.filter(x=>x.success).length/recognition.length:null,
      twoLookMastered:twoLookCases().filter(c=>stats(c.id).mastery==='Mastered').length,
      twoLookTotal:twoLookCases().length,edgeCases:edgeCases.length};
  }
  function reset(){memory={v:1,attempts:[],seen:{}};save();}
  function exportJSON(){return JSON.stringify(load(),null,2);}
  return {cases,edgeCases,allVerified,byId,groups,twoLookCases,parseAlgorithm,topPattern,topOriented,topCornerIds:TOP_CORNER_IDS,topEdgeIds:TOP_EDGE_IDS,
    stats,summary,markSeen,recordAttempt,reset,exportJSON,edgesOriented,isGoal,source:'J Perm — All 57 OLL reference algorithms'};
})();
if (typeof module !== 'undefined') module.exports = OLL_DATA;
