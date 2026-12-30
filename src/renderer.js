import { parseConfig } from './parser.js';
import { routeCables, roundedPath, labelSpot } from './router.js';

const DEFAULT_OPTIONS = {
  moduleWidth: 120,
  moduleHeight: 250,
  portRadius: 5,
  knobRadius: 15,
  portSpacing: 20,
  knobSpacing: 30,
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

/**
 * Render a complete patch configuration as SVG
 * @param {Object} config - Patch configuration
 * @param {Object} options - Rendering options
 * @returns {string} SVG string
 */
export function renderPatch(config, options = {}) {
  const validated = parseConfig(config);
  const opts = { ...DEFAULT_OPTIONS, ...validated.options, ...options };
  const { boxes, groups } = layout(validated.modules, opts);

  const elements = [];
  const portPositions = new Map();

  // Add extra padding at top if there's a title
  const titleHeight = validated.title ? 40 : 0;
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
  boxes.forEach(({ module, key, x, y, width: moduleWidth, height: moduleHeight }) => {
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
      const portY = moduleY + 40 + i * opts.portSpacing;
      portPositions.set(`${key}:${input}`, { x: portX, y: portY, side: -1 });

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
      const portY = moduleY + 40 + i * opts.portSpacing;
      portPositions.set(`${key}:${output}`, { x: portX, y: portY, side: 1 });

      elements.push(
        `<circle cx="${portX}" cy="${portY}" r="${opts.portRadius}" fill="${opts.portColor}"/>`
      );
      elements.push(
        `<text x="${portX - 12}" y="${portY + 4}" text-anchor="end" font-family="Arial" font-size="10">${escapeXml(output)}</text>`
      );
    });

    // Render knobs
    module.knobs.forEach((knob, i) => {
      // Use custom position if provided, otherwise calculate default position
      let knobX, knobY;
      if (knob.position) {
        knobX = moduleX + knob.position.x;
        knobY = moduleY + knob.position.y;
      } else {
        knobX = moduleX + moduleWidth / 2 + (i - (module.knobs.length - 1) / 2) * opts.knobSpacing;
        knobY = moduleY + moduleHeight - 40;
      }

      // Use custom radius if provided, otherwise use default
      const knobRadius = knob.radius !== undefined ? knob.radius : opts.knobRadius;

      // Knob circle
      elements.push(
        `<circle cx="${knobX}" cy="${knobY}" r="${knobRadius}" fill="#fff" stroke="#333" stroke-width="2"/>`
      );

      // Value ring and indicator
      let value = knob.value !== undefined ? knob.value : 0.5;
      let displayIndex;
      
      // For discrete positions: if value is an integer, treat as index; otherwise as 0-1 normalized
      if (knob.positions && Array.isArray(knob.positions)) {
        if (Number.isInteger(knob.value)) {
          // Integer value >= 1 = direct index
          displayIndex = knob.value;
          value = knob.value / Math.max(1, knob.positions.length - 1); // Normalize for visual display
        } else {
          // Float value or 0 = normalized (0-1)
          displayIndex = Math.round(value * (knob.positions.length - 1));
        }
      }
      
      value = Math.min(1, Math.max(0, value));
      const angle = KNOB_START + value * KNOB_SWEEP;
      const ringRadius = knobRadius + 3;

      // Full travel in grey, then the knob's value over it
      elements.push(
        `<path d="${arcPath(knobX, knobY, ringRadius, KNOB_START, KNOB_START + KNOB_SWEEP)}" ` +
        `fill="none" stroke="#bbb" stroke-width="1.5"/>`
      );
      if (value > 0) {
        elements.push(
          `<path d="${arcPath(knobX, knobY, ringRadius, KNOB_START, angle)}" ` +
          `fill="none" stroke="#4CAF50" stroke-width="3" stroke-linecap="round"/>`
        );
      }

      // Indicator line points to the end of the ring
      const { x: indicatorX, y: indicatorY } = onCircle(knobX, knobY, knobRadius - 3, angle);

      elements.push(
        `<line x1="${knobX}" y1="${knobY}" x2="${indicatorX}" y2="${indicatorY}" stroke="#333" stroke-width="2"/>`
      );

      // Knob value above the halo
      let valueText;
      if (knob.display !== undefined) {
        // Real-world value such as "55 Hz" or "2:00"
        valueText = escapeXml(knob.display);
      } else if (knob.positions && Array.isArray(knob.positions)) {
        // Discrete positions: show the label of the selected position
        valueText = escapeXml(knob.positions[displayIndex] ?? '');
      } else {
        // Continuous: show percentage
        valueText = (value * 100).toFixed(0);
      }
      elements.push(
        `<text x="${knobX}" y="${knobY - ringRadius - 4}" text-anchor="middle" font-family="Arial" font-size="9" fill="#666">${valueText}</text>`
      );

      // Knob label
      elements.push(
        `<text x="${knobX}" y="${knobY + knobRadius + 12}" text-anchor="middle" font-family="Arial" font-size="9">${escapeXml(knob.name)}</text>`
      );
    });

    // Render labels
    (module.labels || []).forEach((field, i) => {
      // Use custom position if provided, otherwise calculate default position
      let fieldX, fieldY;
      if (field.position) {
        fieldX = moduleX + field.position.x;
        fieldY = moduleY + field.position.y;
      } else {
        // Default: center horizontally, stack vertically below knobs
        fieldX = moduleX + 10;
        fieldY = moduleY + moduleHeight - 80 - (i * 30);
      }

      const fieldWidth = field.width || 100;
      const fieldHeight = field.height || 20;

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
      color: escapeXml(conn.color),
      label: conn.label,
      number: conn.number ?? (opts.numberCables ? index + 1 : undefined)
    });
  });

  // Cables may run anywhere below the title except through a module or a
  // group's name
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
      { left: 5, top: titleHeight + 5, right: width - 5, bottom: height + cables.length * opts.portSpacing }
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

/**
 * Work out where every module, section and group frame goes
 * @param {Array} modules - Parsed modules
 * @param {Object} opts - Rendering options
 * @returns {Object} boxes (things with ports and knobs) and groups (frames)
 */
function layout(modules, opts) {
  const boxes = [];
  const groups = [];

  modules.forEach(module => {
    const x = module.position.x || 0;
    const y = module.position.y || 0;
    const size = m => ({
      width: m.width || opts.moduleWidth,
      height: m.height || opts.moduleHeight
    });

    if (!module.sections) {
      boxes.push({ module, key: module.name, x, y, ...size(module) });
      return;
    }

    // Sections without a position fill a grid, left to right and then down
    const columns = module.columns || 1;
    const cellWidth = Math.max(0, ...module.sections.map(s => size(s).width)) + SECTION_GAP;
    const cellHeight = Math.max(0, ...module.sections.map(s => size(s).height)) + SECTION_GAP / 2;
    let right = 0;
    let bottom = 0;
    module.sections.forEach((section, i) => {
      const at = section.position || {
        x: (i % columns) * cellWidth,
        y: Math.floor(i / columns) * cellHeight
      };
      const box = {
        module: section,
        key: `${module.name}/${section.name}`,
        x: x + GROUP_PADDING + (at.x || 0),
        y: y + GROUP_HEADER + (at.y || 0),
        ...size(section)
      };
      boxes.push(box);
      right = Math.max(right, box.x + box.width - x);
      bottom = Math.max(bottom, box.y + box.height - y);
    });
    groups.push({
      name: module.name,
      x,
      y,
      width: module.width || right + GROUP_PADDING,
      height: module.height || bottom + GROUP_PADDING
    });
  });

  return { boxes, groups };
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
