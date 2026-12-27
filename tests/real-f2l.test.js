const assert = require('node:assert/strict');
const fs = require('node:fs');

global.window = global;
global.Engine = require('../engine.js');
global.Logic = require('../logic.js');

require('../real-f2l.js');

assert.deepEqual(global.Engine.COLOR_NAMES, ['Yellow','Red','Blue','White','Orange','Green'], 'All cubes should use blue front and green back centers');
assert.deepEqual(global.Engine.COLOR_LETTERS, ['Y','R','B','W','O','G'], 'Cube face labels should follow the swapped blue/green scheme');

const result = global.RealF2L.signatureSelfTest;
const orientation = global.RealF2L.orientationSelfTest;
const playback = global.RealF2L.playbackSelfTest;
const inference = global.RealF2L.slotInferenceSelfTest;
const reset = global.RealF2L.resetSelfTest;
const stickerColors = global.RealF2L.physicalStickerColorSelfTest;
const generatedSolver = global.RealF2L.generatedSolverSelfTest;
assert.ok(result, 'Real Cube F2L signature self-test should be exposed');
assert.equal(result.cases, 41, 'The recognition index should include all 41 core F2L cases');
assert.equal(result.slots, 4, 'Recognition should normalize all four F2L slots');
assert.deepEqual(result.failures, [], 'Every core F2L case should round-trip through the pair signature');

assert.ok(orientation, 'Center orientation self-test should be exposed');
assert.ok(playback, 'Algorithm playback self-test should be exposed');
assert.ok(inference, 'Automatic target-slot inference self-test should be exposed');
assert.ok(reset, 'Reset-state self-test should be exposed');
assert.ok(stickerColors, 'Exact physical sticker-color self-test should be exposed');
assert.ok(generatedSolver, 'Cross-preserving generated pair solver self-test should be exposed');
assert.equal(orientation.orientations, 4, 'All four horizontal cube orientations should be supported');
assert.equal(orientation.slotMappings, 16, 'All 4 physical slots should map correctly in each orientation');
assert.deepEqual(orientation.failures, [], 'Every physical Front/Right center pair should normalize correctly');
assert.equal(orientation.exactColorCases, 656, 'Exact sticker-color recognition should cover 41 cases × 4 slots × 4 center orientations');
assert.equal(playback.cases, 41, 'Playback should cover all standard F2L cases');
assert.equal(playback.slots, 4, 'Playback should support all four F2L slots');
assert.equal(playback.checks, 164, 'Playback should verify all case and slot combinations');
assert.deepEqual(playback.failures, [], 'Every transformed algorithm should solve its reconstructed target pair');
assert.equal(inference.checks, 492, 'All cases should recover from each of the three wrong slot choices');
assert.deepEqual(inference.failures, [], 'The matcher must never silently return or play another slot');
assert.equal(reset.checks, 16, 'Reset should preserve every physical slot in all four center orientations');
assert.deepEqual(reset.failures, [], 'Reset should preserve slot/calibration while clearing only pair inputs');
assert.equal(stickerColors.fixtures, 1, 'The standard FR color reference fixture should be tested');
assert.equal(stickerColors.screenshot.slot, 'BR', 'The screenshot center calibration should map physical FR to canonical BR');
assert.equal(stickerColors.screenshot.match, 'f2l-09', 'The exact UBR/UF White-Green-Red / Green-Red screenshot pair must identify F2L 09');

assert.equal(stickerColors.wrongColorChecks, 8, 'Every wrong side-color mutation on the FR corner and edge should be rejected');
assert.deepEqual(stickerColors.failures, [], 'Exact physical sticker colors should recognize F2L 18 as FR and reject wrong colors');
assert.equal(generatedSolver.source, 'generated', 'The screenshot pair must use a generated exact-state solution rather than a false library match');
assert.equal(generatedSolver.rawMatch, null, 'The screenshot input must not be falsely accepted as the exact F2L 31 case');
assert.equal(generatedSolver.relatedCase, 'f2l-31', 'The result may link F2L 31 as a related example in a different orientation');
assert.deepEqual(generatedSolver.moves, ['F', "U'", 'F2', "U'", 'F'], 'The exact screenshot pair should have the five-move solution');
assert.equal(generatedSolver.pairSolved, true, 'The generated sequence must solve the selected FR pair');
assert.equal(generatedSolver.crossSolved, true, 'The generated sequence must preserve the solved cross');
assert.deepEqual(generatedSolver.failures, [], 'The generated solution must pass pair and cross verification');

