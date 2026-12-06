import { buildSyncScript, makeIdleExchange, personalityFor, workLineFor } from '../personalities.js';
import { breakRoom, hallway, hasClearSight, meetingRoom, roomJunction, showRoom, workroom } from '../layout.js';
import { officeClock, officeWeekday } from './office-clock.js';
import { breakBounds, breakDoorLanes, movePoint, pieces, recreation } from '../furniture.js';
import { createFurnitureRouter } from './furniture-routes.js';

export { breakRoom };
export { recreation };
export const studioBoard = { x: -9.30, z: workroom.south + 0.18 };
export const deskSeat = { x: 0.03, z: 1.02 };
export const deskScreen = { x: -0.12, z: -0.254 };
export const deskFacing = Math.atan2(deskScreen.x - deskSeat.x, deskScreen.z - deskSeat.z);

const chatSpots = [
  { point: [-0.02, 9.42], approach: [0.50, 9.05], via: [0.50, 6.66], action: 'chat', room: 'break room', facing: Math.PI / 2, duration: 19, label: 'Taking a break' },
  { point: [1.23, 9.42], approach: [0.50, 9.05], via: [0.50, 6.66], action: 'chat', room: 'break room', facing: -Math.PI / 2, duration: 19, label: 'Taking a break' },
];
const showSeats = showRoom.seats.map(([x, z]) => ({
  point: [x, z], approach: [x - 0.72, z], room: 'the Show & Tell room',
  action: 'demo-seat', facing: -Math.PI / 2, duration: 9, pose: 'sitting', seatHeight: 0.68,
  label: 'Taking a seat in Show & Tell',
}));
const presenterSpot = {
  point: showRoom.presenter, approach: showRoom.presenter, room: 'the Show & Tell room',
  action: 'present', facing: Math.PI / 2, label: 'Presenting at Show & Tell',
};
const showSpots = new Set([presenterSpot, ...showSeats]);
const demoLines = [
  'Welcome to Friday Show & Tell. Let’s start with the display.',
  'I like that there’s room to try it before we leave.',
  'Good idea. Let’s keep it out here for the afternoon.',
];
const hallwayExchanges = [
  ['Have you seen the display by the hall?', 'I stopped there on my way in.', 'They change the pieces now and then.', 'I’ll take another look later.'],
  ['Heading to the south rooms?', 'In a minute. I was looking at the directory.', 'Show & Tell is straight through that wide door.', 'Good to know. See you there.'],
];
const spots = [
  ...chatSpots,
  { point: [6.05, recreation.coffeeZ + 0.92], approach: [5, recreation.coffeeZ + 0.92], action: 'coffee', room: 'break room', facing: Math.PI, duration: 8, label: 'Getting coffee', pose: 'coffee' },
  { point: [5.8, 9.38], approach: [4.65, 9.03], via: [4.65, breakRoom.aisleZ], action: 'sofa', room: 'break room', facing: Math.PI, duration: 12, label: 'Relaxing on the sofa', pose: 'sitting' },
  ...recreation.shelves.map(({ x, z, facingIn }, index) => ({
    pieceId: `books-${index}`,
    point: [x, z + (facingIn ? -0.77 : 0.86)],
    approach: facingIn ? [4.56, z - 0.77] : [x, breakRoom.aisleZ],
    via: facingIn ? [4.56, breakRoom.aisleZ] : undefined,
    action: 'books', room: 'break room', facing: facingIn ? 0 : Math.PI,
    duration: 10, label: 'Browsing the bookshelves', pose: 'reading',
  })),
  { point: [5.95, recreation.arcade.z], approach: [5.15, breakRoom.aisleZ], action: 'arcade', room: 'break room', facing: Math.PI / 2, duration: 11, label: 'Playing Orbit Club', pose: 'playing' },
  { point: [recreation.billiards.x, recreation.billiards.z - recreation.billiards.depth / 2 - 0.38], approach: [recreation.billiards.x, breakRoom.aisleZ], action: 'billiards', room: 'break room', facing: 0, duration: 13, label: 'Playing billiards', pose: 'playing' },
  { point: [-2.17, recreation.snacks.z], approach: [-2.17, breakRoom.aisleZ], action: 'snacks', room: 'break room', facing: -Math.PI / 2, duration: 7, label: 'Picking a snack' },
  { point: [recreation.puzzle.x, recreation.puzzle.z - 0.70], approach: [recreation.puzzle.x, breakRoom.aisleZ], action: 'puzzle', room: 'break room', facing: 0, duration: 12, label: 'Working on the tabletop puzzle', pose: 'playing' },
  { point: [recreation.lounge.x, recreation.lounge.z], approach: [recreation.lounge.x, 9.48], via: [-2.18, 9.48], entry: [-2.18, breakRoom.aisleZ], action: 'lounge', room: 'break room', facing: Math.PI, duration: 11, label: 'Sitting in the quiet nook', pose: 'sitting' },
  { point: [recreation.sideTable.x, recreation.sideTable.z - 0.71], approach: [-0.33, recreation.sideTable.z - 0.71],
    via: [-0.33, breakRoom.aisleZ], action: 'magazine', room: 'break room', facing: 0, duration: 10, label: 'Reading at the side table', pose: 'reading' },
  { point: [recreation.lamp.x, recreation.lamp.z - 0.64], approach: [0.50, 9.13],
    via: [0.50, breakRoom.aisleZ], action: 'lamp', room: 'break room', facing: 0, duration: 5, label: 'Adjusting the floor lamp', pose: 'playing' },
  ...recreation.plants.map(({ x, z }, index) => ({
    pieceId: `plants-${index}`,
    point: [x - 0.67, z], approach: index === 0 ? [x - 0.67, breakRoom.aisleZ] : [4.64, z],
    via: index === 0 ? undefined : [4.64, breakRoom.aisleZ],
    action: 'plants', room: 'break room', facing: Math.PI / 2, duration: 7, label: 'Checking on the plants',
  })),
  { point: showRoom.exhibit, approach: [showRoom.exhibit[0], 8.78], action: 'exhibit', room: 'the Show & Tell room', facing: 0, duration: 8, label: 'Browsing the demo display' },
  showSeats[0],
  { point: [hallway.galleryX, hallway.viewingZ], action: 'gallery', room: 'the hallway', facing: 0, duration: 7, label: 'Looking at the hallway gallery' },
  { point: [hallway.directoryX, hallway.viewingZ], action: 'directory', room: 'the hallway', facing: 0, duration: 6, label: 'Checking the office directory' },
  { point: [recreation.water.x - 0.73, recreation.water.z], action: 'water', room: 'the water station', facing: Math.PI / 2, duration: 7, label: 'Getting a glass of water', pose: 'water' },
  { point: [studioBoard.x, studioBoard.z + 0.56], action: 'board', room: 'the hallway', facing: Math.PI, duration: 7, label: 'Reading the studio board' },
  { point: [5.55, 1.49], approach: [meetingRoom.doorX, 2.94], via: [meetingRoom.doorX, 1.49], action: 'window', room: 'meeting room', facing: Math.PI, duration: 6, label: 'Looking toward the skyline' },
  { point: [meetingRoom.doorX, 1.47], approach: [meetingRoom.doorX, 2.94], action: 'meeting', room: 'meeting room', facing: Math.PI, duration: 8, label: 'Looking around the meeting room' },
  { point: [2.94, 3.80], action: 'walk', facing: Math.PI / 2, duration: 4, label: 'Looking around the office' },
];

