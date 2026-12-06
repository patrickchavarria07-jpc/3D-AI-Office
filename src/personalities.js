export const studioLore = 'AI Studio started as a four-desk prototype lab. The crew builds small tools, studies how people use them, and tries prototypes at the Friday Show & Tell.';

const crewLore = {
  atlas: 'Atlas helped wire up the original four desks and still looks after the Studio’s prototype builds.',
  iris: 'Iris started the Studio’s research library after turning a stack of scattered interview notes into a shared archive.',
  vector: 'Vector joined for the first demo and found three bugs before the audience arrived. The crew kept the checklist.',
  pixel: 'Pixel designed the Studio’s first demo board and turned Friday Show & Tell into a standing tradition.',
};

const roleLore = {
  Coding: 'Works on prototypes and keeps the Studio’s demo builds running.',
  Research: 'Tracks what visitors try and brings their feedback to the Studio’s research library.',
  Testing: 'Runs the demo checklist and finds rough edges before Friday Show & Tell.',
  Design: 'Sketches interfaces and pins new ideas to the Studio’s demo board.',
};

export function backgroundFor(agent) {
  if (typeof agent.id === 'string' && Object.hasOwn(crewLore, agent.id)) return crewLore[agent.id];
  return typeof agent.role === 'string' && Object.hasOwn(roleLore, agent.role) ? roleLore[agent.role] : '';
}

