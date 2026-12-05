import { breakBounds, footprint, furniture, pieces, placed, placementError, storageKey } from './furniture.js';
import { breakRoom, floorBounds, hallway, workroom } from './layout.js';
import { planFurnitureRoutes } from './scene/routine.js';

const snap = 0.25;
const hallBounds = { left: floorBounds.west, right: workroom.east, top: workroom.south - 0.6, bottom: hallway.z + 1 };
const snapValue = (value) => Math.round(value / snap) * snap;

export function createBuildUI(office, initialLayout) {
  const get = (id) => document.getElementById(id);
  const opener = get('open-build');
  opener.disabled = !office;
  if (!office) return;
  const dialog = get('build-dialog');
  const area = get('build-area');
  const object = get('build-object');
  const map = get('build-map');
  const ctx = map.getContext('2d');
  const rotate = get('build-rotate');
  const undo = get('build-undo');
  const apply = get('build-save');
  const status = get('build-status');
  let saved = initialLayout;
  let edits = saved;
  let history = [];
  let drag;

  const items = () => furniture.filter((piece) => Boolean(piece.art) === (area.value === 'hall'));
  function projection() {
    const bounds = area.value === 'hall' ? hallBounds : breakBounds;
    const width = bounds.right - bounds.left;
    const height = bounds.bottom - bounds.top;
    const scale = Math.min((map.width - 48) / width, (map.height - 48) / height);
    return { bounds, scale, x: (map.width - width * scale) / 2 - bounds.left * scale,
      y: (map.height - height * scale) / 2 - bounds.top * scale };
  }

  function draw() {
    const { bounds, scale, x, y } = projection();
    const rect = (box) => [x + box.left * scale, y + box.top * scale,
      (box.right - box.left) * scale, (box.bottom - box.top) * scale];
    ctx.clearRect(0, 0, map.width, map.height);
    ctx.fillStyle = '#252b31';
    ctx.fillRect(...rect(bounds));
    ctx.strokeStyle = '#3b484b';
    ctx.beginPath();
    for (let column = Math.ceil(bounds.left / snap) * snap; column < bounds.right; column += snap) {
      ctx.moveTo(x + column * scale, y + bounds.top * scale);
      ctx.lineTo(x + column * scale, y + bounds.bottom * scale);
    }
    for (let row = Math.ceil(bounds.top / snap) * snap; row < bounds.bottom; row += snap) {
      ctx.moveTo(x + bounds.left * scale, y + row * scale);
      ctx.lineTo(x + bounds.right * scale, y + row * scale);
    }
    ctx.stroke();
    ctx.strokeStyle = '#92958a';
    ctx.lineWidth = 3;
    ctx.strokeRect(...rect(bounds));
    if (area.value === 'break') {
      ctx.fillStyle = '#7caa90';
      ctx.fillRect(...rect({ left: breakRoom.doorwayX - breakRoom.doorwayWidth / 2,
        right: breakRoom.doorwayX + breakRoom.doorwayWidth / 2, top: bounds.top - 0.04, bottom: bounds.top + 0.04 }));
    } else {
      ctx.fillStyle = '#394750';
      ctx.fillRect(...rect({ ...bounds, top: workroom.south, bottom: workroom.south + 0.12 }));
      ctx.clearRect(...rect({ left: workroom.doorX - workroom.doorWidth / 2,
        right: workroom.doorX + workroom.doorWidth / 2, top: workroom.south, bottom: workroom.south + 0.12 }));
    }
    for (const piece of items()) {
      const position = drag?.id === piece.id ? drag.position : placed(piece, edits);
      const [px, py, width, depth] = rect(footprint(piece, position));
      const selected = piece.id === object.value;
      ctx.fillStyle = drag?.id === piece.id && drag.error ? '#a35150' : selected ? '#9abc88' : '#597a75';
      ctx.fillRect(px, py, width, depth);
      if (selected) {
        ctx.strokeStyle = '#def3bc';
        ctx.strokeRect(px, py, width, depth);
      }
      if (!piece.art && width > 30 && depth > 22) {
        ctx.font = '600 14px system-ui';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#121d1c';
        ctx.fillText(piece.label, px + width / 2, py + depth / 2, width - 5);
      }
    }
    ctx.lineWidth = 1;
    rotate.disabled = !pieces[object.value] || Boolean(pieces[object.value].art);
    undo.disabled = !history.length;
    apply.disabled = !history.length && edits === saved;
  }

  function selectArea() {
    object.replaceChildren(...items().map((piece) => new Option(piece.label, piece.id)));
    status.textContent = area.value === 'hall' ? 'Frames slide along the Workroom wall.' : '';
    draw();
  }

  function edit(id, next) {
    const piece = pieces[id];
    const old = placed(piece, edits);
    if (old.x === next.x && old.z === next.z && old.turns === next.turns) return;
    const candidate = { ...edits, [id]: next };
    if (piece.x === next.x && piece.z === next.z && next.turns === 0) delete candidate[id];
    const error = placementError(id, next, edits) ||
      (!planFurnitureRoutes(candidate) ? 'Leave enough space for bots to reach each activity.' : '');
    status.textContent = error;
    if (error) return;
    history.push(edits);
    edits = candidate;
  }

  function mapPoint(event) {
    const bounds = map.getBoundingClientRect();
    const { x, y, scale } = projection();
    return [(event.clientX - bounds.left) * map.width / bounds.width / scale - x / scale,
      (event.clientY - bounds.top) * map.height / bounds.height / scale - y / scale];
  }

  opener.addEventListener('click', () => {
    edits = saved;
    history = [];
    selectArea();
    dialog.showModal();
  });
  get('close-build').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => { drag = undefined; });
  area.addEventListener('change', selectArea);
  object.addEventListener('change', draw);
  rotate.addEventListener('click', () => {
    const id = object.value;
    const position = placed(pieces[id], edits);
    edit(id, { x: position.x, z: position.z, turns: (position.turns + 1) % 4 });
    draw();
  });
  undo.addEventListener('click', () => {
    edits = history.pop() ?? saved;
    status.textContent = '';
    draw();
  });
  get('build-reset').addEventListener('click', () => {
    if (Object.keys(edits).length) {
      history.push(edits);
      edits = {};
    }
    status.textContent = 'Default layout ready to apply.';
    draw();
  });
  apply.addEventListener('click', () => {
    const routes = planFurnitureRoutes(edits);
    if (!routes) {
      status.textContent = 'Leave enough space for bots to reach each activity.';
      return;
    }
    try {
      localStorage.setItem(storageKey, JSON.stringify(edits));
    } catch {
      status.textContent = 'The browser could not save this layout.';
      return;
    }
    office.applyFurniture(edits, routes);
    saved = edits;
    dialog.close();
  });
  map.addEventListener('pointerdown', (event) => {
    if (drag || event.button !== 0) return;
    const [x, z] = mapPoint(event);
    const hit = items().find((piece) => {
      const box = footprint(piece, placed(piece, edits), piece.art ? 0.10 : 0);
      return x >= box.left && x <= box.right && z >= box.top && z <= box.bottom;
    });
    if (!hit) return;
    object.value = hit.id;
    const position = placed(hit, edits);
    drag = { id: hit.id, pointerId: event.pointerId, origin: position, position, x, z };
    map.setPointerCapture(event.pointerId);
    draw();
  });
  map.addEventListener('pointermove', (event) => {
    if (event.pointerId !== drag?.pointerId) return;
    const [x, z] = mapPoint(event);
    const { origin, id } = drag;
    drag.position = { x: origin.x + snapValue(x - drag.x),
      z: origin.z + (pieces[id].art ? 0 : snapValue(z - drag.z)), turns: origin.turns };
    drag.error = placementError(id, drag.position, edits);
    draw();
  });
  map.addEventListener('pointerup', (event) => {
    if (event.pointerId !== drag?.pointerId) return;
    const { id, position } = drag;
    drag = undefined;
    edit(id, position);
    draw();
  });
  map.addEventListener('lostpointercapture', () => {
    drag = undefined;
    draw();
  });
  map.addEventListener('keydown', (event) => {
    const direction = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (!direction) return;
    event.preventDefault();
    const id = object.value;
    const piece = pieces[id];
    const position = placed(piece, edits);
    edit(id, { x: position.x + direction[0] * snap,
      z: position.z + (piece.art ? 0 : direction[1] * snap), turns: position.turns });
    draw();
  });
}
