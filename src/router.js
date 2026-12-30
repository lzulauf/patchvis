/**
 * Orthogonal cable router: finds paths that go around modules.
 *
 * Works on a sparse grid (regular lines plus every port's exact row) with an
 * A* search. Turning, crossing other cables and running on top of them all
 * cost extra, so cables spread out into separate lanes.
 */

const GRID = 10;
const CLEARANCE = 8; // minimum gap between a cable and a module
const STUB = 10; // straight run out of a port before the first turn
const TURN_COST = 40;
const CROSS_COST = 15;
const OVERLAP_COST = 400;
const FRAME_COST = 2; // extra per unit on the wrong side of a cable's own group
const FRAME_CROSS_COST = 150; // each time a cable passes through its group's frame
const MIN_GAP = 8; // parallel cables closer than this count as overlapping
const LANE_GAP = 15; // preferred gap; a short stretch may be closer
const NEAR_COST = 2; // per unit closer than LANE_GAP
const REROUTES = 2; // times each cable is retried once the others are in place

/** Minimal binary heap of [priority, value] pairs. */
class Heap {
  constructor() {
    this.items = [];
  }

  push(priority, value) {
    const a = this.items;
    let i = a.push([priority, value]) - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (a[parent][0] <= a[i][0]) break;
      [a[parent], a[i]] = [a[i], a[parent]];
      i = parent;
    }
  }

  pop() {
    const a = this.items;
    const top = a[0];
    const last = a.pop();
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        let child = 2 * i + 1;
        if (child >= a.length) break;
        if (child + 1 < a.length && a[child + 1][0] < a[child][0]) child++;
        if (a[i][0] <= a[child][0]) break;
        [a[child], a[i]] = [a[i], a[child]];
        i = child;
      }
    }
    return top;
  }
}

function gridLines(min, max, extra) {
  const lines = new Set(extra.filter(v => v >= min && v <= max));
  for (let v = Math.ceil(min / GRID) * GRID; v <= max; v += GRID) lines.add(v);
  return [...lines].sort((a, b) => a - b);
}

/** Drop repeated points and points in the middle of a straight run. */
function simplify(points) {
  const result = [];
  for (const p of points) {
    const n = result.length;
    if (n && result[n - 1].x === p.x && result[n - 1].y === p.y) continue;
    if (n > 1) {
      const a = result[n - 2];
      const b = result[n - 1];
      if ((a.x === b.x && b.x === p.x) || (a.y === b.y && b.y === p.y)) result.pop();
    }
    result.push(p);
  }
  return result;
}

/**
 * Route cables around obstacles.
 * @param {Array} cables - {from, to, fromKey, toKey}; from and to are ports as
 *   {x, y, side, group}, where side is 1 for a right edge and -1 for a left edge,
 *   and group is the frame in `groups` that holds the port, if any
 * @param {Array} obstacles - {x, y, width, height} rectangles to avoid
 * @param {Object} bounds - {left, top, right, bottom} area cables may use
 * @param {Array} groups - {x, y, width, height} group frames: solid for cables
 *   that don't connect to something inside them
 *   that don't connect to something inside them. A `growable` frame can still be
 *   resized, so cables may cross it or run along it
 * @param {Array} fixed - routes already settled, by cable index
 * @returns {Array} One list of {x, y} points per cable, or null if none fits
 */
