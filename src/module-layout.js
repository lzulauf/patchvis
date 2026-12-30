/**
 * Works out what goes where inside one module.
 *
 * When any knob or label has a typed position, the module keeps that hand-made
 * layout. Otherwise controls fill a grid between the port names, and the module
 * is as small as its contents allow.
 */

const HEADER = 26; // module name
const FIRST_PORT = 36;
const PORT_TEXT = 12; // from a port to its name
const GAP = 12; // between port names and controls
const CELL_GAP = 10;
const MIN_CELL = 34;
const MAX_COLUMNS = 7;
const RING = 3; // from a knob's edge to its value ring
const SMALL_KNOB = 5;
const LINE_HEIGHT = 11;

const NARROW = /[iljtfrI1.,:;'|!() ]/;

/** Approximate width of Arial text */
export function textWidth(text, fontSize) {
  let units = 0;
  for (const c of String(text)) units += NARROW.test(c) ? 0.32 : /[A-ZmwMW%+]/.test(c) ? 0.74 : 0.56;
  return units * fontSize;
}

/**
 * Text and 0-1 position of a knob
 * @returns {Object} text, and value between 0 and 1
 */
export function readKnob(knob) {
  let value = knob.value !== undefined ? knob.value : 0.5;
  let text;
  if (Array.isArray(knob.positions)) {
    const last = knob.positions.length - 1;
    let index;
    if (Number.isInteger(knob.value)) {
      // An integer picks a position by index
      index = knob.value;
      value = knob.value / Math.max(1, last);
    } else {
      // Anything else is the knob's 0-1 travel
      index = Math.round(value * last);
    }
    text = knob.positions[index] ?? '';
  }
  value = Math.min(1, Math.max(0, value));
  if (knob.display !== undefined) text = knob.display; // such as "55 Hz" or "2:00"
  return { value, text: String(text ?? (value * 100).toFixed(0)) };
}

/**
 * @param {Object} module - Parsed module or section
 * @param {Object} opts - Rendering options
 * @returns {Object} width, height, portY(index), and controls and labels with
 *   their place relative to the module's corner
 */
export function arrangeModule(module, opts) {
  const measure = (content, fontSize) => textWidth(content, fontSize) * (opts.textScale || 1);
  const isAttenuator = knob => knob.input !== undefined && module.inputs.includes(knob.input);
  const attenuators = module.knobs.filter(isAttenuator);
  const main = module.knobs.filter(knob => !isAttenuator(knob));
  const manual = [...main, ...module.labels].some(item => item.position);

  const portY = manual
    ? i => 40 + i * opts.portSpacing
    : i => FIRST_PORT + i * opts.compactPortSpacing;

  // Small knobs sit beside the name of the input they scale
  const attenuatorX = Math.ceil(PORT_TEXT + SMALL_KNOB + RING + 5 +
    Math.max(0, ...attenuators.map(knob => measure(knob.input, 10))));
  const controls = attenuators.map(knob => ({
    knob,
    kind: 'attenuator',
    x: attenuatorX,
    y: portY(module.inputs.indexOf(knob.input)),
    radius: SMALL_KNOB
  }));

  if (manual) return arrangeByHand(module, main, controls, portY, opts);

  const left = Math.max(
    0,
    ...module.inputs.map(name => PORT_TEXT + measure(name, 10)),
    ...attenuators.map(knob => attenuatorX + SMALL_KNOB + RING + 3 + measure(readKnob(knob).text, 8))
  );
  const right = Math.max(0, ...module.outputs.map(name => PORT_TEXT + measure(name, 10)));
  const ports = Math.max(module.inputs.length, module.outputs.length);
  const portsBottom = ports ? portY(ports - 1) + 14 : HEADER;

  // Use the height the ports need anyway, then spread out sideways
  const cells = main.map(knob => {
    const { text } = readKnob(knob);
    const kind = (knob.style || (Array.isArray(knob.positions) ? 'box' : 'knob')) === 'box' ? 'box' : 'knob';
    const radius = knob.radius ?? opts.compactKnobRadius;
    const valueWidth = kind === 'box' ? Math.max(20, measure(text, 9) + 10) : Math.max(2 * (radius + RING), measure(text, 9));
    return { knob, kind, radius, valueWidth, width: Math.max(MIN_CELL, valueWidth, measure(knob.name, 9)) };
  });
  const rowHeight = 2 * Math.max(opts.compactKnobRadius, ...cells.map(cell => cell.radius)) + 2 * RING + 27;
  const fitRows = Math.max(1, Math.floor((portsBottom - HEADER) / rowHeight));
  const rows = arrangeRows(module, cells, fitRows);
  const sum = list => list.reduce((a, b) => a + b, 0);
  // Typed rows centre like a panel; automatic ones line up in columns
  const columnWidths = [];
  rows.forEach(row => row.forEach((cell, c) => {
    columnWidths[c] = Math.max(columnWidths[c] || 0, Math.ceil(cell.width));
  }));
  const spread = widths => sum(widths) + CELL_GAP * Math.max(0, widths.length - 1);
  const gridWidth = spread(columnWidths);

  const labelSizes = module.labels.map(label => {
    const lines = String(label.text || '').trimEnd().split('\n');
    return {
      width: label.width || Math.ceil(Math.max(...lines.map(line => measure(line, 9))) + 10),
      height: label.height || lines.length * LINE_HEIGHT + 7,
      title: label.title ? LINE_HEIGHT : 0
    };
  });

  const middle = Math.max(gridWidth, ...labelSizes.map(size => size.width));
  const width = Math.ceil(Math.max(
    module.width || 0,
    measure(module.name, 14) * 1.08 + 20,
    (left ? left + GAP : GAP) + middle + (right ? right + GAP : GAP)
  ));
  // Centre the controls in the space between the port names
  const centre = Math.round(((left ? left + GAP : GAP) + (width - (right ? right + GAP : GAP))) / 2);

  rows.forEach((row, r) => {
    const widths = columnWidths.slice(0, row.length);
    let x = centre - (module.knobRows ? spread(widths) : gridWidth) / 2;
    row.forEach(({ knob, kind, radius, valueWidth }, c) => {
      controls.push({
        knob,
        kind,
        radius,
        valueWidth,
        x: Math.round(x + widths[c] / 2),
        y: HEADER + r * rowHeight + rowHeight / 2 + 1
      });
      x += widths[c] + CELL_GAP;
    });
  });

  let bottom = HEADER + rows.length * rowHeight;
  const labels = module.labels.map((label, i) => {
    const { width: labelWidth, height, title } = labelSizes[i];
    const y = bottom + title + 4;
    bottom = y + height + 4;
    return { label, x: Math.round(centre - labelWidth / 2), y, width: labelWidth, height };
  });

  const height = Math.max(module.height || 0, portsBottom, bottom + 4);
  return { width, height, portY, controls, labels };
}

/** Split controls into rows: the module's own `knobRows`, or as even as possible */
function arrangeRows(module, cells, fitRows) {
  if (module.knobRows) {
    const rows = module.knobRows.map(names => names.map(name => {
      const cell = cells.find(({ knob }) => knob.name === String(name));
      if (!cell) throw new Error(`"knobRows" of module "${module.name}" names an unknown knob "${name}"`);
      return cell;
    }));
    const rest = cells.filter(cell => !rows.some(row => row.includes(cell)));
    return rest.length ? [...rows, rest] : rows;
  }
  const count = Math.max(Math.min(fitRows, cells.length), Math.ceil(cells.length / MAX_COLUMNS));
  const columns = Math.ceil(cells.length / count);
  return Array.from({ length: count }, (_, r) => cells.slice(r * columns, (r + 1) * columns)).filter(row => row.length);
}

/** Typed positions; anything without one goes to its old default spot */
function arrangeByHand(module, main, attenuators, portY, opts) {
  const width = module.width || opts.moduleWidth;
  const height = module.height || opts.moduleHeight;
  return {
    width,
    height,
    portY,
    controls: [...attenuators, ...main.map((knob, i) => ({
      knob,
      kind: knob.style === 'box' ? 'box' : 'knob',
      radius: knob.radius ?? opts.knobRadius,
      valueWidth: Math.max(20, textWidth(readKnob(knob).text, 9) + 10),
      x: knob.position ? knob.position.x : width / 2 + (i - (main.length - 1) / 2) * opts.knobSpacing,
      y: knob.position ? knob.position.y : height - 40
    }))],
    labels: module.labels.map((label, i) => ({
      label,
      x: label.position ? label.position.x : 10,
      y: label.position ? label.position.y : height - 80 - i * 30,
      width: label.width || 100,
      height: label.height || 20
    }))
  };
}