console.log('Real Cube F2L tests passed: ' + result.cases + ' standard cases indexed across ' + result.slots + ' target slots.');


const realCubeSource = fs.readFileSync(require.resolve('../real-f2l.js'), 'utf8');
const indexHtml = fs.readFileSync(require.resolve('../index.html'), 'utf8');
assert.ok(realCubeSource.includes("overlay.addEventListener('click',onOverlayClick,true)"), 'Real Cube controls should use one persistent delegated click handler');
assert.ok(realCubeSource.includes('data-action="start-playback"'), 'The result should expose a guided algorithm action');
assert.ok(realCubeSource.includes("case 'start-playback': startPlayback(); break;"), 'The guided algorithm action should start the player');
assert.ok(realCubeSource.includes('async function stepPlaybackForward()'), 'The player should animate a move on demand');
assert.ok(realCubeSource.includes('function buildPlaybackPreview(model,slot)'), 'Playback must build its full renderer payload in a testable helper');
assert.ok(realCubeSource.includes('const preview=buildPlaybackPreview(model,slot)'), 'Playback must use the same tested preview builder at runtime');
assert.ok(realCubeSource.includes('view.setDecor(preview.decor)'), 'Playback must pass the complete tested decoration object to CubeView');
assert.ok(indexHtml.includes('real-f2l.js?v=real-cube-cross-preserving-pair-solver-cross-assumption-20261227'), 'The HTML must load the newly cache-busted Real Cube script');
assert.ok(realCubeSource.includes('function playbackPieceSlots(state,slot)'), 'Playback should locate the selected cubies without normalizing placeholder stickers');
assert.ok(realCubeSource.includes('function refreshPlaybackSlotHighlight()'), 'The fixed destination highlight should be refreshed after each move');
assert.ok(!realCubeSource.includes('new Set(E.targetPositions(state,slot))'), 'Playback initialization must not call full-cube normalization for a pair-only preview');
const previewBuilderBlock = realCubeSource.slice(realCubeSource.indexOf('function buildPlaybackPreview(model,slot)'), realCubeSource.indexOf('function sampleModelForCase'));
assert.ok(previewBuilderBlock.includes('const colorMap={}'), 'The tested preview builder must declare the colorMap passed to CubeView');
assert.ok(previewBuilderBlock.includes('slotSlots,colorMap'), 'The tested preview builder must include the selected pair and colorMap in the renderer payload');
assert.ok(!previewBuilderBlock.includes('colourMap'), 'The preview builder must not contain the old mismatched spelling');
const playbackStateBlock = realCubeSource.slice(realCubeSource.indexOf('function playbackState()'), realCubeSource.indexOf('function startPlayback()'));
assert.ok(playbackStateBlock.includes('const preview=buildPlaybackPreview(model,slot)'), 'Playback must use the tested preview builder');
assert.ok(playbackStateBlock.includes('view.setDecor(preview.decor)'), 'Playback must pass the tested renderer payload to CubeView');
assert.ok(!playbackStateBlock.includes('E.targetPositions('), 'Playback state must not use full-cube target normalization');
assert.ok(playbackStateBlock.includes('view.caseRef=null'), 'Playback must disable the renderer case highlighter that expects a complete cube');
const autoPlaybackBlock = realCubeSource.slice(realCubeSource.indexOf('async function stepPlaybackForwardAuto'), realCubeSource.indexOf('function restartPlayback'));
assert.ok(autoPlaybackBlock.includes('refreshPlaybackSlotHighlight()'), 'Auto playback must refresh the fixed destination without normalizing the whole cube');


