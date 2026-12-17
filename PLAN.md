# AI Studio project plan

1. Scaffold a local Vite application with separate modules for state, the workspace interface, and the 3D scene.
2. Build a cutaway office with procedural architecture, furniture, plants, screens, and robot avatars.
3. Connect orbit controls, camera presets, and desk picking to a shared selection.
4. Add agent creation and status editing. Persist the roster locally and update scene materials and animation from agent state.
5. Verify the production build and exercise the primary workflows in a browser.

## Source layout

```text
index.html                 Application shell
vite.config.js             Vite setup and local API mounting
src/
  main.js                  UI and scene coordination, task dispatch
  styles.css               Responsive workspace layout
  state.js                 Agent records, roles, and persistence
  personalities.js         Agent voices and local dialogue pools
  chat.js                  Gemini settings and per-agent chat
  ui.js                    Roster, status controls, add-agent and new-task forms
  backends.js              Backend registry: role, server flag, and type mapping
  task-template.js         Task template schema and planner-output validation
  tasks.js                 Task records, presets, and attachment model
  retry.js                 Automatic 20-attempt retries for Gemini-backed requests
  layout.js                Desk positions and shared office dimensions
  scene/
    primitives.js          Geometry and material helpers
    environment.js         Architecture, lighting, and shared furniture
    furnishings.js         Room props, lamps, and rugs
    workstation.js         Desks, screens, and animated avatars
    routine.js             Walking routes, break activities, and conversations
    office-clock.js        Simulated office time and schedule windows
    routine-memory.js      Browser storage for recent activities and conversation partners
    office.js              Renderer, camera navigation, and picking
README.md                  Setup and usage
server/
  gemini.js                Local settings, chat, research, and planner endpoints
  planner.js               Prompt -> validated task template (Gemini classifier)
  gemini-call.js           Shared Gemini JSON call for the task backends
  backends.js              Backend middleware (/api/backends) and output serving
  writing.js               Writing backend (letters, stories, articles, …)
  images.js                Images backend (licensed Commons search + download)
  coding.js                Coding, Testing, and QA backends
  output-files.js          Stored output files for server backends
  history-research.js      Research backend (history workflow)
  uap-research.js          Research backend (UAP workflow)
  shorts-render.js         Video render backend (FFmpeg)
  shorts-speech.js         Gemini narration for renders
  kokoro-speech.js         Local text-to-speech for renders
  shorts-media.js          Video/music upload and serving
  shorts-storyboard.js     Storyboard planning for renders
  attachments.js           Task attachment upload and serving
```

## Backend foundation

The task runner dispatches through a registry (`src/backends.js`) instead of
hardcoded branches. Each backend declares the bot roles it serves, whether it
runs on the local server (vs. the in-office simulation), and the template fields
a planner may fill. Adding coding, testing, or QA later means registering a
backend and a handler — no rewiring of the task runner.

The planner (`server/planner.js`, route `/api/gemini/plan`) reads a free-form
prompt and any attached files and returns a validated task template
(`src/task-template.js`): backend, role, title, prompt, and backend-specific
fields. The New task dialog shows the proposal for confirmation before saving
it as a reusable preset. Attachments (`server/attachments.js`,
`/api/attachments`) let a task carry real inputs for code, test, and QA work.

Server backends share one execution path: the task runner posts a task's
prompt, planned fields, attachment references, and (on a revision) the previous
artifact with the reviewer's notes to `/api/backends/:backend`, and stores the
returned artifact for review. Writing (`server/writing.js`), images
(`server/images.js`), coding, testing, and QA (`server/coding.js`) join
research and render as real server-backed engines; their output files are
served from `/api/backends/file/:id`.

Automation and scheduling build on this registry: running a registered backend
handler on a schedule is a future step that needs no new task model.
