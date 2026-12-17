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

The roster and statuses are saved in this browser. Existing rosters switch to Idle once when upgraded to the break room version. Custom task labels are preserved. Casual conversations are simulated locally.

## Weekly History Shorts

Run the local Vite server and save a key in **Gemini settings**. In **Tasks → New task**, choose **Weekly History Shorts**, then submit the preset prompt as-is or add a weekly focus. An idle Research bot starts the batch. If all Research bots are busy, use **Start** once one is available.

The research server checks Wikipedia and Crossref for written sources and Wikimedia Commons for visuals. Gemini uses that material to draft two briefs with at least two distinct licensed images apiece. Review the script, sources, and item-page credits in each brief. Approve each independently or use **Request changes** to send revision notes. On an older approved brief with fewer than two images, **Find more images** returns the brief to research. Briefs and approvals are saved in this browser. Approval completes the research brief.

### Originality guardrails

YouTube's inauthentic-content policy judges a channel's uploads as a whole, so the maker builds variation into every batch instead of stamping out one template:

- **Rotating openers.** Trivia-framed briefs no longer hard-code “Did you know?”. Research picks the least-recently-used opener from a pool of eight, uses a different one for each brief in a batch, and rejects any hook whose opening words repeat a recent upload. UAP setups rotate the same way.
- **Editorial take.** Every new brief carries a `take` — one original sentence about what people usually get wrong or why it matters — and the narration must deliver it as its closing beat. A draft without a take fails research; if the model leaves the take out of the script, it is appended as the final sentence.
- **Format and style variety.** The review drawer shows the recent format mix and flags a run of same-format briefs. Each render derives a stable visual style variant (caption size, accent color, zoom pacing) from the brief so consecutive videos are not pixel-identical.
- **Substantive review.** The drawer's originality check lists the opener, hook uniqueness against recent uploads, take delivery, format mix, and style variant. **Revise hook, take, and narration** lets the reviewer rewrite any line in their own words; revisions are timestamped and surfaced in the panel.
- **Cadence.** Approving a brief records a timestamp. At three or more approvals in the past 24 hours, the New task dialog and the review drawer recommend the healthy 1–3-a-day pace.

The client sends recent hooks and openers with every research request; the server enforces the checks and skips candidates that fail them. Legacy briefs without a take still render and can be approved.

## Make a video

