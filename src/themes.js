/**
 * A theme is a set of rendering options plus `components`, the functions that
 * draw each part (see components.js). Any single option can be overridden on its
 * own too, such as `options: {theme: dark, valueColor: '#fc0'}`.
 */
import {
  COMPONENTS, KNOB_START, KNOB_SWEEP, arcPath, knobSpan, knobText, onCircle, text
} from './components.js';

// The original look, and the starting point for the other themes
const classic = {
  backgroundColor: '#f5f5f5',
  moduleColor: '#e0e0e0',
  groupColor: '#cfcfcf',
  portColor: '#555',
  strokeColor: '#333', // outlines and knob pointers
  strokeWidth: 2,
  cornerRadius: 5,
  titleColor: '#333', // the patch's title and text screens
  textColor: '#000',
  mutedColor: '#666', // knob values
  controlColor: '#fff', // knob faces and value boxes
  trackColor: '#bbb', // a knob's full travel
  valueColor: '#4CAF50', // how far a knob is turned
  labelColor: '#f0f0f0', // text screens
  labelStrokeColor: '#999',
  tagColor: '#fff', // cable numbers and names
  tagTextColor: '#222',
  cableEdgeColor: '#fff', // separates cables where they cross
  cableEdgeOpacity: 0.8,
  cableColors: {}, // a cable's colour in the patch: the colour to draw it in
  cableDashes: {}, // a cable's colour in the patch: an SVG dash pattern
  fontFamily: 'Arial',
  textScale: 1, // width of the font compared with Arial
  components: {}
};

/** A pie slice of a circle */
function wedge(x, y, radius, from, to) {
  return `${arcPath(x, y, radius, from, to)} L ${x} ${y} Z`;
}

/** Marks around a knob's travel */
function ticks({ x, y }, inner, outer, count, color, width = 1) {
  return Array.from({ length: count }, (_, i) => {
    const angle = KNOB_START + (i / (count - 1)) * KNOB_SWEEP;
    const a = onCircle(x, y, inner, angle);
    const b = onCircle(x, y, outer, angle);
    return `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="${color}" stroke-width="${width}"/>`;
  }).join('');
}

/** The value text beside an attenuator */
function attenuatorText({ text: value, x, y, radius }, theme) {
  return text(value, x + radius + 5.5, y + 3, theme, { size: 8, color: theme.mutedColor, anchor: 'start' });
}

function portName({ name, kind, x, y }, theme) {
  return kind === 'input'
    ? text(name, x + 12, y + 4, theme, { size: 10, anchor: 'start' })
    : text(name, x - 12, y + 4, theme, { size: 10, anchor: 'end' });
}

