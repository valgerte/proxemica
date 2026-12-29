import assert from "node:assert/strict";
import {
  createPerformance,
  sampleStep,
  sampleWindow,
  PULSES_PER_PHRASE,
} from "../src/performance.js";

const random = () => 0.32;
const score = createPerformance(8, random);
assert.deepEqual(
  Array.from({ length: 10 }, () => score.next().phraseIndex),
  [0, 1, 2, 3, 4, 5, 6, 7, 0, 1],
);
score.randomize();
const variation = score.next();
assert.notEqual(variation.phraseIndex, 1);
assert.notEqual(variation.profileIndex, 0);
assert.equal(variation.wasRandom, true);
const following = score.next();
assert.equal(following.phraseIndex, (variation.phraseIndex + 1) % 8);
assert.equal(following.profileIndex, 0);
assert.equal(following.wasRandom, false);
score.setAuto(true);
let previous = following;
for (let i = 0; i < 80; i++) {
  const next = score.next();
  assert.notEqual(next.phraseIndex, previous.phraseIndex);
  assert.notEqual(next.profileIndex, previous.profileIndex);
  assert.equal(next.auto, true);
  const steps = Array.from({ length: 9 }, (_, i) =>
    sampleStep(i, next.profile),
  );
  assert.equal(new Set(steps).size, 9);
  assert.ok(steps.every((step) => step >= 0 && step < PULSES_PER_PHRASE));
  previous = next;
}
score.setAuto(false);
assert.equal(score.next().profileIndex, 0);
assert.deepEqual(sampleWindow(40, { rate: 1, loop: false, fade: 0.15 }), {
  sourceSeconds: 2.4,
  audibleSeconds: 2.4,
  fade: 0.15,
});
const short = sampleWindow(0.08, { rate: 2, loop: false, fade: 2 });
assert.equal(short.audibleSeconds, 0.04);
assert.ok(short.fade <= 0.01);
assert.equal(
  sampleWindow(0.08, { rate: 0.5, loop: true, fade: 0.1 }).audibleSeconds,
  2.4,
);
assert.ok(sampleWindow(100, { rate: 0.25, loop: true, fade: 2 }).fade < 0.5);
assert.equal(sampleStep(9, variation.profile), -1);
console.log(
  "PASS: manual and automatic variation, wraparound, unique quantized sample slots, short, long and looped recording windows",
);