// Seats around the meeting-room table for sync standups. Agents gather here
// to report on their work in their own voice. Positions match the four chairs
// built in environment.js, each facing the table center.
const syncSeats = [0, 1, 2, 3].map((i) => {
  const angle = Math.PI * i / 2;
  const seat = [meetingRoom.tableX + Math.sin(angle) * 1.68, meetingRoom.tableZ + Math.cos(angle) * 1.55];
  const facing = Math.atan2(meetingRoom.tableX - seat[0], meetingRoom.tableZ - seat[1]);
  return {
    point: seat, approach: [meetingRoom.doorX, 2.94], via: [meetingRoom.doorX, 1.49],
    action: 'sync', room: 'meeting room', facing, duration: 30,
    label: 'At the sync', pose: 'sitting', seatHeight: 0.68, sync: true,
  };
});

export function planFurnitureRoutes(edits) {
  if (!Object.keys(edits).some((id) => pieces[id] && !pieces[id].art)) return spots;
  const route = createFurnitureRouter(edits);
  const updated = [];
  for (const spot of spots) {
    if (spot.room !== 'break room') {
      updated.push(spot);
      continue;
    }
    const id = spot.pieceId ?? spot.action;
    const position = edits[id];
    const point = position ? movePoint(spot.point, pieces[id], position) : spot.point;
    const facing = spot.facing + (position?.turns ?? 0) * Math.PI / 2;
    const seated = spot.pose === 'sitting';
    const target = seated ? [
      point[0] + Math.sin(facing) * 0.92, point[1] + Math.cos(facing) * 0.92,
    ] : point;
    const routes = {};
    for (const lane of breakDoorLanes) {
      const path = route([lane, breakBounds.top + 0.30], target, seated ? { id, point } : undefined);
      if (!path) return null;
      routes[lane] = path;
    }
    updated.push({ ...spot, point, facing, routes });
  }
  return updated;
}

