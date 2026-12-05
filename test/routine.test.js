import assert from 'node:assert/strict';
import test from 'node:test';
import { hasClearSight, roomJunction, showRoom, workstationPosition, workroom } from '../src/layout.js';
import { officeClock, officeDaySeconds } from '../src/scene/office-clock.js';
import { lightLevels } from '../src/scene/lighting.js';
import { createRoutine, planFurnitureRoutes, recreation } from '../src/scene/routine.js';
import { footprint, pieces, placementError } from '../src/furniture.js';

const step = 1 / 30;

test('a furniture edit moves the interaction point and routes around its new footprint', () => {
  const table = pieces.billiards;
  const position = { x: table.x + 0.25, z: table.z, turns: 0 };
  const edits = { billiards: position };
  assert.equal(placementError('billiards', position, {}), '');
  assert.match(placementError('billiards', { x: 1.08, z: 6.05, turns: 0 }, {}), /entrance/);
  const destinations = planFurnitureRoutes(edits);
  assert.ok(destinations);
  const routine = createRoutine(() => 0.4, {}, { destinations });
  addAgent(routine, 'Vector', 'Testing', 2);
  routine.setStatus('Vector', 'Working');
  routine.update(0, step, () => {});
  routine.setStatus('Vector', 'Idle');
  const box = footprint(table, position);
  let played = false;
  for (let frame = 0; frame < 65 / step; frame++) {
    routine.update(90 + frame * step, step, (agent, activity) => {
      assert.ok(agent.x < box.left || agent.x > box.right || agent.z < box.top || agent.z > box.bottom);
      if (activity.label === 'Playing billiards') {
        assert.equal(agent.x, position.x);
        played = true;
      }
    });
  }
  assert.equal(played, true);
});

test('walls block greetings while door openings preserve line of sight', () => {
  const { doorX, south } = workroom;
  assert.equal(hasClearSight({ x: doorX, z: south - 0.5 }, { x: doorX, z: south + 0.5 }), true);
  assert.equal(hasClearSight({ x: doorX + 1.5, z: south - 0.5 }, { x: doorX + 1.5, z: south + 0.5 }), false);
  assert.equal(hasClearSight({ x: 4.8, z: 1.9 }, { x: 4.8, z: 2.5 }), false);
  assert.equal(hasClearSight({ x: 1, z: 1 }, { x: 2.5, z: 1 }), false);
  assert.equal(hasClearSight({ x: showRoom.east - 0.5, z: 6.34 }, { x: showRoom.east + 0.5, z: 6.34 }), false);
});

function addAgent(routine, id, role, index) {
  routine.add({ id, name: id, role }, index, ...workstationPosition(index));
}

test('the shared clock advances through the three work periods and starts a new day', () => {
  assert.deepEqual(officeClock(0), { day: 1, period: 'morning', periodIndex: 0, minuteOfDay: 540 });
  assert.equal(officeClock(90).period, 'midday');
  assert.equal(officeClock(180).period, 'afternoon');
  assert.equal(officeClock(285).minuteOfDay, 18 * 60 + 30);
  assert.deepEqual(officeClock(officeDaySeconds), { day: 2, period: 'morning', periodIndex: 3, minuteOfDay: 540 });
});

test('window light warms in the afternoon and shuts off after sunset', () => {
  assert.deepEqual(lightLevels(9 * 60), { warmth: 0, daylight: 1 });
  assert.deepEqual(lightLevels(16 * 60 + 45), { warmth: 1, daylight: 1 });
  assert.ok(lightLevels(17 * 60 + 30).daylight < 1);
  assert.deepEqual(lightLevels(18 * 60 + 30), { warmth: 1, daylight: 0 });
});

test('a bot falls back to its next scheduled activity if its first choice is reserved', () => {
  const routine = createRoutine(() => 0);
  addAgent(routine, 'Atlas', 'Coding', 0);
  addAgent(routine, 'Nova', 'Coding', 1);
  const firstDestinations = new Map();
  for (let time = 0; time < 7; time += step) {
    routine.update(time, step, (agent) => {
      if (agent.spot && !firstDestinations.has(agent.id)) firstDestinations.set(agent.id, agent.spot.action);
    });
  }
  assert.equal(firstDestinations.get('Atlas'), 'coffee');
  assert.equal(firstDestinations.get('Nova'), 'board');
});

test('the same personality picks different first activities in different periods', () => {
  for (const [time, action] of [[10, 'coffee'], [100, 'chat'], [190, 'arcade']]) {
    const routine = createRoutine(() => 0);
    addAgent(routine, 'Atlas', 'Coding', 0);
    routine.setStatus('Atlas', 'Working');
    routine.update(0, step, () => {});
    routine.setStatus('Atlas', 'Idle');
    routine.update(time, step, (agent) => assert.equal(agent.spot?.action, action));
  }
});

