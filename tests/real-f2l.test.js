const assert = require('node:assert/strict');

global.window = global;
global.Engine = require('../engine.js');
global.Logic = require('../logic.js');

require('../real-f2l.js');

const result = global.RealF2L.signatureSelfTest;
assert.ok(result, 'Real Cube F2L signature self-test should be exposed');
assert.equal(result.cases, 41, 'The recognition index should include all 41 core F2L cases');
assert.equal(result.slots, 4, 'Recognition should normalize all four F2L slots');
assert.deepEqual(result.failures, [], 'Every core F2L case should round-trip through the pair signature');

console.log('Real Cube F2L tests passed: ' + result.cases + ' standard cases indexed across ' + result.slots + ' target slots.');
