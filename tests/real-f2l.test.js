const assert = require('node:assert/strict');

global.window = global;
global.Engine = require('../engine.js');
global.Logic = require('../logic.js');

require('../real-f2l.js');

const result = global.RealF2L.signatureSelfTest;
const orientation = global.RealF2L.orientationSelfTest;
assert.ok(result, 'Real Cube F2L signature self-test should be exposed');
assert.equal(result.cases, 41, 'The recognition index should include all 41 core F2L cases');
assert.equal(result.slots, 4, 'Recognition should normalize all four F2L slots');
assert.equal(result.orientations, 4, 'Center calibration should support all four horizontal orientations');
assert.deepEqual(result.failures, [], 'Every core F2L case should round-trip through the pair signature');

assert.ok(orientation, 'Center orientation self-test should be exposed');
assert.equal(orientation.orientations, 4, 'All four horizontal cube orientations should be supported');
assert.deepEqual(orientation.failures, [], 'Every physical Front/Right center pair should normalize correctly');

console.log('Real Cube F2L tests passed: ' + result.cases + ' standard cases indexed across ' + result.slots + ' target slots.');