export function routeCables(cables, obstacles, bounds, groups = [], fixed = []) {
  const exit = port => ({ x: port.x + port.side * STUB, y: port.y });
  const exits = cables.flatMap(c => [exit(c.from), exit(c.to)]);
  // Lines just outside every module, so narrow gaps between them stay usable
  const solids = [...obstacles, ...groups];
  const xs = gridLines(bounds.left, bounds.right, [
    ...exits.map(p => p.x), ...solids.flatMap(o => [o.x - STUB, o.x + o.width + STUB])
  ]);
  const ys = gridLines(bounds.top, bounds.bottom, [
    ...exits.map(p => p.y), ...solids.flatMap(o => [o.y - STUB, o.y + o.height + STUB])
  ]);
  const cols = xs.length;
  const rows = ys.length;
  const xIndex = new Map(xs.map((v, i) => [v, i]));
  const yIndex = new Map(ys.map((v, i) => [v, i]));

  function markCells(cells, o, margin) {
    for (let r = 0; r < rows; r++) {
      if (ys[r] <= o.y - margin || ys[r] >= o.y + o.height + margin) continue;
      for (let c = 0; c < cols; c++) {
        if (xs[c] > o.x - margin && xs[c] < o.x + o.width + margin) cells[r * cols + c] = 1;
      }
    }
    return cells;
  }

  const solid = new Uint8Array(cols * rows);
  obstacles.forEach(o => markCells(solid, o, CLEARANCE));
  const inside = new Map(groups.map(g => [g, markCells(new Uint8Array(cols * rows), g, 0)]));

  /** Cells this cable can't use: modules, plus groups it doesn't connect to. */
  function blockedFor(cable) {
    const cells = solid.slice();
    groups.forEach(g => {
      if (g !== cable.from.group && g !== cable.to.group) markCells(cells, g, CLEARANCE);
    });
    return cells;
  }

  /**
   * Keep a cable within its group when both ends are in it, and take the short
   * way in or out when only one is. Never run along the frame itself.
   */
  function frameCost(a, b, cell, previousCell, cable) {
    const horizontal = a.y === b.y;
    const length = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
    const internal = cable.from.group === cable.to.group;
    let cost = 0;
    for (const g of new Set([cable.from.group, cable.to.group])) {
      if (!g) continue;
      if (Boolean(inside.get(g)[cell]) !== internal) cost += length * FRAME_COST;
      if (g.growable) continue;
      if (inside.get(g)[cell] !== inside.get(g)[previousCell]) cost += FRAME_CROSS_COST;
      const at = horizontal ? a.y : a.x;
      const edges = horizontal ? [g.y, g.y + g.height] : [g.x, g.x + g.width];
      const [min, max] = horizontal ? [g.x, g.x + g.width] : [g.y, g.y + g.height];
      const low = horizontal ? Math.min(a.x, b.x) : Math.min(a.y, b.y);
      if (low < max && low + length > min && edges.some(e => Math.abs(e - at) < CLEARANCE)) {
        cost += OVERLAP_COST;
      }
    }
    return cost;
  }

  let placed = []; // {horizontal, at, min, max, cable}

  function trafficCost(a, b, cable) {
    const horizontal = a.y === b.y;
    const at = horizontal ? a.y : a.x;
    const min = horizontal ? Math.min(a.x, b.x) : Math.min(a.y, b.y);
    const max = horizontal ? Math.max(a.x, b.x) : Math.max(a.y, b.y);
    let cost = 0;
    for (const s of placed) {
      // Cables that share a port may share a lane
      if (s.cable.fromKey === cable.fromKey || s.cable.toKey === cable.toKey) continue;
      if (s.horizontal === horizontal) {
        const gap = Math.abs(s.at - at);
        if (gap >= LANE_GAP || s.min >= max || s.max <= min) continue;
        cost += gap < MIN_GAP ? OVERLAP_COST : NEAR_COST * (Math.min(max, s.max) - Math.max(min, s.min));
      } else if (s.at >= min && s.at < max && at > s.min && at < s.max) {
        cost += CROSS_COST;
      }
    }
    return cost;
  }

  function search(cable, blocked) {
    const start = exit(cable.from);
    const goal = exit(cable.to);
    const sc = xIndex.get(start.x);
    const sr = yIndex.get(start.y);
    const gc = xIndex.get(goal.x);
    const gr = yIndex.get(goal.y);
    if ([sc, sr, gc, gr].includes(undefined)) return null;
    const goalCell = gr * cols + gc;
    if (blocked[sr * cols + sc] || blocked[goalCell]) return null;

    // State = cell * 2 + direction of arrival (0 horizontal, 1 vertical)
    const best = new Float64Array(cols * rows * 2).fill(Infinity);
    const previous = new Int32Array(cols * rows * 2).fill(-1);
    const closed = new Uint8Array(cols * rows * 2);
    const heap = new Heap();
    const first = (sr * cols + sc) * 2;
    best[first] = 0;
    heap.push(0, first);

    while (heap.items.length) {
      const state = heap.pop()[1];
      if (closed[state]) continue;
      closed[state] = 1;
      const cell = state >> 1;
      const direction = state & 1;
      const c = cell % cols;
      const r = (cell - c) / cols;

      if (cell === goalCell && direction === 0) {
        const points = [];
        for (let s = state; s !== -1; s = previous[s]) {
          const pc = (s >> 1) % cols;
          points.push({ x: xs[pc], y: ys[((s >> 1) - pc) / cols] });
        }
        return points.reverse();
      }

      // Turn in place
      const turned = state ^ 1;
      if (best[state] + TURN_COST < best[turned]) {
        best[turned] = best[state] + TURN_COST;
        previous[turned] = state;
        heap.push(best[turned] + Math.abs(xs[c] - goal.x) + Math.abs(ys[r] - goal.y), turned);
      }

      // Step along the current direction
      for (const step of [-1, 1]) {
        const nc = direction === 0 ? c + step : c;
        const nr = direction === 1 ? r + step : r;
        if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
        const next = nr * cols + nc;
        if (blocked[next]) continue;
        const from = { x: xs[c], y: ys[r] };
        const to = { x: xs[nc], y: ys[nr] };
        const cost = best[state] + Math.abs(to.x - from.x) + Math.abs(to.y - from.y) +
          trafficCost(from, to, cable) + frameCost(from, to, next, cell, cable);
        const nextState = next * 2 + direction;
        if (cost < best[nextState]) {
          best[nextState] = cost;
          previous[nextState] = state;
          heap.push(cost + Math.abs(to.x - goal.x) + Math.abs(to.y - goal.y), nextState);
        }
      }
    }
    return null;
  }

  // Shortest cables first: they have the fewest alternatives
  const span = c => Math.abs(c.from.x - c.to.x) + Math.abs(c.from.y - c.to.y);
  const order = cables.map((_, i) => i).sort((a, b) => span(cables[a]) - span(cables[b]));
  const routes = new Array(cables.length).fill(null);

  function place(i, points) {
    routes[i] = points;
    for (let k = 1; k < points.length; k++) {
      const a = points[k - 1];
      const b = points[k];
      const horizontal = a.y === b.y;
      placed.push({
        horizontal,
        at: horizontal ? a.y : a.x,
        min: horizontal ? Math.min(a.x, b.x) : Math.min(a.y, b.y),
        max: horizontal ? Math.max(a.x, b.x) : Math.max(a.y, b.y),
        cable: cables[i]
      });
    }
  }

  fixed.forEach((points, i) => points && place(i, points));

  // Early cables can't know where later ones go, so go round again: each cable
  // gives up its route and looks for the best one among the others
  for (let round = 0; round <= REROUTES; round++) {
    for (const i of order) {
      if (fixed[i]) continue;
      const cable = cables[i];
      placed = placed.filter(segment => segment.cable !== cable);
      // If a group closes off every way round, going through it beats no route
      const middle = search(cable, blockedFor(cable)) || search(cable, solid);
      if (!middle) continue;
      place(i, simplify([
        { x: cable.from.x, y: cable.from.y },
        ...middle,
        { x: cable.to.x, y: cable.to.y }
      ]));
    }
  }
  return routes;
}