For a footage-first Short, choose **New task → UFO/UAP Sightings**. A Research bot drafts two briefs from a starter library of official DVIDS releases and checks each release for footage and a public-domain label. Review the narrated setup, clip window, credit, and closing assessment. The render holds the excerpt’s first frame during the setup, plays the clip with its original audio when present, then narrates the closing assessment. The optional energetic voice uses one Gemini request per caption segment on UAP renders. [AARO official UAP imagery](https://www.aaro.mil/UAP-Cases/Official-UAP-Imagery/)

On an approved brief, select **Make video**, choose local English text-to-speech or captions only, and optionally upload a background track up to 24 MB. You can reuse the last uploaded track. An available Design bot renders the selected Commons visuals and timed captions into a 1080 × 1920 MP4, alternating a slow zoom in and out across images. The render task contains a preview, a download link, and the credits for the images used.

Rendering runs on the local Vite server. Keep the office tab open while it works. Videos and uploaded tracks are stored in the project-local `.shorts-media` directory. The server uses `FFMPEG_PATH` when set, then looks for FFmpeg in `.shorts-media`, then on PATH. Use a build that includes libx264, libass, and libflite for narration. For a Windows binary, see the [FFmpeg full builds](https://www.gyan.dev/ffmpeg/builds/).

New Weekly History Shorts briefs request original narration and a storyboard tied to phrases in the script. The renderer cuts between photos, framed archival documents, and location maps when the brief has a sourced coordinate. It can animate text callouts and mix in up to two short sound cues when audio is enabled. Location maps use public-domain Natural Earth 1:110m land data and show a location pin. Older briefs render with the photo slideshow. [Natural Earth land data](https://www.naturalearthdata.com/downloads/110m-physical-vectors/110m-land/)

History briefs aim for four or five useful visuals with a minimum of two licensed images. Sourced timelines and comparisons can fill gaps. In the review drawer, **Place highlight** lets you frame or zoom into a detail on a document. UAP briefs add a narrated breakdown after the original clip. Use **Edit replay and marker** to choose the source time, place the on-screen marker, and refine the explanation. Starting research, approving briefs, and requesting a render remain manual.

**Kokoro (local)** is the default narrator. It reads each narration section continuously on the CPU and estimates caption changes from the text and audio waveform. Use Node.js 22.12 or later to install its dependencies. On a fresh setup, the first run downloads the model, or you can place the ONNX model and tokenizer in `.shorts-media/kokoro-model` or point `KOKORO_MODEL_DIR` at that folder. Subsequent speech generation uses no API key or Gemini quota. [Kokoro model card](https://huggingface.co/hexgrad/Kokoro-82M)

The optional **Energetic Shorts narrator** sends the approved script to Gemini. The basic local voice and captions-only modes also work without Gemini narration. [Gemini speech generation](https://ai.google.dev/gemini-api/docs/speech-generation)

## Plan tasks and the backend foundation

The office runs tasks through a **backend registry** (`src/backends.js`). Each
backend is an execution engine that declares the bot roles it serves, the
template fields it accepts (with fixed option lists where they apply), and
whether it runs on the local server. Every backend below does real work on the
local Vite server and returns a result you review, approve, or send back with
change notes:

| Backend | Bot role | What it produces |
| --- | --- | --- |
| **Research** | Research | Sourced Short briefs (history, UAP, listicle, comparison, timeline) |
| **Writing** | Writing | Letters, emails, stories, articles, essays, poems, speeches, scripts, documents |
| **Images** | Design, Research | Freely licensed Wikimedia Commons images, downloaded locally with credit and license |
| **Coding** | Coding | Real code files (created, updated, or fixed — including attached source files) |
| **Testing** | Testing | A test plan and concrete test cases |
| **QA** | Testing | A code review with a verdict and severity-ranked findings |
| **Video render** | Design | A 1080 × 1920 MP4 with FFmpeg and text-to-speech |

A **Writing** bot (`Quill`) joins the starter crew so letters and stories have
someone to own them. If you have an older saved roster, add a Writing agent with
**+ Add agent** to run writing tasks.

Adding a new kind of work is a matter of registering a backend in
`src/backends.js` and a route handler in `server/backends.js` — the task runner
dispatches every server backend through one generic path, so it needs no
rewiring.

**Automatic retries.** Gemini is occasionally rate limited or briefly
unavailable, so server tasks (research, writing, images, coding, testing, QA)
and the planner retry on their own: each run makes up to 20 attempts with
growing waits between them, and the task card shows *rate limited — retrying
(attempt N of 20)* while it waits (`src/retry.js`). Deterministic failures —
a bad request, a missing API key, a reply that is not JSON — still fail
immediately with the real message. If all 20 attempts fail, the task is
marked failed and **Retry** starts another full round of 20.

**Plan with AI.** In **Tasks → New task**, type a prompt and press **Plan with
AI**. The planner (a Gemini classifier at `/api/gemini/plan`) reads the prompt
and any attached files and proposes a task template — which backend should run
it, the bot role, a title, a refined prompt, and backend-specific fields. The
proposal is validated against a shared schema and shown in the dialog for
confirmation before it is saved as a reusable preset. For example, "review what
is wrong with my code" plans a **Coding** task, "write a letter to my landlord"
plans a **Writing** task, and "find photos of lighthouses" plans an **Images**
task.

Server-task results appear in the review drawer with a preview and a download
link: written pieces can be copied or downloaded, images preview in a grid with
their credits, code files show a preview and a download for the full source, and
test plans and reviews list their cases and findings. **Request changes** sends
your notes back to the bot, which revises the same artifact (code edits keep the
full source from the output file).

**View and run code.** A Coding task's files stay as full source files in
`.office-media/outputs`: open **Show full source** to read the whole file, use
**Download** to save it, or open **Run** to try it on your machine. What **Run**
does depends on what the code is:

- **Console scripts** (Python/JavaScript that print) execute in the terminal
  view and show what they print. When the script calls `input(...)`, the panel
  shows one labelled box per prompt (or a plain stdin box when no prompt is
  found), and stops any script after about eight seconds.
- **Apps with a user interface** — Python `tkinter`/`PyQt`/`Pygame`/`turtle`
  windows — open in their own window on the computer running `npm run dev`.
  The window stays open until you close it; an immediate crash (for example a
  missing toolkit) is reported under the Run button.
- **Web apps** — an `index.html` (or a JavaScript file that touches the DOM) —
  render live in a sandboxed preview frame inside the review drawer. Sibling
  `.css`/`.js` files are inlined into the preview; the code runs sandboxed and
  cannot access the office.

Ask for a UI in the task prompt (for example *"make a basic calculator in
python with ui"*) and the coder bot builds a real window app (tkinter for
Python, a self-contained `index.html` for the web) instead of a text menu.
Before a Python window app is handed to you, the coding backend starts it on
your machine for a second or two (a window may flash briefly) and stops it:
if the app's own code crashes, the error is sent back to the model once for a
fix and the result is tested again. The result under **Code** records whether
the window app was verified, repaired automatically, or could not be tested
here (for example a Python install without Tk, or a machine with no display).
Run is always an explicit action you press — the bot does not execute code on
its own beyond that start-up check.

**Where Python runs.** The interpreter is used on the computer that runs the
local Vite server (the same machine as `npm run dev`) — nothing runs in the
browser or in the cloud. JavaScript always runs under the Node binary already
serving the app, so it needs no setup. Python needs Python 3 installed on that
computer:

- **Windows:** install Python 3 from [python.org](https://www.python.org/downloads/)
  and tick **Add python.exe to PATH** in the installer. The runner looks for
  `py` first, then `python` and `python3`, so a normal install works without
  extra setup. Reopen your terminal after installing. Windows' built-in
  `python`/`python3` names may be Microsoft Store placeholders ("Python was not
  found; run without arguments to install from the Microsoft Store…", exit
  code 9009) — the runner skips those and tells you Python is not installed
  instead of showing that message.
- **macOS / Linux:** Python 3 is usually already present as `python3` (on macOS
  it may prompt to install the command-line tools the first time). The runner
  looks for `python3`, then `python`.
- **Python was installed after the server started:** the running server keeps
  the PATH it had at launch, so restart `npm run dev` after installing Python.
  On Windows the runner also checks the standard install folders
  (`%LOCALAPPDATA%\Programs\Python\Python3*`, `C:\Program Files\Python3*`, and
  the Microsoft Store package folder) even when they are not on PATH.
- **Check the setup:** open the **Run** panel on a task — it shows
  "Python 3.x.y is set up on this machine." (or the reason it cannot be found)
  before you press Run.
- **Custom location:** if Python is installed somewhere unusual, point
  `PYTHON_PATH` at the interpreter — either in your shell
  (`PYTHON_PATH="C:\Python312\python.exe" npm run dev`) or in a project-local
  `.env.local` file, which the Vite server reads on start:

  ```sh
  # .env.local
  PYTHON_PATH=C:\Python312\python.exe
  ```

  `.env.local` can also hold `FFMPEG_PATH` and `KOKORO_MODEL_DIR`. The shell
  environment wins over `.env.local` when both are set. If Python cannot be
  found at all, **Run** reports which path it tried so you can fix it.

**Attach files.** The New task dialog accepts attachments (up to 16 MB each),
stored locally under `.office-media`. Attached text files are passed to the
Writing and Coding backends so they can work from real inputs — for example, a
source file to fix or a spec to write from. Server-task output files live in
`.office-media/outputs`.

The planner follows a **pipeline rule**: rendering depends on a researched
brief. A prompt that asks to *find/source* content and *then* render — like
"look for ghost sightings videos for a Short and render the final MP4" — plans a
**Research** task. The render stage runs only after the brief is approved (via
the **Make video** button), never as a standalone first step. If the planner is
unsure, it still proposes the closest backend; you confirm before anything is
created.

**Research workflow guard.** A research task runs one of two flows: `history`
(general topics) or `uap` (only officially released UFO/UAP footage). The
planner's choice is re-checked against the prompt deterministically — a prompt
with no clear UAP signal (UFO, UAP, DVIDS, AARO, official release, …) is always
forced to `history`, even if it mentions "sighting". So a ghost-sighting brief
runs the history flow, not the UAP flow.

**Cancel tasks.** A **Cancel** button appears on queued and in-progress tasks,
both on the task card and in the review drawer. Cancelling aborts any running
server work, releases the bot back to Idle, and marks the task **Cancelled** so
it can be removed. This un-sticks a bot that was assigned to a task with nothing
to do — a render task with no approved brief now fails fast with a clear message
instead of leaving a bot idle on a stalled task.

## Gemini agent chat

1. Run `npm run dev` and open the localhost URL.
2. Open **Gemini settings**, enter a Google AI Studio API key, and select **Save key**. This keeps the key in the local server’s memory until you clear it or restart Vite.
3. Select **Chat** on an agent card and send a message. Each submitted message asks Gemini 3.5 Flash-Lite for one reply using that agent’s personality and up to eight recent messages.

For a key that survives server restarts, set `GEMINI_API_KEY` in a project-local `.env.local` file and restart Vite. Use the exact variable name shown. Keys entered in the dialog override the environment key for the current server session. Clearing the key disables chat for that session. Remove the value from `.env.local` to disable it after restarts as well.

Casual bot-to-bot chatter picks personality-matched lines locally and uses zero API tokens. Agent chat sends the entered message, the agent's name and personality, and recent turns from that chat to Google. Chat transcripts live in the current browser tab until it reloads. The chat backend runs under both `npm run dev` and `npm run preview`; static files on their own serve just the simulation.

See [PLAN.md](PLAN.md) for the module layout.