// Light: white cards, calm outlines, and colour kept for cables and values
const softKnob = (props, theme, small) => {
  const { x, y, radius, angle } = props;
  const ring = radius + (small ? 1.5 : 1);
  const width = small ? 2 : 3;
  const { from, to } = knobSpan(props);
  const inner = onCircle(x, y, radius * 0.3, angle);
  const outer = onCircle(x, y, radius - (small ? 1.5 : 3.5), angle);
  return `<path d="${arcPath(x, y, ring, KNOB_START, KNOB_START + KNOB_SWEEP)}" fill="none" stroke="${theme.trackColor}" stroke-width="${width}" stroke-linecap="round"/>` +
    (from === to ? '' : `<path d="${arcPath(x, y, ring, from, to)}" fill="none" stroke="${theme.valueColor}" stroke-width="${width}" stroke-linecap="round"/>`) +
    `<circle cx="${x}" cy="${y}" r="${radius - (small ? 0.5 : 2)}" fill="${theme.controlColor}"/>` +
    `<line x1="${inner.x}" y1="${inner.y}" x2="${outer.x}" y2="${outer.y}" stroke="${theme.titleColor}" stroke-width="${small ? 1.5 : 2.25}" stroke-linecap="round"/>`;
};
const lightComponents = {
  group: ({ name, x, y, width, height }, theme) =>
    `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${theme.groupColor}" stroke="${theme.groupStrokeColor}" stroke-width="1" rx="${theme.cornerRadius + 4}"/>` +
    text(name, x + 20, y + 23, theme, { size: 15, bold: true, anchor: 'start', color: theme.titleColor }),
  module: ({ name, x, y, width, height }, theme) => {
    const r = theme.cornerRadius;
    return `<rect x="${x}" y="${y + 2}" width="${width}" height="${height}" rx="${r}" fill="${theme.titleColor}" opacity="0.1"/>` +
      `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${r}" fill="${theme.moduleColor}"/>` +
      `<path d="M ${x} ${y + 25} V ${y + r} Q ${x} ${y}, ${x + r} ${y} H ${x + width - r} Q ${x + width} ${y}, ${x + width} ${y + r} V ${y + 25} Z" fill="${theme.headerColor}"/>` +
      `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${r}" fill="none" stroke="${theme.strokeColor}" stroke-width="${theme.strokeWidth}"/>` +
      text(name, x + width / 2, y + 17.5, theme, { size: 13, bold: true, color: theme.titleColor });
  },
  // Patched ports are solid; free ones are open and quieter
  port: (props, theme) => props.connected
    ? `<circle cx="${props.x}" cy="${props.y}" r="${theme.portRadius}" fill="${theme.portColor}"/>` + portName(props, theme)
    : `<circle cx="${props.x}" cy="${props.y}" r="${theme.portRadius - 1}" fill="${theme.moduleColor}" stroke="${theme.portColor}" stroke-width="1.5"/>` +
      portName(props, { ...theme, textColor: theme.mutedColor }),
  knob: (props, theme) => softKnob(props, theme, false) + knobText(props, theme),
  attenuator: (props, theme) => softKnob(props, theme, true) + attenuatorText(props, theme),
  box: ({ name, text: content, width, radius, x, y }, theme) =>
    `<rect x="${x - width / 2}" y="${y - 9}" width="${width}" height="18" rx="4" fill="${theme.boxColor}" stroke="${theme.valueColor}" stroke-width="1"/>` +
    text(content, x, y + 3.2, theme, { bold: true, color: theme.boxTextColor }) +
    text(name, x, y + radius + 12, theme),
  // Solid tags read at a glance and match their cable
  tag: ({ text: content, color, width, x, y }, theme) =>
    `<rect x="${x - width / 2}" y="${y - 7}" width="${width}" height="14" rx="7" fill="${color}" stroke="${theme.tagColor}" stroke-width="1.25"/>` +
    text(content, x, y + 3.2, theme, { bold: true, color: theme.tagTextColor })
};

// Dark: gauges with no knob face, and glowing cables
const gauge = (props, theme, width) => {
  const { x, y, radius, angle } = props;
  const { from, to } = knobSpan(props);
  const end = onCircle(x, y, radius, angle);
  return `<path d="${arcPath(x, y, radius, KNOB_START, KNOB_START + KNOB_SWEEP)}" fill="none" stroke="${theme.trackColor}" stroke-width="${width}" stroke-linecap="round"/>` +
    (from === to ? '' : `<path d="${arcPath(x, y, radius, from, to)}" fill="none" stroke="${theme.valueColor}" stroke-width="${width}" stroke-linecap="round"/>`) +
    `<circle cx="${end.x}" cy="${end.y}" r="${width * 0.8}" fill="${theme.titleColor}"/>`;
};
const darkComponents = {
  port: (props, theme) =>
    `<circle cx="${props.x}" cy="${props.y}" r="${theme.portRadius - 0.5}" fill="${theme.backgroundColor}" stroke="${theme.portColor}" stroke-width="2"/>` +
    portName(props, theme),
  knob: (props, theme) => gauge(props, theme, 4) + knobText(props, theme),
  attenuator: (props, theme) => gauge(props, theme, 2) + attenuatorText(props, theme),
  cable: ({ path, color }, theme) =>
    `<path d="${path}" fill="none" stroke="${theme.cableEdgeColor}" stroke-width="7"/>` +
    `<path d="${path}" fill="none" stroke="${color}" stroke-width="6" opacity="0.22"/>` +
    `<path d="${path}" fill="none" stroke="${color}" stroke-width="2"/>`
};

