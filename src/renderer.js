import { parseConfig } from './parser.js';
import { routeCables, roundedPath, labelSpot } from './router.js';
import { arrangeModule, readKnob } from './module-layout.js';

export const DEFAULT_OPTIONS = {
  moduleWidth: 120,
  moduleHeight: 250,
  portRadius: 5,
  knobRadius: 15,
  portSpacing: 20,
  knobSpacing: 30,
  // Used by modules whose knobs and labels have no typed positions
  compactKnobRadius: 11,
  compactPortSpacing: 18,
  padding: 20,
  backgroundColor: '#f5f5f5',
  moduleColor: '#e0e0e0',
  portColor: '#555',
  groupColor: '#cfcfcf',
  strokeWidth: 2,
  routing: 'avoid', // 'avoid' goes around modules, 'curve' draws straight across
  numberCables: false // number cables 1, 2, 3... when they have no number
};

// Knobs turn 300 degrees: 0 points to 7 o'clock, 0.5 to 12 and 1 to 5
const KNOB_START = -150;
const KNOB_SWEEP = 300;

// Space around and between the sections of a grouped module
const GROUP_PADDING = 20;
const GROUP_HEADER = 34;
const SECTION_GAP = 40;
const COLUMN_LANE = 15; // room per cable between two columns of modules
const COLUMN_GAP = 30;
const ROW_GAP = 36;
const CABLE_MARGIN = 10; // between a group's frame and the cables inside it

/**
 * Render a complete patch configuration as SVG
 * @param {Object} config - Patch configuration
 * @param {Object} options - Rendering options
 * @returns {string} SVG string
 */