test('an agent can speak alone during a visit and still returns when assigned work', () => {
  const routine = createRoutine(() => 0);
  addAgent(routine, 'Iris', 'Research', 1);
  let heardRemark = false;
  let atDesk = false;
  for (let time = 0; time < 48; time += step) {
    if (heardRemark) routine.setStatus('Iris', 'Working');
    routine.update(time, step, (agent, activity) => {
      if (activity.line && agent.spot?.action === 'board') heardRemark = true;
      if (agent.status === 'Working') {
        assert.equal(activity.line, undefined);
        atDesk = agent.phase === 'desk';
      }
    });
  }
  assert.equal(heardRemark, true);
  assert.equal(atDesk, true);
});

test('the starter crew visits the new rooms and interactive hallway during the first morning', () => {
  const routine = createRoutine(() => 0.4);
  ['Coding', 'Research', 'Testing', 'Design'].forEach((role, index) => addAgent(routine, String(index), role, index));
  const visited = new Set();
  for (let frame = 0; frame < 90 / step; frame++) {
    routine.update(frame * step, step, (agent) => {
      if (agent.phase === 'visiting') visited.add(agent.spot.action);
    });
  }
  for (const action of ['exhibit', 'puzzle', 'lounge', 'directory', 'gallery']) assert.ok(visited.has(action), action);
});

test('break-room visitors play billiards and route around the table', () => {
  const routine = createRoutine(() => 0.4);
  const table = recreation.billiards;
  ['Coding', 'Research', 'Testing', 'Design'].forEach((role, index) => addAgent(routine, String(index), role, index));
  let played = false;
  for (let frame = 0; frame < 270 / step; frame++) {
    routine.update(frame * step, step, (agent, activity) => {
      const insideTable = Math.abs(agent.x - table.x) < table.width / 2 &&
        Math.abs(agent.z - table.z) < table.depth / 2;
      assert.equal(insideTable, false);
      if (activity.label === 'Playing billiards') played = true;
    });
  }
  assert.equal(played, true);
});

test('break-room fixtures receive arrival events for bot interactions', () => {
  const visits = new Set();
  let seed = 67;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  const routine = createRoutine(random, {}, { onVisit: (action) => visits.add(action) });
  ['Coding', 'Research', 'Testing', 'Design'].forEach((role, index) => addAgent(routine, String(index), role, index));
  for (let frame = 0; frame < 540 / step; frame++) routine.update(frame * step, step, () => {});
  for (const action of ['coffee', 'sofa', 'books', 'arcade', 'billiards', 'snacks', 'puzzle', 'lounge', 'magazine', 'lamp', 'plants']) {
    assert.ok(visits.has(action), action);
  }
});

test('Friday Show & Tell routes idle bots through the new doorway and keeps busy bots at their desks', () => {
  const routine = createRoutine(() => 0.4);
  const roles = ['Coding', 'Research', 'Testing', 'Design'];
  for (let index = 0; index < 8; index++) addAgent(routine, String(index), roles[index % roles.length], index);
  routine.setStatus('7', 'Working');
  const crossedDoor = new Set();
  const leftWorkroom = new Set();
  const occupied = new Set();
  const lines = new Set();
  let peakAttendance = 0;
  let desks = 0;
  for (let frame = 0; frame < 90 / step; frame++) {
    const time = 4 * officeDaySeconds + 180 + frame * step;
    occupied.clear();
    if (frame * step >= 68) {
      for (let index = 0; index < 8; index++) routine.setStatus(String(index), 'Working');
    }
    desks = 0;
    routine.update(time, step, (agent, activity) => {
      if (agent.z < workroom.south) assert.ok(agent.x > -11, 'Keep the old left-wall aisle clear');
      if (Math.abs(agent.z - workroom.south) < 0.1 && agent.phase === 'outbound' && agent.x < workroom.east) {
        assert.ok(Math.abs(agent.x - workroom.doorX) < workroom.doorWidth / 2);
        leftWorkroom.add(agent.id);
      }
      if (Math.abs(agent.z - roomJunction.z) < 0.1 &&
        agent.phase === 'outbound' && agent.spot?.room === 'the Show & Tell room') {
        assert.ok(Math.abs(agent.x - showRoom.northDoorX) < showRoom.northDoorWidth / 2);
        crossedDoor.add(agent.id);
      }
      if (agent.phase === 'desk') desks++;
      if (agent.id === '7') assert.equal(agent.phase, 'desk');
      if (activity.label === 'Presenting at Show & Tell' || activity.label === 'Watching Show & Tell') {
        assert.ok(!occupied.has(agent.spot));
        occupied.add(agent.spot);
        if (activity.line) lines.add(activity.line);
      }
    });
    peakAttendance = Math.max(peakAttendance, occupied.size);
  }
  assert.equal(crossedDoor.size, 7);
  assert.equal(leftWorkroom.size, 7);
  assert.equal(peakAttendance, 7);
  assert.equal(lines.size, 3);
  assert.equal(desks, 8);
});