// Blueprint: a drafting sheet, with knobs as dimensioned circles
const drafted = (props, theme, marks) => {
  const { x, y, radius, angle } = props;
  const tip = onCircle(x, y, radius + 3, angle);
  const arm = radius + 2;
  return `<circle cx="${x}" cy="${y}" r="${radius}" fill="none" stroke="${theme.strokeColor}" stroke-width="1"/>` +
    `<path d="M ${x - arm} ${y} H ${x + arm} M ${x} ${y - arm} V ${y + arm}" stroke="${theme.trackColor}" stroke-width="0.75" stroke-dasharray="4 1.5 1 1.5"/>` +
    marks +
    `<line x1="${x}" y1="${y}" x2="${tip.x}" y2="${tip.y}" stroke="${theme.valueColor}" stroke-width="1.75"/>` +
    `<circle cx="${x}" cy="${y}" r="1.5" fill="${theme.valueColor}"/>`;
};
const blueprintComponents = {
  defs: (_, theme) =>
    `<pattern id="blueprint-grid" width="50" height="50" patternUnits="userSpaceOnUse">` +
    `<path d="M 10 0 V 50 M 20 0 V 50 M 30 0 V 50 M 40 0 V 50 M 0 10 H 50 M 0 20 H 50 M 0 30 H 50 M 0 40 H 50" stroke="${theme.trackColor}" stroke-width="0.5" opacity="0.25"/>` +
    `<path d="M 0 0 V 50 M 0 0 H 50" stroke="${theme.trackColor}" stroke-width="1" opacity="0.45"/></pattern>`,
  background: (_, theme) =>
    `<rect width="100%" height="100%" fill="${theme.backgroundColor}"/><rect width="100%" height="100%" fill="url(#blueprint-grid)"/>`,
  module: (props, theme) => {
    const { x, y, width, height } = props;
    // Lines overshoot at the corners, the way a draftsman rules them
    return `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${theme.moduleColor}"/>` +
      `<path d="M ${x - 5} ${y} H ${x + width + 5} M ${x - 5} ${y + height} H ${x + width + 5} M ${x} ${y - 5} V ${y + height + 5} M ${x + width} ${y - 5} V ${y + height + 5}" ` +
      `stroke="${theme.strokeColor}" stroke-width="${theme.strokeWidth}"/>` +
      text(props.name.toUpperCase(), x + width / 2, y + 19, theme, { size: 12, bold: true, color: theme.titleColor });
  },
  group: ({ name, x, y, width, height }, theme) =>
    `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${theme.groupColor}" stroke="${theme.strokeColor}" stroke-width="1" stroke-dasharray="12 4 2 4"/>` +
    text(name.toUpperCase(), x + 20, y + 22, theme, { size: 14, bold: true, anchor: 'start', color: theme.titleColor }),
  port: (props, theme) => {
    const { x, y } = props;
    return `<rect x="${x - 4}" y="${y - 4}" width="8" height="8" fill="${props.connected ? theme.portColor : theme.moduleColor}" stroke="${theme.portColor}" stroke-width="1.25"/>` +
      portName(props, theme);
  },
  knob: (props, theme) =>
    drafted(props, theme, ticks(props, props.radius, props.radius + 3, 11, theme.strokeColor, 0.75)) + knobText(props, theme),
  attenuator: (props, theme) => drafted(props, theme, '') + attenuatorText(props, theme)
};