function deskExit(x, z, index) {
  const exit = [x + 0.72, z + 0.97];
  const doorX = workroom.doorX + (index % 2 === 0 ? -0.32 : 0.32);
  const insideWall = workroom.doorAisleZ;
  const approach = index % 4 < 2
    ? [[exit[0], workroom.crossAisleZ], [workroom.eastAisleX, workroom.crossAisleZ], [workroom.eastAisleX, insideWall]]
    : [[exit[0], insideWall]];
  return [exit, ...approach, [doorX, insideWall], [doorX, hallway.z]];
}

function pathTo(agent, spot) {
  const { laneX } = agent;
  const [entryX] = agent.exit.at(-1);
  if (spot.room === 'break room') {
    if (spot.routes) return [...agent.exit, [laneX, hallway.z], ...spot.routes[laneX]];
    const path = [...agent.exit, [laneX, hallway.z], [laneX, breakRoom.aisleZ]];
    if (spot.entry) path.push(spot.entry);
    if (spot.via) path.push(spot.via);
    return [...path, spot.approach, spot.point];
  }
  if (spot.room === 'the Show & Tell room') {
    const [approachX] = spot.approach;
    return [
      ...agent.exit, [entryX, hallway.z], [showRoom.northDoorX, hallway.z], [showRoom.northDoorX, showRoom.aisleZ],
      [approachX, showRoom.aisleZ], spot.approach, spot.point,
    ];
  }
  if (spot.room === 'the hallway') return [...agent.exit, [entryX, hallway.z], [spot.point[0], hallway.z], spot.point];
  if (spot.approach) {
    const path = [...agent.exit, [spot.approach[0], hallway.z], spot.approach];
    if (spot.via) path.push(spot.via);
    return [...path, spot.point];
  }
  return [...agent.exit, [spot.point[0], hallway.z], spot.point];
}

function isWalking(agent) {
  return agent.phase === 'outbound' || agent.phase === 'returning';
}

function walkingDirection(agent, path) {
  const target = path[agent.cursor];
  if (!target) return null;
  const dx = target[0] - agent.x;
  const dz = target[1] - agent.z;
  const distance = Math.hypot(dx, dz);
  return distance < 0.04 ? null : [dx / distance, dz / distance];
}

function canGreet(agent, time) {
  const inHall = agent.x > 0.35 && agent.x < 1.85 && agent.z > -0.5 && agent.z < 3.85;
  const inOpenOffice = agent.x > 0.2 && agent.x < 5.5 && agent.z > 2.7 && agent.z < roomJunction.z - 0.4;
  const inCentralHall = agent.x < roomJunction.x && agent.z > workroom.south + 0.25 && agent.z < roomJunction.z - 0.25;
  return agent.status === 'Idle' && isWalking(agent) && !agent.greeting &&
    (inHall || inOpenOffice || inCentralHall) && time >= agent.greetAfter;
}

