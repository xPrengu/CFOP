// PLL algorithm database: 21 standard cases, grouped by permutation pattern.
// Main algorithms transcribed from J Perm's 3x3 PLL reference/video set.
const PLL_DATA = (() => {
  const MOVE_EXPANSIONS = {"r":["L","x"],"r'":["L'","x'"],"r2":["L2","x2"],"l":["R","x'"],"l'":["R'","x"],"l2":["R2","x2"],"u":["D","y"],"u'":["D'","y'"],"u2":["D2","y2"],"d":["U","y'"],"d'":["U'","y"],"d2":["U2","y2"],"f":["B","z"],"f'":["B'","z'"],"f2":["B2","z2"],"b":["F","z'"],"b'":["F'","z"],"b2":["F2","z2"],"M":["R","L'","x'"],"M'":["R'","L","x"],"M2":["R2","L2","x2"],"E":["U","D'","y'"],"E'":["U'","D","y"],"E2":["U2","D2","y2"],"S":["F'","B","z"],"S'":["F","B'","z'"],"S2":["F2","B2","z2"]};
  const DEFINITIONS=[["H","Edges only","M2 U M2 U2 M2 U M2"],["Z","Edges only","M' U (M2 U M2 U) M' U2 M2"],["Ua","Edges only","M2 U (M U2 M') U M2"],["Ub","Edges only","M2 U' (M U2 M') U' M2"],["Aa","Corner only","x L2 D2 (L' U' L) D2 (L' U L')"],["Ab","Corner only","x' L2 D2 (L U L') D2 L U' L"],["E","Corner only","x' (L' U L D') (L' U' L D) (L' U' L D') (L' U L D)"],["F","Adjacent corner swap","(R' U' F') R U R' U' R' F R2 U' R' U' R U R' U R"],["Ja","Adjacent corner swap","x R2 F R F' R U2 r' U r U2"],["Jb","Adjacent corner swap","(R U R' F') (R U R' U') R' F R2 U' R'"],["Ra","Adjacent corner swap","(R U' R' U') (R U R D) (R' U' R D') R' U2 R'"],["Rb","Adjacent corner swap","R2 F R (U R U' R') F' R U2 R' U2 R"],["T","Adjacent corner swap","(R U R' U') R' F R2 (U' R' U') (R U R' F')"],["Y","Diagonal corner swap","F (R U' R' U') (R U R' F') (R U R' U') (R' F R F')"],["V","Diagonal corner swap","R' U R' U' y R' F' R2 U' R' U R' F R F"],["Na","Diagonal corner swap","R U R' U (R U R' F' R U R' U' R' F R2 U' R') U2 R U' R'"],["Nb","Diagonal corner swap","R' (U R U' R') (F' U' F) (R U R' F) R' F' R U' R'"],["Ga","G permutation","R2 U R' U R' U' R U' R2 (U' D) R' U R D'"],["Gb","G permutation","R' U' R (U D') R2 U R' U R U' R U' R2 D"],["Gc","G permutation","R2 U' R U' R U R' U R2 (U D') R U' R' D"],["Gd","G permutation","R U R' (U' D) R2 U' R U' R' U R' U R2 D'"]];
  const TWO_LOOK = new Set(['H','Z','Ua','Ub','T','Y']);
  const GROUPS = [
    {id:'edges',label:'Edges only',description:'The four corners are already in place; only the top edges need to move.',cases:['H','Z','Ua','Ub']},
    {id:'corners',label:'Corners only',description:'Permute the top corners while preserving the oriented last layer.',cases:['Aa','Ab','E']},
    {id:'adjacent',label:'Adjacent corner swap',description:'Cases with adjacent top-corner swaps and their edge cycles.',cases:['F','Ja','Jb','Ra','Rb','T']},
    {id:'diagonal',label:'Diagonal corner swap',description:'Cases with diagonal corner swaps.',cases:['Y','V','Na','Nb']},
    {id:'gperms',label:'G permutations',description:'Four cases that permute both top corners and edges.',cases:['Ga','Gb','Gc','Gd']}
  ];
  const GROUP_BY_NAME=Object.fromEntries(GROUPS.flatMap(g=>g.cases.map(name=>[name,g.id])));
  const GROUP_META=Object.fromEntries(GROUPS.map(g=>[g.id,g]));
  const TWO_LOOK_ORDER=['T','Y','Ua','Ub','H','Z'];
  const SIDE_FACES=[[0,0,1],[1,0,0],[0,0,-1],[-1,0,0]];
  const CORNER_POS=[[1,1,1],[1,1,-1],[-1,1,-1],[-1,1,1]];
  const EDGE_POS=[[0,1,1],[1,1,0],[0,1,-1],[-1,1,0]];
  const TOP_SIDE_SLOTS=[...CORNER_POS,...EDGE_POS].map(pos=>
    Engine.SLOTS.filter(slot=>Engine.same(slot.pos,pos)&&slot.normal[1]===0).map(slot=>Engine.SLOTS.indexOf(slot)));
  function parseAlgorithm(text) {
    const clean=String(text||'').replace(/[()\[\]]/g,' ').replace(/2'/g,'2').trim();
    const tokens=clean.split(/\s+/).filter(Boolean);
    if(!tokens.length)throw new Error('Algorithm is empty.');
    return tokens.flatMap(token=>{
      if(Engine.MOVE_LIST.includes(token))return [token];
      const expansion=MOVE_EXPANSIONS[token];
      if(expansion)return expansion.slice();
      throw new Error('Unsupported PLL move: '+token);
    });
  }
  function topSidePattern(state) {
    return TOP_SIDE_SLOTS.map(indices=>indices.map(index=>Engine.colorOfId(state[index])).join('')).join('|');
  }
  function topFaceOriented(state) {
    return OLL_DATA.topOriented(state);
  }
  function isSolvedAfterAUF(state) {
    for(const auf of [[],['U'],['U2'],["U'"]]) {
      const normalized=Engine.normalize(Engine.applySeq(state,auf));
      if(normalized&&normalized.state.every((value,index)=>value===index))return true;
    }
    return false;
  }
  function makeCase([name,group,algorithm]) {
    let tokens,moves,start,final,normalized,error=null;
    try {
      tokens=String(algorithm).replace(/[()\[\]]/g,' ').replace(/2'/g,'2').trim().split(/\s+/).filter(Boolean);
      moves=parseAlgorithm(algorithm);
      start=Engine.applySeq(Engine.solved(),Engine.invert(moves));
      final=Engine.applySeq(start,moves);
      normalized=Engine.normalize(final);
    } catch(e) { error=e.message;tokens=[];moves=[];start=Engine.solved();final=start;normalized=null; }
    const verified=!!normalized&&normalized.state.every((value,index)=>value===index)&&
      Engine.isGoal(start)&&topFaceOriented(start)&&!isSolvedAfterAUF(start);
    const meta=GROUP_META[group];
    return {id:'pll-'+name.toLowerCase(),name:name+' Perm',shortName:name,number:DEFINITIONS.findIndex(x=>x[0]===name)+1,
      group,groupLabel:meta.label,description:meta.description,algorithm,tokens,moves,moveCount:tokens.length,start,final,
      pattern:topSidePattern(start),verified,error,twoLook:TWO_LOOK.has(name),twoLookOrder:TWO_LOOK_ORDER.indexOf(name),
      stage:'pll',source:'J Perm 3x3 PLL reference'};
  }
  const cases=DEFINITIONS.map(makeCase);
  const byId=id=>cases.find(c=>c.id===id)||null;
  const allVerified=()=>cases.filter(c=>c.verified);
  const twoLookCases=()=>TWO_LOOK_ORDER.map(name=>cases.find(c=>c.shortName===name)).filter(Boolean);
  const groups=()=>GROUPS.map(group=>({...group,items:group.cases.map(name=>cases.find(c=>c.shortName===name))}));
  const KEY='cfop-pll.v1';
  let memory=null;
  function storage(){try{if(typeof localStorage!=='undefined'){const probe='__pll_probe';localStorage.setItem(probe,probe);localStorage.removeItem(probe);return localStorage;}}catch(e){}return null;}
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
  function markSeen(id){const data=load();if(!data.seen[id]){data.seen[id]=Date.now();save();}}
  function recordAttempt(id,result){const data=load();data.attempts.push({caseId:id,success:!!result.success,hinted:!!result.hinted,task:result.task||'interactive',elapsedMs:Number(result.elapsedMs)||0,ts:Date.now()});save();}
  function stats(id){
    const attempts=load().attempts.filter(item=>item.caseId===id),success=attempts.filter(item=>item.success),unassisted=success.filter(item=>!item.hinted);
    return {attempts:attempts.length,successes:success.length,failures:attempts.length-success.length,noHintSuccesses:unassisted.length,
      mastery:unassisted.length>=3?'Mastered':attempts.length?'Learning':'Not Started',last:attempts.length?attempts[attempts.length-1].ts:load().seen[id]||null,
      accuracy:attempts.length?success.length/attempts.length:null};
  }
  function summary(){
    const statsList=cases.map(item=>stats(item.id)),mastered=statsList.filter(x=>x.mastery==='Mastered').length,tried=statsList.filter(x=>x.attempts>0).length;
    const attempts=load().attempts.filter(item=>cases.some(c=>c.id===item.caseId));
    return {total:cases.length,mastered,tried,attempts:attempts.length,accuracy:attempts.length?attempts.filter(x=>x.success).length/attempts.length:null,
      twoLookMastered:twoLookCases().filter(c=>stats(c.id).mastery==='Mastered').length,twoLookTotal:twoLookCases().length};
  }
  function reset(){memory={v:1,attempts:[],seen:{}};save();}
  function exportJSON(){return JSON.stringify(load(),null,2);}
  return {cases,allVerified,byId,groups,twoLookCases,parseAlgorithm,topSidePattern,topFaceOriented,isSolvedAfterAUF,makeCase,stats,summary,markSeen,recordAttempt,reset,exportJSON,
    source:'J Perm 3x3 PLL reference'};
})();
if(typeof module!=='undefined')module.exports=PLL_DATA;