// Print: solid pie slices that survive a photocopier
const pie = (props, theme) => {
  const { x, y, radius } = props;
  const { from, to } = knobSpan(props);
  return `<circle cx="${x}" cy="${y}" r="${radius}" fill="${theme.controlColor}" stroke="${theme.strokeColor}" stroke-width="1.25"/>` +
    (from === to
      ? `<line x1="${x}" y1="${y}" x2="${onCircle(x, y, radius, to).x}" y2="${onCircle(x, y, radius, to).y}" stroke="${theme.valueColor}" stroke-width="1.5"/>`
      : `<path d="${wedge(x, y, radius, from, to)}" fill="${theme.valueColor}"/>`);
};
const printComponents = {
  port: (props, theme) =>
    `<circle cx="${props.x}" cy="${props.y}" r="${theme.portRadius - 0.5}" fill="${props.connected ? theme.portColor : '#fff'}" stroke="${theme.portColor}" stroke-width="1.25"/>` +
    portName(props, theme),
  knob: (props, theme) => pie(props, theme) + ticks(props, props.radius, props.radius + 3, 3, theme.strokeColor) + knobText(props, theme),
  attenuator: (props, theme) => pie(props, theme) + attenuatorText(props, theme)
};

// Retro: hardware, with skirted knobs, jack sockets, screws and thick cables
const retroKnob = (props, theme) => {
  const { x, y, radius, angle } = props;
  const inner = onCircle(x, y, radius * 0.25, angle);
  const outer = onCircle(x, y, radius - 1, angle);
  return `<circle cx="${x + 0.8}" cy="${y + 1.6}" r="${radius + 0.5}" fill="#000" opacity="0.25"/>` +
    `<circle cx="${x}" cy="${y}" r="${radius}" fill="#211c19"/>` +
    `<circle cx="${x}" cy="${y}" r="${radius * 0.68}" fill="url(#retro-cap)"/>` +
    `<line x1="${inner.x}" y1="${inner.y}" x2="${outer.x}" y2="${outer.y}" stroke="#fff6e0" stroke-width="${Math.max(1.5, radius / 5)}" stroke-linecap="round"/>`;
};
const screw = (x, y) =>
  `<circle cx="${x}" cy="${y}" r="3" fill="url(#retro-metal)" stroke="#6b5a48" stroke-width="0.5"/>` +
  `<path d="M ${x - 1.8} ${y - 1.2} L ${x + 1.8} ${y + 1.2}" stroke="#4a3f35" stroke-width="0.9"/>`;
const retroComponents = {
  defs: () =>
    '<radialGradient id="retro-cap" cx="0.35" cy="0.3" r="0.8"><stop offset="0" stop-color="#7a6f66"/><stop offset="1" stop-color="#2e2723"/></radialGradient>' +
    '<linearGradient id="retro-metal" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f4f0ea"/><stop offset="1" stop-color="#9a9088"/></linearGradient>' +
    '<linearGradient id="retro-wood" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a8703f"/><stop offset="0.5" stop-color="#8f5a30"/><stop offset="1" stop-color="#7b4a26"/></linearGradient>',
  group: ({ name, x, y, width, height }, theme) =>
    `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="url(#retro-wood)" stroke="${theme.strokeColor}" stroke-width="${theme.strokeWidth}" rx="${theme.cornerRadius}"/>` +
    text(name, x + 20, y + 23, theme, { size: 16, bold: true, anchor: 'start', color: '#fff3da' }),
  module: (props, theme) => {
    const { x, y, width, height } = props;
    return COMPONENTS.module({ ...props, name: '' }, { ...theme, cornerRadius: 4 }) +
      `<path d="M ${x + 12} ${y + 25} H ${x + width - 12}" stroke="${theme.valueColor}" stroke-width="1.5"/>` +
      text(props.name, x + width / 2, y + 19, theme, { size: 13, bold: true, color: theme.titleColor }) +
      [[7, 7], [width - 7, 7], [7, height - 7], [width - 7, height - 7]].map(([dx, dy]) => screw(x + dx, y + dy)).join('');
  },
  port: (props, theme) =>
    `<circle cx="${props.x}" cy="${props.y}" r="6.5" fill="url(#retro-metal)" stroke="#6b5a48" stroke-width="0.75"/>` +
    `<circle cx="${props.x}" cy="${props.y}" r="3.2" fill="#17120f"/>` +
    portName(props, theme),
  knob: (props, theme) =>
    ticks(props, props.radius + 1.5, props.radius + 4, 11, theme.strokeColor, 0.9) + retroKnob(props, theme) + knobText(props, theme),
  attenuator: (props, theme) => retroKnob(props, theme) + attenuatorText(props, theme),
  // A lit window, like the display on an old rack unit
  box: ({ name, text: content, width, radius, x, y }, theme) =>
    `<rect x="${x - width / 2}" y="${y - 9}" width="${width}" height="18" rx="2" fill="#2a1712" stroke="${theme.strokeColor}" stroke-width="1.5"/>` +
    text(content, x, y + 3.2, theme, { color: '#ffb347' }) +
    text(name, x, y + radius + 12, theme),
  cable: ({ path, color, from, to }) =>
    `<path d="${path}" fill="none" stroke="#2a1d14" stroke-width="6" opacity="0.35"/>` +
    `<path d="${path}" fill="none" stroke="${color}" stroke-width="4"/>` +
    `<path d="${path}" fill="none" stroke="#fff" stroke-width="1" opacity="0.35"/>` +
    [from, to].map(end => `<circle cx="${end.x}" cy="${end.y}" r="5" fill="${color}" stroke="#2a1d14" stroke-width="1"/>`).join('')
};