assert.ok(realCubeSource.includes('function findMatchInSlot(model,slot)'), 'Matching should be available for an explicitly selected slot');
assert.ok(realCubeSource.includes('function findAlternativeMatches(model)'), 'Other-slot detections should be separated from the selected-slot match');
assert.ok(realCubeSource.includes('return selected?findMatchInSlot(model,selected):null;'), 'The primary matcher must only accept the selected slot');
assert.ok(realCubeSource.includes('data-action="switch-slot"'), 'Alternative slots should require an explicit user action');
assert.ok(realCubeSource.includes("case 'switch-slot': switchToSuggestedSlot(actionButton.dataset.slot); break;"), 'The explicit alternate-slot action should update the selected slot');
assert.ok(realCubeSource.includes('const displayAlgorithm=resolution.moves'), 'Visible notation must use the verified library or generated solution');
assert.ok(realCubeSource.includes('if(E.facts(after,slot).inSlotSolved&&(!crossIsSolved(state)||crossIsSolved(after)))'), 'A library algorithm may only be shown after its pair solution is validated');

assert.ok(realCubeSource.includes('function canonicalSlotToPhysical(slot,q)'), 'Suggested slots must map back to the physical orientation');
assert.ok(realCubeSource.includes("canonicalSlotToPhysical(canonical,test.q)!==physicalSlot"), 'All 16 physical/canonical slot mappings should round-trip in the orientation test');
assert.ok(realCubeSource.includes('TARGET SLOT MISMATCH'), 'The user should be warned when the selected slot does not match the entered pieces');
assert.ok(realCubeSource.includes('No algorithm will run until you correct the selected pieces'), 'A slot mismatch must explicitly block playback');
assert.ok(realCubeSource.includes('data-action="switch-slot"'), 'Changing to another slot must require a separate user tap');
assert.ok(realCubeSource.includes('const displayAlgorithm=resolution.moves'), 'Displayed moves must come from the validated resolution');

assert.ok(previewBuilderBlock.includes("mode:'full',blank:true"), 'Playback should render unrelated stickers as blank');
assert.ok(previewBuilderBlock.includes('E.cubieSlots(d.corner).concat(E.cubieSlots(d.edge))'), 'Playback should highlight the fixed destination corner and edge positions');
assert.ok(!previewBuilderBlock.includes('centres.has(id)'), 'Centers must not retain their colors during playback');
const refreshBlock=realCubeSource.slice(realCubeSource.indexOf('function refreshPlaybackSlotHighlight()'),realCubeSource.indexOf('function switchToSuggestedSlot'));
assert.ok(refreshBlock.includes('E.SLOT_DEFS[playback.slot]'), 'The destination highlight should use the selected slot');
assert.ok(!refreshBlock.includes('view.state'), 'The destination highlight must not follow the moving pair');


const resetBlock = realCubeSource.slice(realCubeSource.indexOf('function resetPair(){'), realCubeSource.indexOf('function resetCalibration()'));
assert.ok(resetBlock.includes('model=resetPairModel(model)'), 'Reset must rebuild the pair input model while preserving the selected slot and centers');
assert.ok(resetBlock.includes('view.caseRef=null'), 'Reset must clear any playback case reference');
assert.ok(resetBlock.includes('view.setState(E.solved())'), 'Reset must restore the virtual cube to its solved reference state');
const tapBlock = realCubeSource.slice(realCubeSource.indexOf('function onStickerTap(index,event)'), realCubeSource.indexOf('scene.addEventListener', realCubeSource.indexOf('function onStickerTap(index,event)')));
assert.ok(tapBlock.includes('const stickerColor=E.colorOfId(view.state[index])'), 'Center calibration must read the actual sticker color currently occupying the tapped position');
assert.ok(!tapBlock.includes('E.colorOfId(index)'), 'Center calibration must not assume sticker id equals facelet position after moves');