function walk(agent, path, budget) {
  while (agent.cursor < path.length && budget > 0) {
    const [x, z] = path[agent.cursor];
    const dx = x - agent.x;
    const dz = z - agent.z;
    const distance = Math.hypot(dx, dz);
    if (distance > 0.0001) agent.facing = Math.atan2(dx, dz);
    if (distance <= budget) {
      agent.x = x;
      agent.z = z;
      agent.cursor++;
      budget -= distance;
    } else {
      agent.x += dx / distance * budget;
      agent.z += dz / distance * budget;
      budget = 0;
    }
  }
  return agent.cursor === path.length;
}

export function createRoutine(random = Math.random, memory = {}, { onVisit, destinations = spots } = {}) {
  const [firstChatSpot, secondChatSpot] = destinations.filter((spot) => spot.action === 'chat');
  const agents = new Map();
  const reservations = new Map();
  const recentOpeners = new Map();
  let conversation;
  let nextSocialCheck = 0;
  let show;
  // A sync standup: idle agents gather at the meeting-room table and take
  // turns reporting on their work in their own voice. Mirrors the Show & Tell
  // lifecycle but is user-triggered (and can auto-fire each morning).
  let sync;

  function canTalk(first, second, time) {
    return time >= Math.max(first.spokeWith.get(second.id) ?? 0, second.spokeWith.get(first.id) ?? 0);
  }

  function release(agent) {
    reservations.delete(agent.spot);
    agent.spot = null;
  }

  function sendHome(agent) {
    if (agent.phase === 'returning' || agent.phase === 'desk') return;
    const wasVisiting = agent.phase === 'visiting';
    const cursor = wasVisiting ? agent.path.length - 1 : agent.cursor;
    agent.returnPath = [...agent.path.slice(0, cursor)].reverse().concat([agent.home]);
    agent.releaseAfter = wasVisiting && agent.spot.room === 'break room' ? 3 : 1;
    agent.cursor = 0;
    agent.phase = 'returning';
  }

  function score(agent, spot, time) {
    const preference = agent.personality.routine.preferences.indexOf(spot.action);
    const attraction = preference < 0 ? 0 : 3.5 - preference;
    const recent = agent.recentActivities.indexOf(spot.action);
    const partnerSpot = spot === firstChatSpot ? secondChatSpot : firstChatSpot;
    const partner = spot.action === 'chat' ? reservations.get(partnerSpot) : null;
    const canJoin = partner && partner.phase !== 'returning' && canTalk(agent, partner, time);
    return attraction - (recent === 0 ? 8 : recent === 1 ? 3 : 0) + (canJoin ? 3.5 : 0) + random() * 3.5;
  }

  function chooseDestination(agent, time, period) {
    const available = destinations.filter((spot) => !reservations.has(spot));
    for (const action of agent.personality.schedule[period]) {
      if (agent.visitedThisPeriod.has(action)) continue;
      const scheduled = available.find((spot) => spot.action === action);
      if (scheduled) return scheduled;
    }
    let bestScore = -Infinity;
    let destination;
    for (const spot of available) {
      const value = score(agent, spot, time);
      if (value > bestScore) {
        destination = spot;
        bestScore = value;
      }
    }
    return destination;
  }

  function depart(agent, destination) {
    reservations.set(destination, agent);
    agent.spot = destination;
    agent.path = pathTo(agent, destination);
    agent.cursor = 0;
    agent.phase = 'outbound';
  }

  function updateShowClock(clock, time) {
    if (officeWeekday(clock.day) !== 'Friday' || clock.minuteOfDay < 15 * 60) {
      show = undefined;
    } else if (show?.day !== clock.day) {
      show = { day: clock.day, gatherUntil: time + 43, started: null, finished: false };
    } else if (show.started !== null && time >= show.started + 14) {
      show.finished = true;
    }
  }

  function joinShow(agent) {
    if (agent.phase === 'desk') {
      const destination = [presenterSpot, ...showSeats].find((spot) => !reservations.has(spot));
      if (destination) depart(agent, destination);
    } else if (!showSpots.has(agent.spot)) {
      sendHome(agent);
    }
  }

  function startShowWhenReady(time) {
    if (!show || show.finished || show.started !== null) return;
    const invited = [...agents.values()].filter((agent) => agent.status === 'Idle');
    const arrived = invited.filter((agent) => agent.phase === 'visiting' && showSpots.has(agent.spot));
    if (arrived.length && (arrived.length === invited.length || time >= show.gatherUntil)) {
      show.presenter = arrived.find((agent) => agent.spot === presenterSpot) ?? arrived[0];
      show.guest = arrived.find((agent) => agent !== show.presenter);
      show.started = time;
    }
  }

  function describeShow(agent, time) {
    const presenting = agent === show.presenter;
    const activity = {
      label: presenting ? 'Presenting at Show & Tell' : show.started === null ? 'Waiting for Show & Tell' : 'Watching Show & Tell',
      pose: agent.spot.pose ?? 'standing', seatHeight: agent.spot.seatHeight,
    };
    if (show.started === null) return activity;
    const turnTime = (time - show.started) / 4;
    const turn = Math.floor(turnTime);
    const speaker = turn === 1 ? show.guest : show.presenter;
    const line = speaker === agent ? demoLines[turn] : undefined;
    return { ...activity, line, gesture: line ? 'speaking' : 'listening', gestureProgress: turnTime - turn };
  }

  // --- Sync standup lifecycle ---------------------------------------------
  // A random group of idle agents gathers at the meeting-room table and holds
  // a short scripted conversation, addressing each other by name. `sync` is
  // undefined unless a standup is pending, in progress, or just finished.
  function shuffled(list) {
    const copy = list.slice();
    for (let index = copy.length - 1; index > 0; index--) {
      const swap = Math.floor(random() * (index + 1));
      [copy[index], copy[swap]] = [copy[swap], copy[index]];
    }
    return copy;
  }

  function startSync(time) {
    if (sync && !sync.finished) return false;
    // The table has as many chairs as syncSeats. Invite a random group of two
    // to four idle agents, preferring those already at their desks. Everyone
    // else keeps following their normal routine.
    const idle = [...agents.values()].filter((agent) => agent.status === 'Idle');
    if (idle.length < 2) return false;
    const size = Math.min(idle.length, syncSeats.length, 2 + Math.floor(random() * (syncSeats.length - 1)));
    const invited = [
      ...shuffled(idle.filter((agent) => agent.phase === 'desk')),
      ...shuffled(idle.filter((agent) => agent.phase !== 'desk')),
    ].slice(0, size);
    const seats = syncSeats.slice(0, invited.length);
    sync = { invited, seats, gatherUntil: time + 40, started: null, finished: false, script: [] };
    // Seat invited agents who are at their desks right away. Agents who are
    // out will claim a free seat once they get back.
    invited.forEach((agent, index) => {
      if (agent.phase === 'desk' && !reservations.has(seats[index])) depart(agent, seats[index]);
    });
    return true;
  }

  function startSyncWhenReady(time) {
    if (!sync || sync.finished) return;
    if (sync.started !== null) {
      if (time - sync.started >= sync.ends) sync.finished = true;
      return;
    }
    const arrived = sync.invited.filter((agent) => agent.phase === 'visiting' && sync.seats.includes(agent.spot));
    if (arrived.length < Math.min(2, sync.invited.length)) {
      // Nobody (or only one agent) made it to the table. Call it off rather
      // than leave them waiting forever.
      if (time >= sync.gatherUntil + 30) sync.finished = true;
      return;
    }
    if (arrived.length === sync.invited.length || time >= sync.gatherUntil) {
      sync.started = time;
      // Give each line time to be read: longer lines stay up a little longer.
      let at = 0.6;
      sync.script = buildSyncScript(shuffled(arrived), random).map((entry) => {
        const start = at;
        at += Math.min(5.5, Math.max(3, 1.6 + entry.line.length * 0.05));
        return { ...entry, start, end: at };
      });
      sync.ends = at + 1.5;
    }
  }

  function describeSync(agent, time) {
    const seated = { pose: 'sitting', seatHeight: agent.spot.seatHeight };
    if (sync.started === null) return { label: 'Gathering for the sync', ...seated };
    const elapsed = time - sync.started;
    if (elapsed >= sync.ends) {
      sync.finished = true;
      return { label: 'Sync finished', ...seated };
    }
    const entry = sync.script.find(({ start, end }) => elapsed >= start && elapsed < end);
    const speaking = entry?.speaker === agent;
    return {
      label: speaking ? 'Reporting at the sync' : 'Listening at the sync', ...seated,
      line: speaking ? entry.line : undefined,
      gesture: speaking ? 'speaking' : 'listening',
      gestureProgress: entry ? (elapsed - entry.start) / (entry.end - entry.start) : 0,
    };
  }

  function joinSync(agent) {
    if (!sync || sync.finished || sync.started !== null || !sync.invited.includes(agent)) return;
    if (agent.phase === 'desk') {
      const seat = sync.seats.find((spot) => !reservations.has(spot));
      if (seat) depart(agent, seat);
    } else if (!sync.seats.includes(agent.spot)) {
      sendHome(agent);
    }
  }

  function planRemark(agent, action, time, delay) {
    const line = agent.personality.remarks[action];
    const start = time + delay;
    agent.remark = line && start >= agent.remarkAfter
      ? { line, start, end: start + 3.4 } : null;
  }

  function withRemark(agent, activity, time) {
    const remark = agent.remark;
    if (agent.status !== 'Idle' || !remark || time < remark.start || time >= remark.end) return activity;
    agent.remarkAfter = Math.max(agent.remarkAfter, remark.end + 22);
    return { ...activity, line: remark.line };
  }

  function exchange(first, second, time, contextualLines) {
    const recent = recentOpeners.get(first.personality) ?? [];
    recentOpeners.set(first.personality, recent);
    const lines = contextualLines ?? makeIdleExchange(first.personality, second.personality, random, recent);
    first.spokeWith.set(second.id, time + 45);
    second.spokeWith.set(first.id, time + 45);
    memory.rememberPartner?.(first.id, second.id);
    first.greetAfter = second.greetAfter = time + 17;
    first.remark = second.remark = null;
    return { first, second, started: time, lines };
  }

  function updateHallwayGreetings(time) {
    if (time < nextSocialCheck) return;
    nextSocialCheck = time + 0.25;
    const available = [...agents.values()].filter((agent) => canGreet(agent, time));
    for (const [index, first] of available.entries()) {
      for (const second of available.slice(index + 1)) {
        if (!canTalk(first, second, time)) continue;
        const dx = second.x - first.x;
        const dz = second.z - first.z;
        const distance = Math.hypot(dx, dz);
        if (distance < 0.92 || distance > 1.67 || !hasClearSight(first, second)) continue;
        const facing = Math.atan2(dx, dz);
        first.facing = facing;
        second.facing = facing + Math.PI;
        const centralHall = first.x < roomJunction.x && second.x < roomJunction.x;
        const lines = centralHall && random() < 0.5
          ? hallwayExchanges[Math.floor(random() * hallwayExchanges.length)] : undefined;
        const greeting = exchange(first, second, time, lines);
        first.greeting = second.greeting = { ...greeting, ends: time + (lines ? 8.6 : 4.3) };
        return;
      }
    }
  }

  function pauseForGreeting(agent, time) {
    const greeting = agent.greeting;
    if (!greeting) return false;
    if (time < greeting.ends && greeting.first.status === 'Idle' && greeting.second.status === 'Idle') return true;
    greeting.first.greeting = greeting.second.greeting = null;
    return false;
  }

  function pace(agent, path) {
    const direction = walkingDirection(agent, path);
    if (!direction) return 2;
    const [x, z] = direction;
    for (const other of agents.values()) {
      if (other === agent || !isWalking(other)) continue;
      const dx = other.x - agent.x;
      const dz = other.z - agent.z;
      const ahead = dx * x + dz * z;
      const sideways = Math.abs(dx * z - dz * x);
      if (ahead <= 0.1 || ahead >= 0.85 || sideways >= 0.36) continue;
      if (other.greeting) return 0;
      const otherPath = other.phase === 'returning' ? other.returnPath : other.path;
      const heading = walkingDirection(other, otherPath);
      if (heading && heading[0] * x + heading[1] * z > 0.76) return 0;
    }
    return 2;
  }

  function describeSocial(agent, talk, time, hallway) {
    const other = agent === talk.first ? talk.second : talk.first;
    const turnTime = (time - talk.started) / (hallway ? 2.15 : 2.35);
    const turn = Math.floor(turnTime);
    const speaker = turn === 0 || turn === 3 ? talk.first : talk.second;
    const line = speaker === agent ? talk.lines[turn] : '';
    return {
      label: `${hallway ? 'Greeting' : 'Chatting with'} ${other.name}`, pose: 'standing', line,
      gesture: line ? (hallway && turn === 0 ? 'waving' : 'speaking') : 'listening',
      gestureProgress: turnTime - turn,
    };
  }

  function describe(agent, time) {
    if (agent.greeting) return describeSocial(agent, agent.greeting, time, true);
    if (agent.phase === 'desk') {
      if (agent.announce) return { label: 'At desk', pose: 'sitting', line: agent.announce.line, gesture: 'speaking' };
      if (agent.status === 'Working') {
        // Cycle work lines so a working agent narrates its effort in its own
        // voice instead of typing silently. The line changes every ~7s and
        // pauses between so it never reads as constant chatter.
        const tick = Math.floor(time / 7);
        const inSpeech = (time % 7) < 3.2;
        return {
          label: 'Working at desk', pose: 'sitting', gesture: 'typing',
          line: inSpeech ? workLineFor(agent, tick) : undefined,
        };
      }
      return withRemark(agent, { label: 'At desk', pose: 'sitting' }, time);
    }
    const travelPose = agent.moved ? 'walking' : 'standing';
    if (agent.phase === 'returning') return { label: 'Returning to desk', pose: travelPose };
    if (agent.phase === 'outbound') {
      const label = agent.spot.room ? `Heading to ${agent.spot.room}` :
        agent.spot.action === 'board' ? 'Heading to the studio board' :
          agent.spot.action === 'window' ? 'Heading to the window' : 'Taking a walk';
      return { label, pose: travelPose };
    }
    if (show && !show.finished && showSpots.has(agent.spot)) return describeShow(agent, time);
    if (sync && !sync.finished && sync.seats.includes(agent.spot)) return describeSync(agent, time);
    if (conversation && (agent === conversation.first || agent === conversation.second) &&
      time < conversation.started + conversation.lines.length * 2.35) return describeSocial(agent, conversation, time, false);
    return withRemark(agent, {
      label: agent.spot.label, pose: agent.spot.pose ?? 'standing', seatHeight: agent.spot.seatHeight,
    }, time);
  }

  return {
    add(agent, index, x, z) {
      const { id, name } = agent;
      const home = [x + deskSeat.x, z + deskSeat.z];
      const laneX = breakRoom.doorwayX + (index % 2 === 0 ? -0.44 : 0.44);
      const saved = memory.read?.(id);
      const spokeWith = new Map();
      if (saved?.partner) spokeWith.set(saved.partner, 42);
      agents.set(id, {
        id, name, home, laneX, exit: deskExit(x, z, index), x: home[0], z: home[1],
        facing: deskFacing, status: 'Idle', phase: 'desk', next: null, personality: personalityFor(agent),
        greetAfter: 0, spokeWith, recentActivities: saved?.activities ?? [],
        periodIndex: -1, visitedThisPeriod: new Set(), remarkAfter: 0, remark: null,
        announce: null,
      });
    },
    setStatus(id, status) {
      const agent = agents.get(id);
      agent.status = status;
      if (status !== 'Idle') agent.remark = null;
    },
    // Have an agent announce a line in their own voice for a few seconds, used
    // to celebrate a task finishing or needing review.
    announce(id, line, duration = 4) {
      const agent = agents.get(id);
      if (!agent || !line) return;
      agent.announce = { line, remaining: duration };
    },
    startSync(time) {
      return startSync(time);
    },
    syncActive() {
      return Boolean(sync && !sync.finished);
    },
    update(time, seconds, present) {
      const clock = officeClock(time);
      const { period, periodIndex } = clock;
      updateShowClock(clock, time);
      for (const agent of agents.values()) {
        const { x, z } = agent;
        agent.moved = false;
        const schedule = agent.personality.routine;
        if (periodIndex !== agent.periodIndex) {
          agent.periodIndex = periodIndex;
          agent.visitedThisPeriod.clear();
        }
        if (agent.next === null) agent.next = time + schedule.firstBreak * (0.5 + random() * 1.5) + random() * 2;
        if (agent.announce) {
          agent.announce.remaining -= seconds;
          if (agent.announce.remaining <= 0) agent.announce = null;
        }
        if (pauseForGreeting(agent, time)) continue;
        if (agent.status !== 'Idle' || (agent.spot === presenterSpot && (!show || show.finished))) {
          sendHome(agent);
        } else if (show && !show.finished) {
          joinShow(agent);
        } else if (sync && !sync.finished && sync.invited.includes(agent)) {
          joinSync(agent);
        } else if (agent.phase === 'desk' && time >= agent.next) {
          const destination = chooseDestination(agent, time, period);
          if (destination) depart(agent, destination);
          else agent.next = time + 1.2 + random();
        }
        if (agent.phase === 'outbound' && walk(agent, agent.path, seconds * pace(agent, agent.path))) {
          agent.phase = 'visiting';
          agent.arrived = time;
          agent.facing = agent.spot.facing;
          agent.visitedThisPeriod.add(agent.spot.action);
          onVisit?.(agent.spot.action);
          planRemark(agent, agent.spot.action, time, 2);
          agent.recentActivities = [agent.spot.action, ...agent.recentActivities.filter((action) => action !== agent.spot.action)].slice(0, 2);
          memory.rememberActivities?.(agent.id, agent.recentActivities);
        }
        if (agent.phase === 'visiting' && !(show && !show.finished && showSpots.has(agent.spot)) &&
          !(sync && !sync.finished && sync.seats.includes(agent.spot)) &&
          time - agent.arrived >= agent.spot.duration) sendHome(agent);
        if (agent.phase === 'returning') {
          const arrived = walk(agent, agent.returnPath, seconds * pace(agent, agent.returnPath));
          if (agent.spot && (arrived || agent.cursor >= agent.releaseAfter)) release(agent);
          if (arrived) {
            agent.phase = 'desk';
            agent.next = time + schedule.deskTime + random() * 4;
            agent.facing = deskFacing;
            if (agent.status === 'Idle') planRemark(agent, 'desk', time, 2.5);
          }
        }
        agent.moved = agent.x !== x || agent.z !== z;
      }
      startShowWhenReady(time);
      startSyncWhenReady(time);
      if (sync && sync.finished) {
        for (const agent of sync.invited) {
          if (agent.phase === 'visiting' && sync.seats.includes(agent.spot)) sendHome(agent);
        }
      }
      const first = reservations.get(firstChatSpot);
      const second = reservations.get(secondChatSpot);
      if (first?.phase !== 'visiting' || second?.phase !== 'visiting') {
        conversation = undefined;
      } else if (!conversation && first.status === 'Idle' && second.status === 'Idle' && canTalk(first, second, time)) {
        conversation = exchange(first, second, time);
      }
      updateHallwayGreetings(time);
      for (const agent of agents.values()) present(agent, describe(agent, time));
    },
  };
}
