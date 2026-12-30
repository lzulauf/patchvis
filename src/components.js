/**
 * How each part of a patch is drawn.
 *
 * A component is a function (props, theme) that returns SVG markup. The renderer
 * decides where things go and what they say; components only decide how they
 * look. A theme replaces any of them through its `components`.
 */

// Knobs turn 300 degrees: 0 points to 7 o'clock, 0.5 to 12 and 1 to 5
export const KNOB_START = -150;
export const KNOB_SWEEP = 300;

/** Escape text for use in SVG */
export function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** Point on a circle; degrees run clockwise from 12 o'clock */
export function onCircle(cx, cy, radius, degrees) {
  const radians = (degrees * Math.PI) / 180;
  return { x: cx + Math.sin(radians) * radius, y: cy - Math.cos(radians) * radius };
}

/** SVG path along a circle, clockwise */
export function arcPath(cx, cy, radius, startDegrees, endDegrees) {
  const start = onCircle(cx, cy, radius, startDegrees);
  const end = onCircle(cx, cy, radius, endDegrees);
  const largeArc = endDegrees - startDegrees > 180 ? 1 : 0;
  return `M ${start.x} ${start.y} A ${radius} ${radius} 0 ${largeArc} 1 ${end.x} ${end.y}`;
}

/** Text in the theme's font, escaped */
export function text(content, x, y, theme, { size = 9, color = theme.textColor, anchor = 'middle', bold = false } = {}) {
  return `<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="${escapeXml(theme.fontFamily)}" ` +
    `font-size="${size}"${bold ? ' font-weight="bold"' : ''} fill="${color}">${escapeXml(content)}</text>`;
}

/** A knob's value and name, in the spots every theme can rely on being free */
export function knobText({ name, text: value, x, y, radius }, theme) {
  return text(value, x, y - radius - 7, theme, { color: theme.mutedColor }) +
    text(name, x, y + radius + 12, theme);
}

/** Both ends of the part of a knob's travel to highlight, in degrees */
export function knobSpan({ angle, bipolar }) {
  const from = bipolar ? 0 : KNOB_START;
  return { from: Math.min(from, angle), to: Math.max(from, angle) };
}

export function tagWidth(content, theme) {
  return Math.max(14, String(content).length * 5 * theme.textScale + 8);
}

function dial({ x, y, angle, bipolar, radius }, theme, small) {
  const ringRadius = radius + (small ? 2.5 : 3);
  const { from, to } = knobSpan({ angle, bipolar });
  const tip = onCircle(x, y, radius - (small ? 1 : 3), angle);
  return [
    `<circle cx="${x}" cy="${y}" r="${radius}" fill="${theme.controlColor}" stroke="${theme.strokeColor}" stroke-width="${small ? 1.5 : 2}"/>`,
    // Full travel, then the knob's value over it
    `<path d="${arcPath(x, y, ringRadius, KNOB_START, KNOB_START + KNOB_SWEEP)}" ` +
      `fill="none" stroke="${theme.trackColor}" stroke-width="${small ? 1 : 1.5}"/>`,
    from === to ? '' : `<path d="${arcPath(x, y, ringRadius, from, to)}" ` +
      `fill="none" stroke="${theme.valueColor}" stroke-width="${small ? 2 : 3}" stroke-linecap="round"/>`,
    // The pointer points to the end of the ring
    `<line x1="${x}" y1="${y}" x2="${tip.x}" y2="${tip.y}" stroke="${theme.strokeColor}" stroke-width="${small ? 1.5 : 2}"/>`
  ].join('');
}