const colorMapHelperBlock = realCubeSource.slice(realCubeSource.indexOf('function modelColorMaps(model)'), realCubeSource.indexOf('function hasExactStickerColors(model,slot)'));
const physicalColorBlock = realCubeSource.slice(realCubeSource.indexOf('function hasExactStickerColors(model,slot)'), realCubeSource.indexOf('function findMatchInSlot'));
assert.ok(colorMapHelperBlock.includes('corner:model.cornerColors||{}'), 'The model helper must expose the actual corner face-to-color map');
assert.ok(colorMapHelperBlock.includes('edge:model.edgeColors||{}'), 'The model helper must expose the actual edge face-to-color map');
assert.ok(physicalColorBlock.includes('const maps=modelColorMaps(model)'), 'Matching must consume the exact physical color maps');
assert.ok(physicalColorBlock.includes('const corner=maps.corner,edge=maps.edge'), 'Matching must compare actual corner and edge color maps');
assert.ok(physicalColorBlock.includes('cornerSide.join(\',\')===expected.join(\',\')'), 'Corner colors must exactly equal the target slot colors');
assert.ok(physicalColorBlock.includes('edgeSide.join(\',\')===expected.join(\',\')'), 'Edge colors must exactly equal the target slot colors');
assert.ok(!realCubeSource.includes('function markerAssignments(model)'), 'The abstract W/A/B marker matcher must be removed');
assert.ok(!realCubeSource.includes('function signatureColors(markers,pair,swap)'), 'The guessed A/B color swapping must be removed');
assert.ok(realCubeSource.includes('function chooseStickerColor(colorId)'), 'The UI must record the actual selected sticker color');
assert.ok(realCubeSource.includes('case \'pick-color\': chooseStickerColor(actionButton.dataset.color); break;'), 'The physical color swatches must feed the recognition model');
assert.ok(realCubeSource.includes('STEP \'+(step+1)+\' / 9'), 'The input flow should guide users through all nine center, position and color inputs');
assert.ok(indexHtml.includes('real-f2l.js?v=real-cube-cross-preserving-pair-solver-cross-assumption-20261227'), 'The deployed HTML must load the exact-color recognition build');


assert.equal((realCubeSource.match(/case 'pick-color':/g)||[]).length, 1, 'The swatch click action should be registered exactly once');
assert.ok(realCubeSource.includes('function nextStickerColorTarget(model)'), 'The input flow must request each remaining corner and edge sticker face');
assert.ok(realCubeSource.includes('return Math.min(9,5+cornerAssigned+edgeAssigned)'), 'The result must wait for all four side sticker colors');
assert.ok(realCubeSource.includes('if(step===9)'), 'The result card should appear only after all nine inputs');
assert.ok(realCubeSource.includes('Object.keys(model.cornerColors||{})'), 'The cube should display the actual corner sticker colors entered');
assert.ok(realCubeSource.includes('Object.keys(model.edgeColors||{})'), 'The cube should display the actual edge sticker colors entered');
assert.ok(realCubeSource.includes('rc-color-error'), 'Incorrect duplicate-color choices should display a visible warning');

assert.ok(realCubeSource.includes('function findPairAndCrossSolution(state,slot,maxDepth=12,nodeLimit=100000)'), 'The fallback should search the selected pair while preserving the cross');
assert.ok(realCubeSource.includes('function resolvePairSolution(model)'), 'The trainer must validate library algorithms before displaying them');
assert.ok(realCubeSource.includes('F2L · GENERATED SOLUTION'), 'A generated result must not be mislabeled as a library case');
assert.ok(realCubeSource.includes('Cross-safe if cross is solved'), 'Generated playback should disclose the solved-cross precondition');

assert.ok(realCubeSource.includes('Assumes your cross is already solved.'), 'Generated algorithms must disclose that the physical cross is assumed solved');
assert.ok(realCubeSource.includes('Cross-safe if cross is solved'), 'Generated solution and playback labels must disclose the cross precondition');
assert.ok(realCubeSource.includes('Copy these turns only if your physical cross is already solved.'), 'Playback completion must repeat the physical cross precondition');