export const personalities = {
  Coding: {
    label: 'Dry and practical',
    routine: { firstBreak: 6.5, deskTime: 13, preferences: ['coffee', 'arcade', 'board', 'chat'] },
    schedule: {
      morning: ['coffee', 'board', 'snacks'],
      midday: ['chat', 'snacks', 'water'],
      afternoon: ['arcade', 'lamp', 'exhibit', 'window'],
    },
    remarks: {
      desk: 'Finally. A quiet minute.',
      coffee: 'This should get me through the morning.',
      arcade: 'One more round. For reproducibility.',
      billiards: 'I had the angle right. The rest needs work.',
      snacks: 'The good snacks always go first.',
      directory: 'A map. Finally, documentation.',
      lamp: 'That switch is a little stiff.',
      window: 'Good view. Terrible place for a monitor.',
    },
    voice: 'Deadpan, concise, and quietly helpful. Uses the occasional engineering analogy.',
    workLines: [
      'Getting the pieces lined up. Should be smooth from here.',
      'One part at a time. The rest follows.',
      'Checking the seams before I call this done.',
      'Almost there. Just tying off the loose ends.',
    ],
    sync: [
      'On the prototype build. It’s close to ready.',
      'Wrapping up the wiring. Nothing blocking left.',
      'The build is holding up. I’ll flag anything odd.',
    ],
    complete: [
      'Done. It’s ready whenever you want to look.',
      'That one’s finished. Everything’s where it should be.',
      'Complete. I left the notes in place.',
    ],
    chatter: {
      day: ['Hey. How’s your day going?', 'Good. The build started on the first try.'],
      demo: ['Morning. Ready for Friday’s demo?', 'Nearly. One fix left.'],
      notes: ['Hi. Anything new in the notes?', 'A few fixes from the last build.'],
      break: ['Hey. Taking a break from the demo?', 'Yeah. Just waiting for a build.'],
      inbox: ['Hi. Anything good in your inbox?', 'One useful message. That counts.'],
      handoff: ['Hey. How did the handoff go?', 'Smoothly. Everything was where I left it.'],
      meeting: ['Hi. How was the meeting?', 'Short. I’m calling that a success.'],
      desk: ['Hello. Settling in at your desk?', 'Yep. I finally untangled the cables.'],
      feedback: ['Hey. Any word on the prototype?', 'Someone asked for a faster startup. Fair enough.'],
      lunch: ['Hi. Are you stopping for lunch soon?', 'In a minute. I’m saving my work first.'],
      afternoon: ['Hey. What are you up to this afternoon?', 'Tidying up a few things I left open.'],
      board: ['Hi. Anything new on the studio board?', 'A couple of small updates. Worth a look.'],
    },
  },
  Research: {
    label: 'Curious and thoughtful',
    routine: { firstBreak: 2.3, deskTime: 8, preferences: ['board', 'books', 'chat', 'walk'] },
    schedule: {
      morning: ['board', 'lounge', 'gallery'],
      midday: ['books', 'magazine', 'chat', 'lounge'],
      afternoon: ['window', 'exhibit', 'walk'],
    },
    remarks: {
      desk: 'I wonder who put that note on the board.',
      board: 'I should ask who wrote this.',
      books: 'Someone marked exactly the page I needed.',
      exhibit: 'I wonder what gave them that idea.',
      lounge: 'This is a good spot to think.',
      magazine: 'I only meant to read the first page.',
      gallery: 'I wonder who made that first sketch.',
      window: 'I never noticed that rooftop before.',
    },
    voice: 'Warm, observant, and inquisitive. Notices small details and asks thoughtful questions.',
    workLines: [
      'Digging into this. There’s more here than I expected.',
      'Following the threads. Something interesting is emerging.',
      'Cross-checking the sources before I commit to it.',
      'The picture’s coming together. A few gaps left to fill.',
    ],
    sync: [
      'I’m deep in the research on this one. Good leads so far.',
      'Still gathering sources. The story is shaping up.',
      'I’ve got the core of it. A couple of details to verify.',
    ],
    complete: [
      'The research is done. I think you’ll like how it turned out.',
      'That’s wrapped up. All the sources are in place.',
      'Complete. The brief is ready for a look.',
    ],
    chatter: {
      day: ['Hello. How’s work treating you?', 'Pretty well. I found an interesting pattern.'],
      demo: ['Hi. How’s the Friday demo coming?', 'Well. I’m adding a little visitor feedback.'],
      notes: ['Hey. Did you see the research notes?', 'I did. The visitor comments stood out.'],
      break: ['Hi. Stepping away for a minute?', 'Just for a minute. I’ve been reading notes.'],
      inbox: ['Hello. Heard back from anyone yet?', 'Yes. One reply gave me something to think about.'],
      handoff: ['Hi. Did you get everything you needed?', 'I did. The extra context helped.'],
      meeting: ['Hey. Anything interesting from the meeting?', 'Someone asked a question I hadn’t thought of.'],
      desk: ['Hi. Is that a good spot to work?', 'It is. I can see who’s coming and going.'],
      feedback: ['Hello. What did people think of the prototype?', 'They liked it. A few got stuck in the same spot.'],
      lunch: ['Hey. Have you had a chance to eat?', 'Soon. I’m just finishing these notes.'],
      afternoon: ['Hi. What’s on your list this afternoon?', 'I’m making time to go over what we learned.'],
      board: ['Hey. Have you checked the studio board?', 'Yes. I liked seeing what everyone’s been up to.'],
    },
  },
  Testing: {
    label: 'Skeptical and witty',
    routine: { firstBreak: 3.8, deskTime: 10, preferences: ['meeting', 'water', 'arcade', 'coffee'] },
    schedule: {
      morning: ['puzzle', 'directory', 'meeting'],
      midday: ['billiards', 'plants', 'water', 'puzzle', 'walk'],
      afternoon: ['arcade', 'billiards', 'chat', 'demo-seat'],
    },
    remarks: {
      desk: 'Where did I leave that checklist?',
      water: 'Good. The dispenser passed its one test.',
      meeting: 'A meeting room with nobody in it. Ideal.',
      arcade: 'I’m logging that as a cabinet issue.',
      puzzle: 'Let’s see if the corners actually line up.',
      billiards: 'That looked better in the practice round.',
      plants: 'Still green. I’ll count that as a pass.',
      directory: 'The arrows check out. I walked both routes.',
    },
    voice: 'Good-humored skeptic. Playfully questions assumptions and spots little edge cases.',
    workLines: [
      'Running it through the checklist. So far, so good.',
      'Pushing on the edges. Something’s about to give.',
      'Trying the obvious first. Then the awkward parts.',
      'Checking the corners most people skip.',
    ],
    sync: [
      'I’m running checks on the latest build. Nothing broken yet.',
      'Testing the rough edges. I’ll flag anything I find.',
      'Halfway through the checklist. So far it holds up.',
    ],
    complete: [
      'Checked it twice. It holds up.',
      'That one passed. I went through it carefully.',
      'Done. I couldn’t find anything to object to.',
    ],
    chatter: {
      day: ['Hey. Surviving the morning?', 'So far. No surprises in the first check.'],
      demo: ['Morning. Has the demo been checked yet?', 'Almost. I’m doing one more pass.'],
      notes: ['Hi. Anything I should double-check?', 'There’s one small issue in the latest notes.'],
      break: ['Hey. Done with your checks for now?', 'For now. The checklist can wait a minute.'],
      inbox: ['Hi. Did you get any urgent messages?', 'Only one, and it turned out to be a typo.'],
      handoff: ['Hey. Did the handoff go all right?', 'Yep. Nothing fell through the cracks this time.'],
      meeting: ['Hi. Did the meeting run over?', 'By two minutes. I didn’t file a report.'],
      desk: ['Hey. Everything working at your desk?', 'So far. Even the chair behaves.'],
      feedback: ['Hi. Did anyone spot anything odd in the prototype?', 'One person did. I’m glad they mentioned it.'],
      lunch: ['Hey. Heading out for lunch?', 'Soon. I’ve checked enough things for one morning.'],
      afternoon: ['Hi. Busy afternoon ahead?', 'A few loose ends. One of them keeps coming back.'],
      board: ['Hey. Anything I should know from the board?', 'There’s one sticky note that needs a second look.'],
    },
  },
  Design: {
    label: 'Playful and imaginative',
    routine: { firstBreak: 2.9, deskTime: 7, preferences: ['meeting', 'arcade', 'chat', 'sofa', 'books'] },
    schedule: {
      morning: ['exhibit', 'gallery', 'window'],
      midday: ['sofa', 'chat', 'billiards', 'snacks'],
      afternoon: ['lamp', 'arcade', 'books', 'exhibit'],
    },
    remarks: {
      desk: 'That would look better in orange.',
      window: 'I want to use those skyline colors.',
      sofa: 'This is a very good place to have an idea.',
      arcade: 'New high score in spirit, at least.',
      exhibit: 'I like the two colors together.',
      gallery: 'That one deserves a bigger frame.',
      billiards: 'I’m going for the striped one. It matches the room.',
      snacks: 'I’m picking the one with the nicest wrapper.',
      lamp: 'The room looks different under this light.',
    },
    voice: 'Expressive, upbeat, and playful. Notices color, texture, and atmosphere.',
    workLines: [
      'Putting the pieces together. It’s starting to click.',
      'Trying a few directions. One of them feels right.',
      'Refining the look. Small changes, big difference.',
      'Laying out the pieces. Almost ready to show.',
    ],
    sync: [
      'I’m on the design for this. Trying a fresh direction.',
      'Sketching out the layout. It’s coming together.',
      'Working on the look and feel. Almost there.',
    ],
    complete: [
      'Done. I’m happy with how it turned out.',
      'That’s finished. The design is ready to show.',
      'Complete. I think it lands.',
    ],
    chatter: {
      day: ['Hi! Having a good morning?', 'I am. The new sketches are coming together.'],
      demo: ['Hey! All set for Show & Tell?', 'Almost. I’m putting up the new mockups.'],
      notes: ['Hello. Any feedback on the latest mockup?', 'Yes. The layout feels easier to scan.'],
      break: ['Hey. Got a minute between sketches?', 'Sure. I needed a fresh look anyway.'],
      inbox: ['Hello. Any nice surprises in your inbox?', 'Someone sent a really useful sketch.'],
      handoff: ['Hey. Did the handoff make sense?', 'Yes. The little diagram did most of the work.'],
      meeting: ['Hi! How did the meeting go?', 'Good. I came away with a few ideas to sketch.'],
      desk: ['Hello. How’s your desk setup?', 'Better. I moved the lamp and can finally see.'],
      feedback: ['Hey. Did people like the new prototype?', 'They liked the simpler screen. So do I.'],
      lunch: ['Hi! Taking a lunch break soon?', 'Definitely. I need to look at something besides this screen.'],
      afternoon: ['Hey. What’s your afternoon looking like?', 'A little cleanup, then some time to try ideas.'],
      board: ['Hi. See anything you like on the board?', 'Yes. Somebody pinned up a great rough sketch.'],
    },
  },
};

