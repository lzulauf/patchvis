# PatchVis

A JavaScript library for rendering modular synthesizer patch configurations from YAML to SVG.

## Installation

Node.js/npm is required. Install dependencies with:

```bash
npm install
```

## Building

### Using npm

Build the library:

```bash
npm run build
```

### Using Docker

If you don't have Node.js installed, you can build using Docker:

```powershell
# Build and extract dist files
.\docker-build.ps1 -Build

# Or build and serve the example
.\docker-build.ps1 -Serve
# Then open http://localhost:8080/example/

# Manual commands:
docker build -t patchvis-builder .
docker create --name patchvis-temp patchvis-builder
docker cp patchvis-temp:/app/dist ./dist
docker rm patchvis-temp
```

This creates three output formats in the `dist/` directory:
- `index.js` - CommonJS format
- `index.mjs` - ES module format
- `index.min.js` - UMD format (browser-ready, minified)

## Usage

### Basic Example

```javascript
import { generateSVGFromConfig } from 'patchvis';
import yaml from 'js-yaml';

const yamlConfig = `
modules:
  - name: VCO
    position:
      x: 0
      y: 0
    outputs:
      - saw
      - square
    knobs:
      - name: freq
        position: 0.7

  - name: VCF
    position:
      x: 200
      y: 0
    inputs:
      - in
    outputs:
      - out
    knobs:
      - name: cutoff
        position: 0.5

connections:
  - from: VCO:saw
    to: VCF:in
    color: "#ff6b6b"
`;

const config = yaml.load(yamlConfig);
const svg = generateSVGFromConfig(config);
console.log(svg); // SVG string
```

### YAML Configuration Format

```yaml
modules:
  - name: ModuleName        # Required: module identifier
    type: oscillator        # Optional: module type for categorization
    position:               # Optional: defaults to {x: 0, y: 0}
      x: 0
      y: 0
    inputs:                 # Optional: list of input port names
      - in1
      - in2
    outputs:                # Optional: list of output port names
      - out1
      - out2
    knobs:                  # Optional: list of knobs
      - name: knobName      # Knob label
        position: 0.5       # Value 0.0 to 1.0 (knob rotation)

connections:
  - from: Module1:output1   # Format: ModuleName:portName
    to: Module2:input1
    color: "#ff6b6b"        # Optional: connection color
    number: 1               # Optional: shown at both ports
    label: pitch            # Optional: shown on the cable where it fits
```

#### Knob values

`value` runs from 0 (7 o'clock) to 1 (5 o'clock), so 0.5 points to 12. Use
`display` to show a real-world value in place of the 0 to 100 number:

```yaml
    knobs:
      freq: {value: 0.5, display: "A1, 55 Hz"}
      timbre: 0.35
```

#### Module layout

Leave out `width`, `height` and knob `position` and a module lays itself out:
knobs share one size, fill an even grid between the port names, and the module
is only as big as it needs to be. If any knob or label has a `position`, the
module keeps its typed layout instead.

```yaml
definitions:
  Plaits:
    inputs: [v/oct, timbre]
    outputs: [out]
    knobRows: [[model], [freq, timbre]]   # Optional: follow the panel's order
    knobs:
      - {name: model, positions: [1, 2, 3]}  # A choice, drawn as a box
      - {name: freq}
      - {name: timbre}
      - {name: timbre_, input: timbre}       # Attenuverter, drawn beside its input
```

`style: knob` or `style: box` overrides how a control is drawn, and
`bipolar: true` fills a knob's ring from noon.

Give modules a `column` instead of a `position` to stack them in columns, in the
order listed, with room for the cables in between. Modules move down to line up
with the cables they connect to:

```yaml
modules:
  - {name: VCO, definition: Plaits, column: 1}
  - {name: VCA, definition: VCA, column: 2}
```

#### Grouped modules

A module with `sections` draws one frame around several parts, such as the
channels of a quad VCA. A section takes the same settings as a module. Without
a `position`, sections fill a grid that is `columns` wide (default 1).

Give sections a `row` to pack rows of different widths.

Cables between two sections stay inside the frame. If they need more room, the
frame grows and modules to its right or below it move over to match. Other
cables go around the frame unless they connect to something inside it.

```yaml
modules:
  - name: Veils
    columns: 2
    sections:
      - name: 1 bend
        definition: VCA
      - name: 2 growl
        definition: VCA

connections:
  - from: Veils/1 bend:out  # Format: ModuleName/SectionName:portName
    to: Veils/2 growl:in
```

See `example/big-cat-roar.yaml` for a full patch.

### Options

You can customize rendering with options:

```javascript
const options = {
  moduleWidth: 120,
  moduleHeight: 200,
  portRadius: 5,
  knobRadius: 15,
  backgroundColor: '#f5f5f5',
  moduleColor: '#e0e0e0',
  routing: 'avoid',     // cables go around modules; 'curve' draws them straight across
  numberCables: false   // true numbers cables 1, 2, 3... when they have no number
};

const config = yaml.load(yamlConfig);
const svg = generateSVGFromConfig(config, options);
```

The same options can go under `options:` in the YAML.

### Themes

Set `theme` in the options to `light` (the default), `classic`, `dark`,
`blueprint`, `print`, `retro` or `minimal`:

```yaml
options:
  theme: dark
  valueColor: '#fc0'   # Any single value can still be overridden
```

A theme is more than colours: it has `components`, functions that draw each part.
The renderer decides where a part goes and what it says, and the component
returns its SVG. Register your own on top of an existing theme:

```javascript
import { registerTheme, knobText } from 'patchvis';

registerTheme('squares', {
  base: 'dark',
  valueColor: '#ff5da2',
  components: {
    // value runs 0 to 1, angle runs -150 to 150 degrees
    knob: (props, theme) => {
      const { x, y, radius, value } = props;
      const size = radius * 2;
      return `<rect x="${x - radius}" y="${y - radius}" width="${size}" height="${size}" fill="${theme.trackColor}"/>` +
        `<rect x="${x - radius}" y="${y + radius - size * value}" width="${size}" height="${size * value}" fill="${theme.valueColor}"/>` +
        knobText(props, theme);
    }
  }
});
```

The components are `defs`, `background`, `title`, `group`, `module`, `port`,
`knob`, `attenuator`, `box`, `label`, `cable` and `tag`. `src/components.js` lists
what each one receives, and `src/themes.js` has the built-in themes as examples.
Escape any text you draw yourself with `escapeXml`, or use the `text` helper.
If your font is wider than Arial, set `textScale` so modules leave room for it.

### Running the Example

1. Build the library: `npm run build`
2. Open `example/index.html` in a browser to see a live demonstration

Add `?patch=big-cat-roar.yaml` to the address to open another patch from the
`example` folder.

## API

### `generateSVGFromConfig(config, options)`

Generate SVG from a JavaScript configuration object.

- **config** (object): Configuration object
- **options** (object): Optional rendering options
- **Returns**: SVG string

### `parseConfig(config)`

Validate and normalize a configuration object.

- **config** (object): Raw configuration
- **Returns**: Validated configuration object

## Development

Watch mode for development:

```bash
npm run dev
```

Run the tests:

```bash
npm test
```

## License

MIT