export function renderPatch(config, options = {}) {
  const validated = parseConfig(config);
  const opts = { ...DEFAULT_OPTIONS, ...validated.options, ...options };
  const { boxes, groups } = layout(validated.modules, validated.connections, opts);

  const elements = [];
  const portPositions = new Map();

  // Add extra padding at top if there's a title
  const titleHeight = validated.title ? 50 : 0;
  const topPadding = opts.padding + titleHeight;

  // Calculate canvas size
  let maxX = 0;
  let maxY = 0;

  [...groups, ...boxes].forEach(box => {
    maxX = Math.max(maxX, box.x + box.width);
    maxY = Math.max(maxY, box.y + box.height);
  });

  const width = maxX + opts.padding * 2;
  let height = maxY + opts.padding + topPadding;

  // Render title if present
  if (validated.title) {
    elements.push(
      `<text x="${opts.padding}" y="${opts.padding + 20}" text-anchor="start" font-family="Arial" font-size="18" font-weight="bold" fill="#333">${escapeXml(validated.title)}</text>`
    );
  }

  // Where each group's frame is on the canvas
  const frames = new Map(groups.map(group => [group.name, {
    x: group.x + opts.padding, y: group.y + topPadding, width: group.width, height: group.height
  }]));

  // Render the frames of grouped modules
  groups.forEach(group => {
    const x = group.x + opts.padding;
    const y = group.y + topPadding;
    elements.push(
      `<rect x="${x}" y="${y}" width="${group.width}" height="${group.height}" ` +
      `fill="${opts.groupColor}" stroke="#333" stroke-width="${opts.strokeWidth}" rx="8"/>`
    );
    elements.push(
      `<text x="${x + GROUP_PADDING}" y="${y + 23}" font-family="Arial" font-size="16" font-weight="bold">${escapeXml(group.name)}</text>`
    );
  });

  // Render modules and sections
  boxes.forEach(({ module, key, group, content, x, y, width: moduleWidth, height: moduleHeight }) => {
    const moduleX = x + opts.padding;
    const moduleY = y + topPadding;

    // Module background
    elements.push(
      `<rect x="${moduleX}" y="${moduleY}" width="${moduleWidth}" height="${moduleHeight}" ` +
      `fill="${opts.moduleColor}" stroke="#333" stroke-width="${opts.strokeWidth}" rx="5"/>`
    );

    // Module name
    elements.push(
      `<text x="${moduleX + moduleWidth / 2}" y="${moduleY + 20}" ` +
      `text-anchor="middle" font-family="Arial" font-size="14" font-weight="bold">${escapeXml(module.name)}</text>`
    );

    // Render inputs (left side)
    module.inputs.forEach((input, i) => {
      const portX = moduleX;
      const portY = moduleY + content.portY(i);
      portPositions.set(`${key}:${input}`, { x: portX, y: portY, side: -1, group: frames.get(group) });

      elements.push(
        `<circle cx="${portX}" cy="${portY}" r="${opts.portRadius}" fill="${opts.portColor}"/>`
      );
      elements.push(
        `<text x="${portX + 12}" y="${portY + 4}" font-family="Arial" font-size="10">${escapeXml(input)}</text>`
      );
    });

    // Render outputs (right side)
    module.outputs.forEach((output, i) => {
      const portX = moduleX + moduleWidth;
      const portY = moduleY + content.portY(i);
      portPositions.set(`${key}:${output}`, { x: portX, y: portY, side: 1, group: frames.get(group) });

      elements.push(
        `<circle cx="${portX}" cy="${portY}" r="${opts.portRadius}" fill="${opts.portColor}"/>`
      );
      elements.push(
        `<text x="${portX - 12}" y="${portY + 4}" text-anchor="end" font-family="Arial" font-size="10">${escapeXml(output)}</text>`
      );
    });

    content.controls.forEach(control =>
      elements.push(...renderControl(control, moduleX + control.x, moduleY + control.y)));

    // Render labels
    content.labels.forEach(({ label: field, x: labelX, y: labelY, width: fieldWidth, height: fieldHeight }) => {
      const fieldX = moduleX + labelX;
      const fieldY = moduleY + labelY;

      // Background rectangle
      elements.push(
        `<rect x="${fieldX}" y="${fieldY}" width="${fieldWidth}" height="${fieldHeight}" fill="#f0f0f0" stroke="#999" stroke-width="1" rx="2"/>`
      );

      // Render text - split by newlines
      const lines = (field.text || '').split('\n');
      const fontSize = 9;
      const lineHeight = 11;
      const startY = fieldY + fontSize + 2; // Padding from top

      lines.forEach((line, i) => {
        elements.push(
          `<text x="${fieldX + 4}" y="${startY + i * lineHeight}" font-family="Arial" font-size="${fontSize}" fill="#333">${escapeXml(line)}</text>`
        );
      });

      // Field title (if specified)
      if (field.title) {
        elements.push(
          `<text x="${fieldX + fieldWidth / 2}" y="${fieldY - 4}" text-anchor="middle" font-family="Arial" font-size="8" fill="#666">${escapeXml(field.title)}</text>`
        );
      }
    });
  });

  // Look up both ends of every connection
  const cables = [];
  validated.connections.forEach((conn, index) => {
    const from = portPositions.get(conn.from);
    const to = portPositions.get(conn.to);

    if (!from || !to) {
      console.warn(`Connection ${conn.from} -> ${conn.to} references unknown port`);
      return;
    }

    cables.push({
      from,
      to,
      fromKey: conn.from,
      toKey: conn.to,
      connection: conn,
      color: escapeXml(conn.color),
      label: conn.label,
      number: conn.number ?? (opts.numberCables ? index + 1 : undefined)
    });
  });

  // Cables may run anywhere below the title except through a module, a group
  // they don't connect to, or a group's name
  const routes = opts.routing === 'avoid'
    ? routeCables(
      cables,
      [
        ...boxes.map(box => ({
          x: box.x + opts.padding, y: box.y + topPadding, width: box.width, height: box.height
        })),
        ...groups.map(group => ({
          x: group.x + opts.padding, y: group.y + topPadding + 8, width: group.width, height: 16
        }))
      ],
      // Spare lanes below the modules, in case the gaps between them fill up
      { left: 5, top: titleHeight + 5, right: width - 5, bottom: height + cables.length * opts.portSpacing },
      [...frames.values()],
      // The layout already settled cables within a group
      cables.map(({ connection }) => {
        for (const group of groups) {
          const route = group.routes.get(connection);
          if (route) return route.map(p => ({ x: p.x + opts.padding, y: p.y + topPadding }));
        }
        return null;
      })
    )
    : cables.map(() => null);
  const lowest = Math.max(0, ...routes.flatMap(route => (route || []).map(point => point.y)));
  height = Math.max(height, lowest + opts.padding);

  // Render connections
  cables.forEach((cable, i) => {
    const { from, to, color } = cable;
    if (routes[i]) {
      const path = roundedPath(routes[i]);
      // The pale edge separates cables where they cross
      elements.push(
        `<path d="${path}" fill="none" stroke="#fff" stroke-width="5" opacity="0.8"/>`,
        `<path d="${path}" fill="none" stroke="${color}" stroke-width="2"/>`
      );
    } else {
      const midX = (from.x + to.x) / 2;
      const path = `M ${from.x} ${from.y} Q ${midX} ${from.y}, ${midX} ${(from.y + to.y) / 2} T ${to.x} ${to.y}`;
      elements.push(
        `<path d="${path}" fill="none" stroke="${color}" stroke-width="2" opacity="0.7"/>`
      );
    }
  });

  // Labels go on top of every cable. One that doesn't fit is left out when the
  // cable has a number, because the number at each port still identifies it.
  cables.forEach((cable, i) => {
    if (!cable.label) return;
    const text = [cable.number, cable.label].filter(part => part !== undefined).join(' ');
    const { from, to } = cable;
    const spot = routes[i]
      ? labelSpot(routes[i], routes.filter((route, k) => route && k !== i))
      : { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2, room: Infinity };
    if (spot.room < tagWidth(text) && cable.number !== undefined) return;
    elements.push(tag(spot.x, spot.y, text, cable.color));
  });

  const portNumbers = new Map();
  cables.forEach(cable => {
    if (cable.number === undefined) return;
    [[cable.fromKey, cable.from], [cable.toKey, cable.to]].forEach(([key, port]) => {
      if (!portNumbers.has(key)) portNumbers.set(key, { port, color: cable.color, numbers: new Set() });
      portNumbers.get(key).numbers.add(cable.number);
    });
  });
  portNumbers.forEach(({ port, color, numbers }) => {
    elements.push(tag(port.x, port.y, [...numbers].join(','), color));
  });

  // Build final SVG
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="100%" height="100%" fill="${opts.backgroundColor}"/>
  ${elements.join('\n  ')}
</svg>`;
}

/** Draw one knob, attenuator or value box centred on x, y */
function renderControl({ knob, kind, radius, valueWidth }, x, y) {
  const { value, text } = readKnob(knob);
  const small = kind === 'attenuator';
  const ringRadius = radius + (small ? 2.5 : 3);
  const elements = [];
  const write = (content, tx, ty, size, color, anchor = 'middle') => elements.push(
    `<text x="${tx}" y="${ty}" text-anchor="${anchor}" font-family="Arial" font-size="${size}"${color ? ` fill="${color}"` : ''}>${escapeXml(content)}</text>`
  );

  if (kind === 'box') {
    // A switch or menu: the pointer's angle would mean nothing
    elements.push(
      `<rect x="${x - valueWidth / 2}" y="${y - 9}" width="${valueWidth}" height="18" rx="3" fill="#fff" stroke="#333" stroke-width="1.5"/>`
    );
    write(text, x, y + 3.2, 9);
    write(knob.name, x, y + radius + 12, 9);
    return elements;
  }

  elements.push(
    `<circle cx="${x}" cy="${y}" r="${radius}" fill="#fff" stroke="#333" stroke-width="${small ? 1.5 : 2}"/>`
  );

  // Full travel in grey, then the knob's value over it. A knob that goes both
  // ways fills from the middle.
  const angle = KNOB_START + value * KNOB_SWEEP;
  const from = small || knob.bipolar ? 0 : KNOB_START;
  elements.push(
    `<path d="${arcPath(x, y, ringRadius, KNOB_START, KNOB_START + KNOB_SWEEP)}" ` +
    `fill="none" stroke="#bbb" stroke-width="${small ? 1 : 1.5}"/>`
  );
  if (angle !== from) {
    elements.push(
      `<path d="${arcPath(x, y, ringRadius, Math.min(from, angle), Math.max(from, angle))}" ` +
      `fill="none" stroke="#4CAF50" stroke-width="${small ? 2 : 3}" stroke-linecap="round"/>`
    );
  }

  // Indicator line points to the end of the ring
  const tip = onCircle(x, y, radius - (small ? 1 : 3), angle);
  elements.push(
    `<line x1="${x}" y1="${y}" x2="${tip.x}" y2="${tip.y}" stroke="#333" stroke-width="${small ? 1.5 : 2}"/>`
  );

  if (small) {
    write(text, x + ringRadius + 3, y + 3, 8, '#666', 'start');
  } else {
    write(text, x, y - ringRadius - 4, 9, '#666');
    write(knob.name, x, y + radius + 12, 9);
  }
  return elements;
}

/**
 * Work out where every module, section and group frame goes.
 *
 * Runs in one pass: a group's internal cables depend only on its own sections,
 * so they are routed first, the frame is sized to hold them, and whatever is to
 * the right of or below a group that grew moves over by the same amount.
 * @param {Array} modules - Parsed modules
 * @param {Array} connections - Parsed connections
 * @param {Object} opts - Rendering options
 * @returns {Object} boxes (things with ports and knobs) and groups (frames)
 */
function layout(modules, connections, opts) {
  const size = m => {
    const content = arrangeModule(m, opts);
    return { width: content.width, height: content.height, content };
  };
  const items = modules.map(module => ({
    module,
    x: module.position.x || 0,
    y: module.position.y || 0,
    ...(module.sections ? groupLayout(module, connections, size, opts) : { ...size(module), growX: 0, growY: 0 })
  }));
  placeColumns(items, connections);

  // Room taken by groups that grew, measured from the positions as written
  const shifted = items.map(item => {
    let { x, y } = item;
    // Columns were placed with the final sizes
    if (item.module.column !== undefined) return item;
    items.forEach(other => {
      if (item.x >= other.x + other.width - other.growX) x += other.growX;
      if (item.y >= other.y + other.height - other.growY) y += other.growY;
    });
    return { ...item, x, y };
  });

  const boxes = [];
  const groups = [];
  shifted.forEach(({ module, x, y, width, height, content, sections, routes }) => {
    if (!sections) {
      boxes.push({ module, key: module.name, x, y, width, height, content });
      return;
    }
    sections.forEach(section => boxes.push({ ...section, group: module.name, x: section.x + x, y: section.y + y }));
    groups.push({
      name: module.name,
      x,
      y,
      width,
      height,
      routes: new Map([...routes].map(([conn, points]) => [conn, points.map(p => ({ x: p.x + x, y: p.y + y }))]))
    });
  });
  return { boxes, groups };
}

/**
 * Place modules that have a `column`: each column stacks in order, moving down
 * where that makes a cable straight, and the space between columns depends on how
 * many cables start or end there
 */
function placeColumns(items, connections) {
  const placed = items.filter(item => item.module.column !== undefined);
  const columnOf = port => {
    const item = placed.find(({ module }) =>
      port.startsWith(`${module.name}:`) || (module.sections && port.startsWith(`${module.name}/`)));
    return item && item.module.column;
  };
  const between = connections.filter(conn => columnOf(conn.from) !== undefined &&
    columnOf(conn.to) !== undefined && conn.from.split(/[/:]/)[0] !== conn.to.split(/[/:]/)[0]);
  const columns = [...new Set(placed.map(item => item.module.column))].sort((a, b) => a - b);
  let x = 0;
  columns.forEach((column, i) => {
    const members = placed.filter(item => item.module.column === column);
    members.forEach(item => { item.x = x; });
    // Each output on the left and input on the right needs about one lane
    const ends = new Set(between.flatMap(({ from, to }) => [
      ...(columnOf(from) === column ? [from] : []),
      ...(columnOf(to) === columns[i + 1] && columnOf(from) !== column ? [to] : [])
    ]));
    x += Math.max(...members.map(item => item.width)) + COLUMN_GAP + ends.size * COLUMN_LANE;
  });

  // Aligning never makes the patch taller than its tallest column
  const membersOf = column => placed.filter(item => item.module.column === column);
  const stackHeight = members => members.reduce((sum, item) => sum + item.height + ROW_GAP, -ROW_GAP);
  const limit = Math.max(0, ...columns.map(column => stackHeight(membersOf(column))));
  const settled = new Set();
  const align = column => {
    const members = membersOf(column);
    let next = 0;
    members.forEach(item => {
      item.y = Math.max(next, straightest(item, settled, between) ?? 0);
      next = item.y + item.height + ROW_GAP;
    });
    let floor = limit;
    [...members].reverse().forEach(item => {
      item.y = Math.min(item.y, floor - item.height);
      floor = item.y - ROW_GAP;
    });
    members.forEach(item => settled.add(item));
  };
  // The first column starts as a plain stack, then lines up with what follows
  columns.forEach(align);
  if (columns.length) align(columns[0]);
}

/** How far below a placed item's top edge one of its ports sits, or undefined */
function portHeight(item, port) {
  const cut = port.lastIndexOf(':');
  const key = port.slice(0, cut);
  const name = port.slice(cut + 1);
  const part = item.sections
    ? item.sections.find(section => section.key === key)
    : item.module.name === key && { module: item.module, content: item.content, y: 0 };
  if (!part) return undefined;
  const index = Math.max(part.module.inputs.indexOf(name), part.module.outputs.indexOf(name));
  return index < 0 ? undefined : part.y + part.content.portY(index);
}

/** The top edge that makes most of an item's cables to settled items straight */
function straightest(item, settled, connections) {
  const votes = new Map();
  connections.forEach(({ from, to }) => {
    [[from, to], [to, from]].forEach(([mine, theirs]) => {
      const own = portHeight(item, mine);
      if (own === undefined) return;
      settled.forEach(other => {
        const height = portHeight(other, theirs);
        if (height === undefined) return;
        const y = other.y + height - own;
        if (y >= 0) votes.set(y, (votes.get(y) || 0) + 1);
      });
    });
  });
  return [...votes].sort((a, b) => b[1] - a[1])[0]?.[0];
}

/**
 * Place a group's sections and internal cables, relative to its frame's corner
 * @returns {Object} sections, routes (by connection), width, height, and growX
 *   and growY: how much bigger the cables made the frame
 */
function groupLayout(module, connections, size, opts) {
  const keys = new Set(module.sections.map(section => `${module.name}/${section.name}`));
  const inGroup = port => keys.has(port.slice(0, port.lastIndexOf(':')));
  const internal = connections.filter(conn => inGroup(conn.from) && inGroup(conn.to));

  // Sections without a position fill a grid, left to right and then down. With
  // rows given, each row packs its own sections instead of lining up columns.
  const columns = module.columns || 1;
  const packed = module.sections.some(section => section.row !== undefined);
  const cells = module.sections.map((section, i) => ({
    section,
    ...size(section),
    row: packed ? section.row ?? 1 : Math.floor(i / columns),
    column: i % columns
  }));
  // Only internal cables need lanes between rows
  const rowGap = internal.length ? SECTION_GAP / 2 : SECTION_GAP / 4;
  const largest = (list, side) => Math.max(0, ...list.map(cell => cell[side]));
  const rowTops = new Map();
  let top = 0;
  [...new Set(cells.map(cell => cell.row))].sort((a, b) => a - b).forEach(row => {
    rowTops.set(row, top);
    top += largest(cells.filter(cell => cell.row === row), 'height') + rowGap;
  });
  const sections = cells.map(({ section, row, column, width, height, content }, i) => {
    const before = packed
      ? cells.slice(0, i).filter(cell => cell.row === row).map(cell => cell.width)
      : Array.from({ length: column }, (_, c) => largest(cells.filter(cell => cell.column === c), 'width'));
    const at = section.position || {
      x: before.reduce((sum, cellWidth) => sum + cellWidth + SECTION_GAP, 0),
      y: rowTops.get(row)
    };
    return {
      module: section,
      key: `${module.name}/${section.name}`,
      x: GROUP_PADDING + (at.x || 0),
      y: GROUP_HEADER + (at.y || 0),
      width,
      height,
      content
    };
  });
  const width = module.width || Math.max(0, ...sections.map(s => s.x + s.width)) + GROUP_PADDING;
  const height = module.height || Math.max(0, ...sections.map(s => s.y + s.height)) + GROUP_PADDING;
  const routes = new Map();
  const result = { sections, routes, width, height, growX: 0, growY: 0 };
  if (opts.routing !== 'avoid') return result;

  const frame = { x: 0, y: 0, width, height, growable: true };
  const ports = new Map();
  sections.forEach(({ module: section, key, x, y, width: sectionWidth, content }) => {
    section.inputs.forEach((name, i) =>
      ports.set(`${key}:${name}`, { x, y: y + content.portY(i), side: -1, group: frame }));
    section.outputs.forEach((name, i) =>
      ports.set(`${key}:${name}`, { x: x + sectionWidth, y: y + content.portY(i), side: 1, group: frame }));
  });
  const routable = internal.filter(conn => ports.has(conn.from) && ports.has(conn.to));
  const room = GROUP_PADDING * (internal.length + 1);
  routeCables(
    routable.map(conn => ({
      from: ports.get(conn.from), to: ports.get(conn.to), fromKey: conn.from, toKey: conn.to
    })),
    sections,
    { left: -room, top: GROUP_HEADER, right: width + room, bottom: height + room },
    [frame]
  ).forEach((points, i) => points && routes.set(routable[i], points));

  // Grow the frame around any cable that needed more room
  const points = [...routes.values()].flat();
  const growLeft = Math.max(0, ...points.map(p => CABLE_MARGIN - p.x));
  const growRight = Math.max(0, ...points.map(p => p.x + CABLE_MARGIN - width));
  result.growX = growLeft + growRight;
  result.growY = Math.max(0, ...points.map(p => p.y + CABLE_MARGIN - height));
  result.width += result.growX;
  result.height += result.growY;
  if (growLeft) {
    result.sections = sections.map(s => ({ ...s, x: s.x + growLeft }));
    routes.forEach((route, conn) => routes.set(conn, route.map(p => ({ x: p.x + growLeft, y: p.y }))));
  }
  return result;
}

/** Point on a circle; degrees run clockwise from 12 o'clock */
function onCircle(cx, cy, radius, degrees) {
  const radians = (degrees * Math.PI) / 180;
  return { x: cx + Math.sin(radians) * radius, y: cy - Math.cos(radians) * radius };
}

function arcPath(cx, cy, radius, startDegrees, endDegrees) {
  const start = onCircle(cx, cy, radius, startDegrees);
  const end = onCircle(cx, cy, radius, endDegrees);
  const largeArc = endDegrees - startDegrees > 180 ? 1 : 0;
  return `M ${start.x} ${start.y} A ${radius} ${radius} 0 ${largeArc} 1 ${end.x} ${end.y}`;
}

function tagWidth(text) {
  return Math.max(14, String(text).length * 5 + 8);
}

/** Small rounded tag in a cable's colour */
function tag(x, y, text, color) {
  const width = tagWidth(text);
  return `<rect x="${x - width / 2}" y="${y - 7}" width="${width}" height="14" rx="7" fill="#fff" stroke="${color}" stroke-width="1.5"/>` +
    `<text x="${x}" y="${y + 3.2}" text-anchor="middle" font-family="Arial" font-size="9" fill="#222">${escapeXml(text)}</text>`;
}

/**
 * Escape XML special characters
 * @param {string} str - String to escape
 * @returns {string} Escaped string
 */
function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}
