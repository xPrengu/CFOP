const assert = require('node:assert/strict');
const fs = require('node:fs');

const Engine = require('../engine.js');
const F2L_CASES = require('../cases.js');
global.Engine = Engine;
global.F2L_CASES = F2L_CASES;
const Logic = require('../logic.js');
const ui = fs.readFileSync(require.resolve('../ui.js'), 'utf8');
const indexHtml = fs.readFileSync(require.resolve('../index.html'), 'utf8');

function sliceBetween(source, startText, endText) {
  const start = source.indexOf(startText);
  const end = source.indexOf(endText, start);
  assert.ok(start >= 0 && end > start, 'Expected helper boundaries: ' + startText);
  return source.slice(start, end);
}

const orientationModule = sliceBetween(ui, 'const F2L_WHITE_ORDER=', 'function caseCard(c)');
const practiceModule = sliceBetween(ui, "const pf = { stage: 'f2l'", 'let lastRandom = null;');

let difficulty = 'All';
const TestLogic = Object.create(Logic);
TestLogic.unlockedCases = () => Logic.verifiedCases();
TestLogic.settings = () => ({ difficulty });
TestLogic.levelUnlocked = () => true;

const helpers = new Function(
  'E', 'L',
  orientationModule + '\n' + practiceModule +
  '\nreturn { pf, poolCases, f2lCaseOrientation, f2lCanonicalAlgorithm, f2lSlotRotation, F2L_WHITE_ORDER };'
)(Engine, TestLogic);

const { pf, poolCases, f2lCaseOrientation, f2lCanonicalAlgorithm, f2lSlotRotation, F2L_WHITE_ORDER } = helpers;
const verified = Logic.verifiedCases();
assert.equal(verified.length, 58, 'All 58 verified F2L cases should be available to the test');
assert.equal(pf.groupBy, 'white', 'Practice should default to white-sticker orientation grouping');
assert.equal(pf.cat, 'all', 'Practice should initially include every white orientation');

const expectedCounts = { U: 14, F: 14, R: 15, L: 3, B: 9, D: 3 };
const allDirectionIds = [];
for (const face of F2L_WHITE_ORDER) {
  pf.stage = 'f2l';
  pf.type = 'random';
  pf.groupBy = 'white';
  pf.cat = 'white-' + face;
  const pool = poolCases();
  assert.equal(pool.length, expectedCounts[face], 'Expected verified case count for white ' + face);
  assert.ok(pool.every(c => f2lCaseOrientation(c).whiteFace === face),
    'Every case in the white ' + face + ' pool must match that normalized sticker direction');
  allDirectionIds.push(...pool.map(c => c.id));
}
assert.equal(new Set(allDirectionIds).size, 58, 'The six white-direction pools must not overlap');
assert.equal(allDirectionIds.length, 58, 'The six white-direction pools must cover every verified case');

pf.groupBy = 'white';
pf.cat = 'all';
const allWhiteCases = poolCases();
assert.equal(allWhiteCases.length, 58, 'All directions should include all verified cases');

pf.groupBy = 'abc';
pf.cat = 'all';
const allABCCases = poolCases();
assert.equal(allABCCases.length, 58, 'A/B/C grouping should retain the full case pool');
const abcCounts = {};
for (const group of ['A', 'B', 'C']) {
  pf.groupBy = 'abc';
  pf.cat = group;
  abcCounts[group] = poolCases().length;
}
assert.deepEqual(abcCounts, { A: 27, B: 22, C: 9 }, 'Original A/B/C practice groups must remain unchanged');

pf.groupBy = 'white';
pf.cat = 'white-U';
pf.type = 'level';
pf.level = '5';
const coreUp = poolCases();
assert.equal(coreUp.length, 10, 'Level 5 + White Up should include only the 10 matching core cases');
assert.ok(coreUp.every(c => c.core && f2lCaseOrientation(c).whiteFace === 'U'),
  'Level and orientation filters must compose correctly');

pf.type = 'selected';
pf.selected = new Set(verified.slice(0, 7).map(c => c.id));
const custom = poolCases();
assert.equal(custom.length, 7, 'Custom selection should remain independent of the orientation grouping');
assert.ok(custom.every(c => pf.selected.has(c.id)), 'Custom selection must only include checked cases');

difficulty = 'Beginner';
pf.type = 'random';
pf.groupBy = 'white';
pf.cat = 'white-F';
const beginners = poolCases();
assert.ok(beginners.every(c => c.difficulty === 'Beginner' && f2lCaseOrientation(c).whiteFace === 'F'),
  'Difficulty and white-direction filters must both be applied');

for (const c of verified) {
  const canonicalStart = Engine.applySeq(c.start, f2lSlotRotation(c.slot));
  const canonicalEnd = Engine.applySeq(canonicalStart, f2lCanonicalAlgorithm(c));
  assert.ok(Engine.isGoal(canonicalEnd), 'Canonical front-right algorithm must still solve ' + c.id);
}

assert.ok(ui.includes('data-practice-groupby="white"'), 'White direction grouping control should render');
assert.ok(ui.includes('data-practice-groupby="abc"'), 'A/B/C grouping control should remain available');
assert.ok(ui.includes("groupBy:pf.groupBy,group:pf.cat"), 'The selected orientation pool must be included in the practice route');
assert.ok(ui.includes("q.get('groupBy')") && ui.includes("q.get('group')"), 'The trainer route must restore its selected orientation pool');
assert.ok(ui.includes('front-right reference frame'), 'The practice prompt should explain the physical-cube reference frame');
assert.doesNotMatch(ui, /(?<!\$)\$\(\s*(['"])[^'"]+\1(?:\s*,\s*\$\([^)]*\))?\s*\)\s*\.\s*(?:forEach|map|filter|reduce)\s*\(/m, 'A single-element query must never be used as a collection');
assert.ok(indexHtml.includes('ui.js?v=f2l-practice-white-orientation-fix-20261228'), 'The corrected UI must have a fresh cache key');

console.log(JSON.stringify({
  verifiedCases: verified.length,
  directionCounts: expectedCounts,
  abcCounts,
  coreWhiteUp: coreUp.length,
  beginnerWhiteFront: beginners.length,
  canonicalAlgorithmsPassed: verified.length,
  result: 'PASS'
}, null, 2));
