import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';

const compiled = await build({
  entryPoints: ['src/scene3d/BehaviorController.ts'], bundle: true, format: 'esm', write: false,
});
const { BehaviorController } = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].contents).toString('base64')}`);
const advance = (pet, seconds) => {
  for (let elapsed = 0; elapsed < seconds; elapsed += 0.05) pet.update(0.05);
};

test('one idle song does not postpone sleep or immediately repeat', () => {
  const pet = new BehaviorController(() => 0);
  advance(pet, 15.1);
  assert.equal(pet.state, 'sing');
  advance(pet, 3.6);
  assert.equal(pet.state, 'idle');
  advance(pet, 11.4);
  assert.equal(pet.state, 'sleep');
});

test('uploaded song duration controls the state and ordinary input cannot interrupt it', () => {
  const pet = new BehaviorController(() => 1);
  pet.setSongDuration(4.8);
  pet.sing();
  advance(pet, 3.5);
  pet.work(); pet.touch(); pet.caw(); pet.anger();
  assert.equal(pet.grab(), false);
  assert.equal(pet.state, 'sing');
  advance(pet, 1.2);
  assert.equal(pet.state, 'sing');
  advance(pet, 0.15);
  assert.equal(pet.state, 'idle');
  pet.work();
  assert.equal(pet.state, 'work');
  pet.setSongDuration(6);
  pet.sing();
  advance(pet, 4.85);
  assert.equal(pet.state, 'idle', 'over-limit duration must not replace the valid clip duration');
});

test('typing enters work, then sleep wakes slowly before non-renewable anger', () => {
  const pet = new BehaviorController(() => 1);
  pet.work();
  assert.equal(pet.state, 'work');
  advance(pet, 0.8);
  assert.equal(pet.state, 'idle');
  pet.sing(); pet.work();
  assert.equal(pet.state, 'sing');
  advance(pet, 3.6);
  assert.equal(pet.state, 'idle');
  advance(pet, 30.1); pet.work();
  assert.equal(pet.state, 'waking');
  advance(pet, 0.6); pet.work();
  assert.equal(pet.state, 'waking');
  advance(pet, 0.7);
  assert.equal(pet.state, 'angry');
  for (let i = 0; i < 9; i++) { pet.work(); advance(pet, 1); }
  assert.equal(pet.state, 'idle');
});

test('petting gently wakes sleep and clears anger and accumulated pokes', () => {
  const pet = new BehaviorController(() => 1);
  advance(pet, 30.1); pet.touch();
  assert.equal(pet.state, 'happy');
  advance(pet, 1.3);
  assert.equal(pet.state, 'idle');
  for (let i = 0; i < 4; i++) pet.caw();
  assert.equal(pet.state, 'angry');
  pet.touch(); advance(pet, 1.3); pet.caw();
  assert.equal(pet.state, 'work');
});

test('only repeated double clicks within four seconds accumulate annoyance', () => {
  const pet = new BehaviorController();
  for (let i = 0; i < 4; i++) { pet.caw(); advance(pet, 5); }
  assert.equal(pet.state, 'idle');
});

test('shaken pet becomes dizzy while held, stays dizzy after landing, then becomes angry', () => {
  const pet = new BehaviorController();
  assert.equal(pet.grab(), true);
  pet.shake(1); advance(pet, 1);
  assert.equal(pet.state, 'dizzy');
  assert.equal(pet.held, true);
  assert.equal(pet.stunned, true);
  pet.release();
  advance(pet, 3.5);
  assert.equal(pet.state, 'dizzy');
  pet.work();
  assert.equal(pet.state, 'dizzy');
  advance(pet, 0.6);
  assert.equal(pet.state, 'angry');
  advance(pet, 8.1);
  assert.equal(pet.state, 'idle');
});

test('petting during dizzy recovery clears the future anger', () => {
  const pet = new BehaviorController();
  pet.grab(); pet.shake(1); pet.release(); pet.touch();
  advance(pet, 5);
  assert.equal(pet.state, 'idle');
});

test('privacy safely releases a held pet and timers do not restore stale poses', () => {
  const pet = new BehaviorController();
  pet.grab(); pet.setPrivacy(true);
  assert.equal(pet.held, false);
  assert.equal(pet.grab(), false);
  pet.setPrivacy(false); pet.anger(); pet.setPrivacy(true);
  advance(pet, 9); pet.setPrivacy(false);
  assert.equal(pet.state, 'idle');
});

test('preview remains fixed until automatic behavior is explicitly resumed', () => {
  const pet = new BehaviorController();
  pet.showPreview('sing'); advance(pet, 40); pet.work();
  assert.equal(pet.state, 'sing');
  pet.resume(); advance(pet, 1);
  assert.equal(pet.state, 'idle');
});

test('edge docked state blocks sleep, singing, caw, and grab while keeping work, touch, and anger expressions', () => {
  const pet = new BehaviorController(() => 0);
  pet.setEdgeDocked(true);
  assert.equal(pet.state, 'idle');
  advance(pet, 45);
  assert.equal(pet.state, 'idle');
  pet.sing();
  assert.equal(pet.state, 'idle');
  assert.equal(pet.grab(), false);
  pet.work();
  assert.equal(pet.state, 'work');
  pet.touch();
  assert.equal(pet.state, 'happy');
  pet.anger();
  assert.equal(pet.state, 'angry');
  pet.setPrivacy(true);
  advance(pet, 9);
  pet.work();
  assert.equal(pet.state, 'idle', 'secure input does not animate a docked bird');
  pet.setPrivacy(false);
  pet.work();
  assert.equal(pet.state, 'work', 'typing resumes without leaving the edge');
  pet.setEdgeDocked(false);
  assert.equal(pet.state, 'idle');
  assert.equal(pet.grab(), true);
  assert.equal(pet.state, 'grabbed');
});