// Minimal: values first, with a bar in place of each knob
const bar = ({ x, y, value, bipolar }, theme, width, height) => {
  const left = x - width / 2;
  const at = left + value * width;
  const start = bipolar ? x : left;
  return `<rect x="${left}" y="${y}" width="${width}" height="${height}" rx="${height / 2}" fill="${theme.trackColor}"/>` +
    `<rect x="${Math.min(start, at)}" y="${y}" width="${Math.abs(at - start)}" height="${height}" rx="${height / 2}" fill="${theme.valueColor}"/>` +
    (bipolar ? `<rect x="${x - 0.5}" y="${y - 1.5}" width="1" height="${height + 3}" fill="${theme.mutedColor}"/>` : '');
};
const minimalComponents = {
  group: ({ name, x, y, width, height }, theme) =>
    `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${theme.groupColor}" rx="${theme.cornerRadius + 4}"/>` +
    text(name, x + 20, y + 23, theme, { size: 14, bold: true, anchor: 'start', color: theme.mutedColor }),
  module: ({ name, x, y, width, height }, theme) =>
    `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${theme.moduleColor}" stroke="${theme.strokeColor}" stroke-width="1" rx="${theme.cornerRadius}"/>` +
    text(name, x + width / 2, y + 19, theme, { size: 13, bold: true, color: theme.titleColor }),
  // Only patched ports stand out
  port: (props, theme) => props.connected
    ? `<circle cx="${props.x}" cy="${props.y}" r="4" fill="${theme.titleColor}"/>` + portName(props, theme)
    : `<circle cx="${props.x}" cy="${props.y}" r="2.5" fill="${theme.trackColor}"/>` +
      portName(props, { ...theme, textColor: theme.faintColor }),
  knob: (props, theme) =>
    text(props.text, props.x, props.y + 2, theme, { size: 10, bold: true }) +
    bar({ ...props, y: props.y + 7 }, theme, 2 * props.radius + 6, 3) +
    text(props.name, props.x, props.y + props.radius + 12, theme, { color: theme.mutedColor }),
  attenuator: (props, theme) =>
    bar({ ...props, y: props.y - 1.5 }, theme, 2 * props.radius + 4, 3) + attenuatorText(props, theme),
  box: ({ name, text: content, radius, x, y }, theme) =>
    text(content, x, y + 5, theme, { size: 10, bold: true, color: theme.valueColor }) +
    text(name, x, y + radius + 12, theme, { color: theme.mutedColor }),
  cable: ({ path, color }, theme) =>
    `<path d="${path}" fill="none" stroke="${theme.cableEdgeColor}" stroke-width="5"/>` +
    `<path d="${path}" fill="none" stroke="${color}" stroke-width="1.5"/>`
};

