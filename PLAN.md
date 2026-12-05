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
  main.js                  UI and scene coordination
  styles.css               Responsive workspace layout
  state.js                 Agent records, roles, and persistence
  personalities.js         Agent voices and local dialogue pools
  chat.js                  Gemini settings and per-agent chat
  ui.js                    Roster, status controls, and add-agent form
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
server/gemini.js           Local settings and Gemini chat endpoint
```
