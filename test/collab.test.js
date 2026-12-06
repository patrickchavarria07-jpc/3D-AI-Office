import assert from 'node:assert/strict';
import test from 'node:test';
import { createRoutine } from '../src/scene/routine.js';
import { buildSyncScript, completeLineFor, listNames, personalities, syncLineFor, workLineFor } from '../src/personalities.js';
import { createSyncScheduler, planSyncTimes, syncGap, syncWindow } from '../src/sync-schedule.js';
import { workstationPosition } from '../src/layout.js';

const step = 1 / 30;

function addAgent(routine, id, role, index) {
  routine.add({ id, name: id, role }, index, ...workstationPosition(index));
}

test('every persona defines work, sync, and complete lines', () => {
  for (const [role, persona] of Object.entries(personalities)) {
    assert.ok(persona.workLines.length >= 3, `${role} has work lines`);
    assert.ok(persona.sync.length >= 6, `${role} has sync updates`);
    for (const kind of ['syncOpen', 'syncReact', 'syncReply', 'syncClose']) {
      assert.ok(persona[kind]?.length >= 3, `${role} has ${kind} lines`);
    }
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

test('startSync with a full office invites a random group that fits the table', () => {
  const roles = ['Coding', 'Research', 'Testing', 'Design'];
  for (const value of [0, 0.5, 0.99]) {
    const routine = createRoutine(() => value, {});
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
    assert.ok(seated.size >= 2 && seated.size <= 4, `between two and four agents attend (got ${seated.size})`);
    assert.ok([...wandering].some((id) => !seated.has(id)), 'uninvited agents keep their routine');
  }
});

test('a sync needs at least two idle agents', () => {
  const routine = createRoutine(() => 0.5, {});
  addAgent(routine, 'iris', 'Research', 0);
  addAgent(routine, 'vector', 'Testing', 1);
  routine.setStatus('vector', 'Working');
  assert.equal(routine.startSync(0), false);
});

test('sync dialogue addresses teammates by name and ends', () => {
  const routine = createRoutine(() => 0.3, {});
  const crew = [['Atlas', 'Coding'], ['Iris', 'Research'], ['Vector', 'Testing'], ['Pixel', 'Design']];
  crew.forEach(([name, role], index) => routine.add({ id: name.toLowerCase(), name, role }, index, ...workstationPosition(index)));
  assert.equal(routine.startSync(0), true);
  const lines = [];
  let finished = false;
  for (let frame = 0; frame < 30 * 200 && !finished; frame++) {
    routine.update(frame * step, step, (agent, activity) => {
      if (activity.line && lines.at(-1)?.line !== activity.line) lines.push({ speaker: agent.name, line: activity.line });
    });
    finished = lines.length > 0 && !routine.syncActive();
  }
  assert.ok(finished, 'the sync wraps up');
  assert.ok(lines.length >= 5, `several lines are spoken (got ${lines.length})`);
  const names = crew.map(([name]) => name);
  const named = lines.filter(({ speaker, line }) => names.some((name) => name !== speaker && line.includes(name)));
  assert.ok(named.length >= 3, 'speakers mention each other by name');
  assert.ok(lines.every(({ line }) => !/[{}]/.test(line)), 'no unfilled placeholders');
});

test('buildSyncScript opens, gives everyone a turn, and closes by name', () => {
  const speakers = [
    { id: 'a', name: 'Atlas', role: 'Coding' }, { id: 'i', name: 'Iris', role: 'Research' },
    { id: 'v', name: 'Vector', role: 'Testing' },
  ];
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let run = 0; run < 25; run++) {
    const script = buildSyncScript(speakers, random);
    assert.equal(script[0].speaker, speakers[0]);
    assert.ok(script[0].line.includes('Iris'), 'the host hands off to the next speaker');
    for (const agent of speakers) assert.ok(script.some(({ speaker }) => speaker === agent), `${agent.name} speaks`);
    const last = script.at(-1);
    assert.equal(last.speaker, speakers[0]);
    assert.ok(last.line.includes('Iris and Vector'), 'the host thanks everyone by name');
    assert.ok(script.every(({ line }) => line && !/[{}]/.test(line)));
    assert.equal(new Set(script.map(({ line }) => line)).size, script.length, 'no repeated lines');
  }
});

test('listNames joins names naturally', () => {
  assert.equal(listNames(['Iris']), 'Iris');
  assert.equal(listNames(['Iris', 'Pixel']), 'Iris and Pixel');
  assert.equal(listNames(['Iris', 'Vector', 'Pixel']), 'Iris, Vector, and Pixel');
});

test('syncLineFor fills names and skips lines it cannot fill', () => {
  const agent = { id: 'atlas', role: 'Coding' };
  for (let turn = 0; turn < 10; turn++) assert.ok(!/[{}]/.test(syncLineFor(agent, turn)));
  const named = Array.from({ length: 10 }, (_, turn) => syncLineFor(agent, turn, { prev: 'Iris', next: 'Pixel' }));
  assert.ok(named.some((line) => line.includes('Iris') || line.includes('Pixel')));
});

test('syncs are planned at random times within working hours', () => {
  for (let day = 1; day <= 10; day++) {
    const times = planSyncTimes(day, Math.random);
    assert.ok(times.length >= 1 && times.length <= 3);
    const end = day % 5 === 0 ? syncWindow.fridayEnd : syncWindow.end;
    for (const [index, minute] of times.entries()) {
      assert.ok(minute >= syncWindow.start && minute <= end, `minute ${minute} is in the window`);
      if (index) assert.ok(minute - times[index - 1] >= syncGap, 'syncs are spaced out');
    }
  }
});

test('the sync scheduler fires each planned time once and retries later', () => {
  const scheduler = createSyncScheduler(() => 0);
  assert.equal(scheduler.due(1, 540), false);
  assert.deepEqual(scheduler.upcoming, [syncWindow.start]);
  assert.equal(scheduler.due(1, syncWindow.start), true);
  assert.equal(scheduler.due(1, syncWindow.start + 1), false);
  scheduler.retry(syncWindow.start + 1);
  assert.equal(scheduler.due(1, syncWindow.start + 26), true);
  assert.equal(scheduler.due(2, 540), false, 'a new day gets a new plan');
  assert.equal(scheduler.upcoming.length, 1);
});