export const COMPONENTS = {
  /** Shared gradients, patterns and filters; prefix ids with the theme's name */
  defs: () => '',

  /** {width, height} of the whole drawing */
  background: (_, theme) => `<rect width="100%" height="100%" fill="${theme.backgroundColor}"/>`,

  /** {text, x, y}; x and y are the left end of the baseline */
  title: ({ text: content, x, y }, theme) =>
    text(content, x, y, theme, { size: 18, bold: true, anchor: 'start', color: theme.titleColor }),

  /** {name, x, y, width, height} of the frame around a module's sections */
  group: ({ name, x, y, width, height }, theme) =>
    `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${theme.groupColor}" stroke="${theme.strokeColor}" ` +
    `stroke-width="${theme.strokeWidth}" rx="${theme.cornerRadius && theme.cornerRadius + 3}"/>` +
    text(name, x + 20, y + 23, theme, { size: 16, bold: true, anchor: 'start' }),

  /** {name, type, x, y, width, height, grouped} */
  module: ({ name, x, y, width, height }, theme) =>
    `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${theme.moduleColor}" stroke="${theme.strokeColor}" ` +
    `stroke-width="${theme.strokeWidth}" rx="${theme.cornerRadius}"/>` +
    text(name, x + width / 2, y + 20, theme, { size: 14, bold: true }),

  /** {name, kind: 'input' or 'output', connected, x, y} */
  port: ({ name, kind, x, y }, theme) =>
    `<circle cx="${x}" cy="${y}" r="${theme.portRadius}" fill="${theme.portColor}"/>` +
    (kind === 'input'
      ? text(name, x + 12, y + 4, theme, { size: 10, anchor: 'start' })
      : text(name, x - 12, y + 4, theme, { size: 10, anchor: 'end' })),

  /** {name, text, value (0 to 1), angle, bipolar, radius, x, y} */
  knob: (props, theme) => dial(props, theme, false) + knobText(props, theme),

  /** Same as knob, for the small one beside the input it scales */
  attenuator: (props, theme) => dial(props, theme, true) +
    text(props.text, props.x + props.radius + 5.5, props.y + 3, theme, { size: 8, color: theme.mutedColor, anchor: 'start' }),

  /** {name, text, width, radius, x, y} of a switch or menu */
  box: ({ name, text: content, width, radius, x, y }, theme) =>
    `<rect x="${x - width / 2}" y="${y - 9}" width="${width}" height="18" rx="${Math.min(3, theme.cornerRadius)}" ` +
    `fill="${theme.controlColor}" stroke="${theme.strokeColor}" stroke-width="1.5"/>` +
    text(content, x, y + 3.2, theme) +
    text(name, x, y + radius + 12, theme),

  /** {lines, title, x, y, width, height} of a text screen */
  label: ({ lines, title, x, y, width, height }, theme) =>
    `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${theme.labelColor}" stroke="${theme.labelStrokeColor}" stroke-width="1" rx="2"/>` +
    lines.map((line, i) => text(line, x + 4, y + 11 + i * 11, theme, { anchor: 'start', color: theme.titleColor })).join('') +
    (title ? text(title, x + width / 2, y - 4, theme, { size: 8, color: theme.mutedColor }) : ''),

  /** {path, color, dash, routed, from, to}; the edge separates cables where they cross */
  cable: ({ path, color, dash, routed }, theme) => {
    const dashes = dash ? ` stroke-dasharray="${escapeXml(dash)}"` : '';
    if (!routed) return `<path d="${path}" fill="none" stroke="${color}" stroke-width="2" opacity="0.7"${dashes}/>`;
    return `<path d="${path}" fill="none" stroke="${theme.cableEdgeColor}" stroke-width="5" opacity="${theme.cableEdgeOpacity}"/>\n  ` +
      `<path d="${path}" fill="none" stroke="${color}" stroke-width="2"${dashes}/>`;
  },

  /** {text, color, width, x, y} of a cable's number or name */
  tag: ({ text: content, color, width, x, y }, theme) =>
    `<rect x="${x - width / 2}" y="${y - 7}" width="${width}" height="14" rx="7" fill="${theme.tagColor}" stroke="${color}" stroke-width="1.5"/>` +
    text(content, x, y + 3.2, theme, { color: theme.tagTextColor })
};
