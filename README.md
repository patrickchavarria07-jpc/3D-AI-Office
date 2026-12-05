# AI Studio

A local Vite and Three.js workspace for managing a simulated roster of AI agents. Office geometry, monitor graphics, and avatars are generated in the browser.

In the simulation, AI Studio grew out of a four-desk prototype lab. The crew shares research notes, builds and tests tools, and brings demos to Friday Show & Tell. Each starter agent has a short bio in their chat window.

## Start locally

Use Node.js 20.19+ on the Node 20 line or Node.js 22.12+.

```sh
npm install
npm run dev
```

Open the local URL printed by Vite. Use a browser with WebGL 2 enabled.

```sh
npm run build
npm run preview
```

## Office controls

**Build mode** opens a top-down editor for break-room furniture and hallway frames. Drag objects or select one and use the map’s arrow keys. Furniture can rotate in 90° steps. The editor rejects overlaps, blocked entrances, and placements that make an activity unreachable. Apply saves the layout in this browser and sends the bots back to their desks to start using the new routes. Undo and Reset layout are available before applying changes.

- Drag to orbit, right-drag to pan, and scroll to zoom. On touch screens, drag with one finger to orbit and use two fingers to pan or pinch.
- Use the camera presets to view the whole office, the workroom, the first two desks, the meeting room, the hallway, the break room, or Show & Tell.
- Use the **Walls** toggle to show or hide the interior and exterior walls. The office starts with walls hidden for an unobstructed view.
- Select a robot or roster entry to follow that agent. Selecting a desk in the scene follows its assigned agent. The desk presets focus the fixed workstation.
- Idle agents have personality-based routines. They can visit the studio board or meeting area, take a walk, or stop in the break room. They look for an open spot and give recent activities lower priority.
- The office clock runs from 9 AM to 9 PM in six minutes of active simulation. Use the **Lighting** button to switch between Classic and Realistic. In Realistic mode, window light warms in the afternoon and fades out by 6:30 PM, when lamps and invisible ceiling lights take over. Each personality has different priorities for morning, midday, and afternoon. If a preferred spot is occupied, an agent tries its next preference or picks another open activity.
- Agents sometimes comment on what they are doing, including when they are alone. These remarks and spontaneous conversations run locally.
- In the tiled break room, bots can play billiards, browse one of three bookshelves, pick a snack, try the tabletop puzzle, use the couch or quiet-nook chair, read at the side table, check the plants, or switch the floor lamp on and off. Coffee and arcade activities are also available.
- Bots can browse the demo display or take a seat in Show & Tell during ordinary routines. At 3 PM every simulated Friday, idle bots gather for a short presentation with audience dialogue.
- The central hallway separates the workroom and meeting room from Show & Tell and the break room. Bots stop at the gallery and directory and can talk about the displays or give each other directions.
- Agents can pause to greet a coworker in the hallway and remember recent conversation partners. Their current activity appears in the roster. Changing an agent to Working or Needs Review sends it back to its desk.
- The workroom holds eight desks and starts with four agents. Use **Add agent** to fill a vacant desk and randomly assign a personality unless you pick one. Agents from older rosters beyond the eight-desk limit stay available in chat and the roster as **Off floor**.

The roster and statuses are saved in this browser. Existing rosters switch to Idle once when upgraded to the break room version. Custom task labels are preserved. Tasks and conversations are simulated locally.

## Gemini agent chat

1. Run `npm run dev` and open the localhost URL.
2. Open **Gemini settings**, enter a Google AI Studio API key, and select **Save key**. This keeps the key in the local server’s memory until you clear it or restart Vite.
3. Select **Chat** on an agent card and send a message. Each submitted message asks Gemini 3.5 Flash-Lite for one reply using that agent’s personality and up to eight recent messages.

For a key that survives server restarts, set `GEMINI_API_KEY` in a project-local `.env.local` file and restart Vite. Use the exact variable name shown. Keys entered in the dialog override the environment key for the current server session. Clearing the key disables chat for that session. Remove the value from `.env.local` to disable it after restarts as well.

Casual bot-to-bot chatter picks personality-matched lines locally and uses zero API tokens. Agent chat sends the entered message, the agent's name and personality, and recent turns from that chat to Google. Chat transcripts live in the current browser tab until it reloads. The chat backend runs under both `npm run dev` and `npm run preview`; static files on their own serve just the simulation.

See [PLAN.md](PLAN.md) for the module layout.
