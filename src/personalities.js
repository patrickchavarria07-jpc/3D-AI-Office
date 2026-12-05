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