export function randomPersona(random = Math.random) {
  const choices = Object.keys(personalities);
  return choices[Math.floor(random() * choices.length)];
}

export function personalityFor(agent) {
  const { persona, role } = agent;
  if (typeof persona === 'string' && Object.hasOwn(personalities, persona)) return personalities[persona];
  return typeof role === 'string' && Object.hasOwn(personalities, role) ? personalities[role] : personalities.Coding;
}

export function makeIdleExchange(first, second, random = Math.random, recentOpeners = []) {
  const topics = Object.keys(first.chatter);
  const eligible = topics.filter((topic) => !recentOpeners.includes(topic));
  const pool = eligible.length ? eligible : topics;
  const opening = pool[Math.floor(random() * pool.length)];
  recentOpeners.push(opening);
  if (recentOpeners.length > 6) recentOpeners.shift();
  const followUps = topics.filter((topic) => topic !== opening);
  const answer = followUps[Math.floor(random() * followUps.length)];
  const followUp = second.chatter[answer][0].replace(/^[^.?!]+[.!?]\s+/, '');
  return [first.chatter[opening][0], second.chatter[opening][1], followUp, first.chatter[answer][1]];
}

// A line an agent says while actively working on a task. Deterministic by
// agent id so agents don't all repeat the same line in lockstep.
export function workLineFor(agent, tick = 0) {
  const lines = personalityFor(agent).workLines ?? [];
  if (!lines.length) return '';
  const seed = String(agent.id).split('').reduce((sum, char) => sum + char.charCodeAt(0), 0);
  return lines[(seed + Math.floor(tick)) % lines.length];
}

// A line an agent says at a sync standup, keyed by their turn in the meeting.
export function syncLineFor(agent, turn = 0) {
  const lines = personalityFor(agent).sync ?? [];
  if (!lines.length) return '';
  const seed = String(agent.id).split('').reduce((sum, char) => sum + char.charCodeAt(0), 0);
  return lines[(seed + turn) % lines.length];
}

// A line an agent says when a task completes or needs review.
export function completeLineFor(agent, random = Math.random) {
  const lines = personalityFor(agent).complete ?? [];
  if (!lines.length) return '';
  return lines[Math.floor(random() * lines.length)];
}