export const THEMES = {
  light: {
    ...classic,
    components: lightComponents,
    backgroundColor: '#f7f8fa',
    moduleColor: '#ffffff',
    headerColor: '#edf0f5',
    groupColor: '#e6eaf1',
    groupStrokeColor: '#cdd4e0',
    portColor: '#66718a',
    strokeColor: '#aab3c5',
    strokeWidth: 1.25,
    cornerRadius: 7,
    titleColor: '#1d2738',
    textColor: '#2b3548',
    mutedColor: '#657089',
    controlColor: '#dfe4ed',
    trackColor: '#ccd3df',
    valueColor: '#3a62d8',
    boxColor: '#eef2fe',
    boxTextColor: '#27459f',
    labelColor: '#eef2fe',
    labelStrokeColor: '#aab3c5',
    tagColor: '#ffffff',
    tagTextColor: '#ffffff',
    cableEdgeColor: '#f7f8fa',
    cableEdgeOpacity: 1,
    cableColors: {
      red: '#cf3a4a', orange: '#cc6800', yellow: '#9a7b00', green: '#1b8354', blue: '#2563c9',
      purple: '#7a4cc2', gray: '#8591a8', grey: '#8591a8', black: '#1d2738', '#333': '#1d2738'
    },
    fontFamily: '"Segoe UI", Inter, Helvetica, Arial, sans-serif'
  },

  classic,

  dark: {
    ...classic,
    components: darkComponents,
    backgroundColor: '#16181d',
    moduleColor: '#2b2f38',
    groupColor: '#20232a',
    portColor: '#8b93a3',
    strokeColor: '#6b7383',
    strokeWidth: 1.5,
    titleColor: '#f2f4f8',
    textColor: '#e3e6ec',
    mutedColor: '#a3abba',
    controlColor: '#14161a',
    trackColor: '#4a505d',
    valueColor: '#5ad19a',
    labelColor: '#14161a',
    labelStrokeColor: '#4a505d',
    tagColor: '#16181d',
    tagTextColor: '#f2f4f8',
    cableEdgeColor: '#16181d',
    cableColors: {
      red: '#ff6b6b', orange: '#ffa94d', yellow: '#ffe066', green: '#51cf66', blue: '#5c9dff',
      purple: '#b197fc', gray: '#8b93a3', grey: '#8b93a3', black: '#c3c9d4', '#333': '#c3c9d4'
    }
  },

  blueprint: {
    ...classic,
    components: blueprintComponents,
    backgroundColor: '#12407a',
    moduleColor: '#12407a',
    groupColor: '#0e3769',
    portColor: '#d6e6fa',
    strokeColor: '#d6e6fa',
    strokeWidth: 1.25,
    cornerRadius: 0,
    titleColor: '#ffffff',
    textColor: '#eaf2fc',
    mutedColor: '#a9c8ee',
    controlColor: '#0e3769',
    trackColor: '#4f7db5',
    valueColor: '#ffffff',
    labelColor: '#0e3769',
    labelStrokeColor: '#7fa8da',
    tagColor: '#0e3769',
    tagTextColor: '#ffffff',
    cableEdgeColor: '#12407a',
    cableEdgeOpacity: 1,
    cableColors: {
      red: '#ff9d94', orange: '#ffd08a', yellow: '#fff2a8', green: '#9cecb0', blue: '#8fd3ff',
      purple: '#d9c2ff', gray: '#a9c8ee', grey: '#a9c8ee', black: '#ffffff', '#333': '#ffffff'
    },
    fontFamily: 'Consolas, Menlo, monospace',
    textScale: 1.15
  },

  // Black on white: dash patterns take over from colour
  print: {
    ...classic,
    components: printComponents,
    backgroundColor: '#fff',
    moduleColor: '#fff',
    groupColor: '#f1f1f1',
    portColor: '#000',
    strokeColor: '#000',
    strokeWidth: 1.25,
    cornerRadius: 3,
    titleColor: '#000',
    mutedColor: '#444',
    trackColor: '#ccc',
    valueColor: '#000',
    labelColor: '#fff',
    labelStrokeColor: '#777',
    tagTextColor: '#000',
    cableEdgeOpacity: 1,
    cableColors: {
      red: '#000', orange: '#000', yellow: '#000', green: '#000', blue: '#000', purple: '#000',
      gray: '#999', grey: '#999'
    },
    cableDashes: { orange: '10 4', yellow: '10 4 2 4', green: '5 3', blue: '2 3', purple: '10 3 2 3 2 3' }
  },

  retro: {
    ...classic,
    components: retroComponents,
    backgroundColor: '#efe3c8',
    moduleColor: '#fbf4e2',
    groupColor: '#d9b98a',
    portColor: '#4a3426',
    strokeColor: '#4a3426',
    cornerRadius: 9,
    titleColor: '#4a3426',
    textColor: '#3a281c',
    mutedColor: '#7a5a41',
    controlColor: '#fffaf0',
    trackColor: '#d6c3a0',
    valueColor: '#d9622b',
    labelColor: '#fffaf0',
    labelStrokeColor: '#b3936b',
    tagColor: '#fffaf0',
    tagTextColor: '#3a281c',
    cableEdgeColor: '#fbf4e2',
    cableColors: {
      red: '#b8322a', orange: '#d98a1f', yellow: '#c9a50f', green: '#5f7f3a', blue: '#2f6f86',
      purple: '#7d4a73', gray: '#8f7a66', grey: '#8f7a66', black: '#3a281c', '#333': '#3a281c'
    },
    fontFamily: "'Trebuchet MS', Verdana, sans-serif",
    textScale: 1.08
  },

  minimal: {
    ...classic,
    components: minimalComponents,
    backgroundColor: '#fff',
    moduleColor: '#fff',
    groupColor: '#f3f4f6',
    strokeColor: '#d5d9e0',
    cornerRadius: 8,
    titleColor: '#1f2530',
    textColor: '#1f2530',
    mutedColor: '#6a7280',
    faintColor: '#a3aab6',
    trackColor: '#d5d9e0',
    valueColor: '#3b6fd4',
    labelColor: '#f3f4f6',
    labelStrokeColor: '#d5d9e0',
    cableColors: {
      red: '#d9485f', orange: '#e08a1e', yellow: '#c7a008', green: '#2f9e6b', blue: '#3b6fd4',
      purple: '#8059c9', gray: '#a3aab6', grey: '#a3aab6'
    },
    fontFamily: 'Inter, "Segoe UI", Helvetica, Arial, sans-serif'
  }
};

/**
 * Add a theme, so that patches can use it by name
 * @param {string} name
 * @param {Object} theme - Options and `components`, on top of the theme named by
 *   its `base` (light if it has none)
 */
export function registerTheme(name, theme) {
  THEMES[name] = resolveTheme(theme);
}

/**
 * Look up a theme
 * @param {string|Object} theme - A registered name, or a theme object
 * @returns {Object} Rendering options
 */
export function resolveTheme(theme = 'light') {
  if (theme && typeof theme === 'object') {
    const { base, ...changes } = theme;
    const start = resolveTheme(base);
    const merged = key => ({ ...start[key], ...changes[key] });
    return {
      ...start,
      ...changes,
      cableColors: merged('cableColors'),
      cableDashes: merged('cableDashes'),
      components: merged('components')
    };
  }
  if (!Object.hasOwn(THEMES, theme)) {
    throw new Error(`Unknown theme "${theme}". Themes: ${Object.keys(THEMES).join(', ')}`);
  }
  return THEMES[theme];
}