/** SVG path through the points, with rounded corners. */
export function roundedPath(points, radius = 7) {
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [a, b, c] = [points[i - 1], points[i], points[i + 1]];
    const inLength = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
    const outLength = Math.abs(c.x - b.x) + Math.abs(c.y - b.y);
    const r = Math.min(radius, inLength / 2, outLength / 2);
    d += ` L ${b.x - Math.sign(b.x - a.x) * r} ${b.y - Math.sign(b.y - a.y) * r}`;
    d += ` Q ${b.x} ${b.y}, ${b.x + Math.sign(c.x - b.x) * r} ${b.y + Math.sign(c.y - b.y) * r}`;
  }
  const end = points[points.length - 1];
  return `${d} L ${end.x} ${end.y}`;
}

/**
 * Pick the spot for a cable's label: the middle of its longest horizontal
 * stretch that no other cable crosses.
 */
export function labelSpot(points, otherRoutes) {
  let best = null;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (a.y !== b.y) continue;
    const min = Math.min(a.x, b.x) + 12;
    const max = Math.max(a.x, b.x) - 12;
    const cuts = [min, max];
    for (const route of otherRoutes) {
      for (let k = 1; k < route.length; k++) {
        const p = route[k - 1];
        const q = route[k];
        if (p.x === q.x && p.x > min && p.x < max &&
            Math.min(p.y, q.y) - 8 < a.y && Math.max(p.y, q.y) + 8 > a.y) {
          cuts.push(p.x);
        }
      }
    }
    cuts.sort((m, n) => m - n);
    for (let k = 1; k < cuts.length; k++) {
      const room = cuts[k] - cuts[k - 1];
      if (!best || room > best.room) best = { x: (cuts[k] + cuts[k - 1]) / 2, y: a.y, room };
    }
  }
  if (best) return best;
  const a = points[0];
  const b = points[1];
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, room: 0 };
}
