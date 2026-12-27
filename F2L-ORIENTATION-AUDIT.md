# F2L Orientation-First Audit

This audit derives classifications from the verified 58 F2L cube states in \`cases.js\`; it does not infer orientation from case names.

## Reference frame

Before classification, normalize the target slot to front-right:

- FR target: no whole-cube rotation.
- FL target: apply \`y'\` to the state.
- The same helper supports BR (\`y\`) and BL (\`y2\`) if cases for those slots are added later.

The white direction is the face normal of the white sticker on the target corner after that normalization. The learner should therefore hold their physical cube with the slot they are solving at front-right before comparing the case.

## White-sticker direction counts

| White sticker faces | Total cases | Core cases |
|---|---:|---:|
| Up | 14 | 10 |
| Front (toward solver) | 14 | 10 |
| Right | 15 | 11 |
| Left | 3 | 2 |
| Back (away from solver) | 9 | 5 |
| Down | 3 | 3 |
| **Total** | **58** | **41** |

All 58 verified cases were assigned to exactly one direction.

## Second classification: piece relationship

White direction is the first recognition cue, but is not sufficient by itself. The position of the matching edge and the corner-edge relationship must also be checked.

| Relationship after front-right normalization | Cases |
|---|---:|
| Connected pair on top | 9 |
| Separated on top | 17 |
| Adjacent, colours do not match | 12 |
| Corner in target slot | 9 |
| Edge in target slot | 6 |
| Both pieces in target slot | 5 |
| **Total** | **58** |

This is why the Learn screen displays both the white direction and the corner/edge relationship on each case.

## Recurring three-move segments

The following three-move segments occur inside these verified reference solutions. Counts are the number of distinct case algorithms containing the segment at least once.

| Segment | Verified cases containing it |
|---|---:|
| \`R U' R'\` | 23 |
| \`R U R'\` | 17 |
| \`F' U' F\` | 11 |
| \`U R U'\` | 10 |
| \`F' U F\` | 9 |
| \`R' U' R\` | 8 |
| \`U' R U\` | 8 |
| \`R U2 R'\` | 7 |

These are recurring movement patterns, not universal solutions. A matching trigger must still be selected using the full cube state and the target slot.

## Validation

- 58 / 58 verified case algorithms still pass the existing reference-goal validation.
- 58 / 58 canonicalized algorithms are valid engine moves and return their normalized states to the F2L goal.
- The six direction-specific learning queues were tested for start-at-first-case, next, resume, previous, and progress retention.
- The original A/B/C learning path and separate progress queues remain available.

## Teaching recommendation

Use white direction as the first grouping, then teach piece relationship as the second recognition step:

1. Align the target slot to front-right.
2. Find the target corner's white sticker direction.
3. Identify where the matching edge is: top, middle, or slot.
4. Determine whether the pieces are separated, connected, mismatched, or already in the slot.
5. Choose the familiar trigger only after these conditions are known.

The A/B/C grouping remains an alternate progression for learners who prefer to study preparation, pairing, and insertion as separate skills.
