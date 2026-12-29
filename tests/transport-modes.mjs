import assert from "node:assert/strict";
import { createTransportModes } from "../src/transport-modes.js";
import { createPerformance, PULSES_PER_PHRASE } from "../src/performance.js";
import { CONTROL_DIVISION } from "../src/conductor.js";
import { TRACK_IDS, MAX_MANUAL_STEPS } from "../src/live-settings.js";

const modes = createTransportModes();
assert.deepEqual(modes.state, { auto: false, recurring: false, pending: false });
assert.equal(modes.pressRandom().type, "once");
assert.equal(modes.pressRandom().type, "none");
assert.deepEqual(modes.pressAuto(), { auto: true, recurring: true, pending: true });
modes.applied();
assert.deepEqual(modes.state, { auto: true, recurring: true, pending: false });
assert.deepEqual(modes.pressRandom(), { type: "recurring", enabled: false });
assert.deepEqual(modes.pressRandom(), { type: "recurring", enabled: true });
assert.deepEqual(modes.pressAuto(), { auto: false, recurring: false, pending: false });
assert.equal(modes.pressRandom().type, "once");
modes.applied();
assert.deepEqual(modes.pressAuto(), { auto: true, recurring: false, pending: false });
assert.deepEqual(modes.pressRandom(), { type: "recurring", enabled: true });

const interval = PULSES_PER_PHRASE * CONTROL_DIVISION;
let draws = 0;
const random = () => (++draws * 0.618033988749895) % 1;
const score = createPerformance(8, random, { auto: true, live: { autoRhythm: true, patterns: { keys: [1, 7], breath: [] } } });
let frame;
for (let t = 0; t < interval; t++) frame = score.tick(t);
assert.equal(draws, 0, "Auto and scheduled Sample & Hold never call RNG");
score.setAutoRandom(true);
const seeds = new Set(), slots = new Set(), densities = new Set();
for (let n = 1; n <= 24; n++) {
  const before = draws;
  frame = score.tick(n * interval);
  assert.equal(draws, before + 1, "Exactly one random draw on each boundary");
  assert.equal(frame.randomSource, "auto");
  assert.ok(frame.wasRandom && frame.autoRandom && frame.auto);
  assert.deepEqual(frame.profile.keys, [1, 7]);
  assert.deepEqual(frame.profile.breaths, []);
  assert.ok(frame.profile.rhythmDensity >= 0 && frame.profile.rhythmDensity <= 1);
  assert.ok(Math.abs(frame.profile.rhythmDensity - frame.form.density) <= 0.12000001);
  const grid = frame.generatedProfile;
  for (const key of ["keys", "strings", "breaths", "mineral"]) {
    assert.ok(grid[key].length <= MAX_MANUAL_STEPS);
    assert.equal(new Set(grid[key]).size, grid[key].length);
    assert.ok(grid[key].every(step => Number.isInteger(step) && step >= 0 && step < PULSES_PER_PHRASE));
  }
  assert.ok(grid.keys.length && grid.mineral.length, "Two generated sources always have events");
  assert.equal(new Set(grid.sampleSlots).size, 9);
  seeds.add(frame.seed); slots.add(grid.sampleSlots.join(",")); densities.add(grid.rhythmDensity);
  const stable = frame.profile;
  for (let t = n * interval + 1; t < (n + 1) * interval; t++) {
    frame = score.tick(t);
    assert.equal(frame.randomSource, null);
    assert.equal(frame.wasRandom, false);
    assert.equal(frame.profile, stable);
  }
  assert.equal(draws, before + 1, "No asynchronous random draw inside a sequence");
}
assert.equal(seeds.size, 24);
assert.ok(slots.size > 20 && densities.size > 20);
// A queued one-shot takes precedence over a simultaneous recurring draw.
score.randomize();
const queuedDraws = draws;
frame = score.tick(25 * interval);
assert.equal(frame.randomSource, "manual");
assert.equal(draws, queuedDraws);
score.setAutoRandom(false);
frame = score.tick(26 * interval);
assert.equal(frame.autoRandom, false);
assert.equal(frame.randomSource, null);
assert.equal(draws, queuedDraws);
score.setAutoRandom(true);
score.setAuto(false);
frame = score.tick(27 * interval);
assert.equal(frame.autoRandom, false);
assert.equal(draws, queuedDraws);
score.setAutoRandom(true);
assert.equal(score.tick(28 * interval).autoRandom, false, "Cannot engage recurring Random without Auto");
assert.equal(TRACK_IDS.length, 5);
console.log("PASS: separate Random/Auto controls, both button orders, 24 automatic random variations, manual rows, bounded density, priority, cancellation and five channels");
