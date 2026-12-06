import assert from 'node:assert/strict';
import test from 'node:test';
import { createRoutine } from '../src/scene/routine.js';
import { workLineFor, syncLineFor, completeLineFor, personalities } from '../src/personalities.js';
import { workstationPosition } from '../src/layout.js';

const step = 1 / 30;

function addAgent(routine, id, role, index) {
  routine.add({ id, name: id, role }, index, ...workstationPosition(index));
}

test('every persona defines work, sync, and complete lines', () => {
  for (const [role, persona] of Object.entries(personalities)) {
    assert.ok(persona.workLines.length >= 3, `${role} has work lines`);
    assert.ok(persona.sync.length >= 3, `${role} has sync lines`);
    assert.ok(persona.complete.length >= 3, `${role} has complete lines`);
  }
});

test('workLineFor and syncLineFor are deterministic and non-empty', () => {
  const agent = { id: 'iris', role: 'Research' };
  const a = workLineFor(agent, 0);
  const b = workLineFor(agent, 0);
  assert.equal(a, b);
  assert.ok(a.length > 0);
  const c = workLineFor(agent, 1);
  assert.notEqual(a, c);
  const s = syncLineFor(agent, 0);
  assert.ok(s.length > 0);
});

test('completeLineFor returns a persona complete line', () => {
  const agent = { id: 'vector', role: 'Testing' };
  const line = completeLineFor(agent);
  assert.ok(line.length > 0);
  assert.ok(personalities.Testing.complete.includes(line));
});

test('a working agent narrates work lines in its voice', () => {
  const routine = createRoutine(() => 0.5, {});
  addAgent(routine, 'iris', 'Research', 0);
  routine.setStatus('iris', 'Working');
  let spoke = false;
  for (let frame = 0; frame < 120; frame++) {
    routine.update(frame * step, step, (agent, activity) => {
      if (agent.id === 'iris' && activity.line) spoke = true;
    });
  }
  assert.ok(spoke, 'the working agent speaks a work line at some point');
});

test('startSync gathers idle agents at the meeting table and they report', () => {
  const routine = createRoutine(() => 0.5, {});
  addAgent(routine, 'iris', 'Research', 0);
  addAgent(routine, 'vector', 'Testing', 1);
  const started = routine.startSync(0);
  assert.equal(started, true);
  let reported = 0;
  let listening = 0;
  for (let frame = 0; frame < 600; frame++) {
    const time = frame * step;
    routine.update(time, step, (agent, activity) => {
      if (!routine.startSync) return;
      if (activity.label === 'Reporting at the sync') reported++;
      if (activity.label === 'Listening at the sync') listening++;
    });
    if (reported > 0 && listening > 0) break;
  }
  assert.ok(reported > 0, 'at least one agent reports at the sync');
  assert.ok(listening > 0, 'at least one agent listens at the sync');
});

test('announce surfaces a line and clears after its duration', () => {
  const routine = createRoutine(() => 0.5, {});
  addAgent(routine, 'pixel', 'Design', 0);
  routine.announce('pixel', 'Done. It is ready.', 2);
  let spoke = false;
  let cleared = false;
  for (let frame = 0; frame < 120; frame++) {
    routine.update(frame * step, step, (agent, activity) => {
      if (agent.id === 'pixel' && activity.line === 'Done. It is ready.') spoke = true;
    });
  }
  assert.ok(spoke, 'the announced line appears');
  // After enough time the announcement expires and the agent stops speaking it.
  for (let frame = 0; frame < 120; frame++) {
    routine.update(120 * step + frame * step, step, (agent, activity) => {
      if (agent.id === 'pixel' && activity.line === 'Done. It is ready.') cleared = true;
    });
  }
  assert.equal(cleared, false, 'the announcement clears after its duration');
});

test('startSync returns false when no agents are idle', () => {
  const routine = createRoutine(() => 0.5, {});
  addAgent(routine, 'iris', 'Research', 0);
  routine.setStatus('iris', 'Working');
  assert.equal(routine.startSync(0), false);
});

test('startSync with a full office invites only as many agents as there are seats', () => {
  const routine = createRoutine(() => 0.5, {});
  const roles = ['Coding', 'Research', 'Testing', 'Design'];
  for (let index = 0; index < 8; index++) addAgent(routine, `agent-${index}`, roles[index % 4], index);
  assert.equal(routine.startSync(0), true);
  const seated = new Set();
  const wandering = new Set();
  for (let frame = 0; frame < 30 * 120; frame++) {
    routine.update(frame * step, step, (agent, activity) => {
      if (/sync/i.test(activity.label)) seated.add(agent.id);
      else if (agent.phase !== 'desk') wandering.add(agent.id);
    });
  }
  assert.equal(seated.size, 4, 'four agents fill the four meeting chairs');
  assert.ok([...wandering].some((id) => !seated.has(id)), 'uninvited agents keep their routine');
});
