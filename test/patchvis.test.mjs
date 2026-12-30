import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import yaml from 'js-yaml';
import { generateSVGFromConfig, parseConfig } from '../src/index.js';
import { arrangeModule } from '../src/module-layout.js';
import { DEFAULT_OPTIONS } from '../src/renderer.js';
import { THEMES, registerTheme } from '../src/themes.js';
import { routeCables } from '../src/router.js';

const load = name => yaml.load(fs.readFileSync(new URL(`../example/${name}`, import.meta.url), 'utf8'));
// Plain rectangles and strokes, so positions are easy to read back
const drawClassic = config => generateSVGFromConfig(config, { theme: 'classic' });
const knob = settings => generateSVGFromConfig({ modules: [{ name: 'm', knobs: [{ name: 'k', ...settings }] }] });
const arrange = settings => arrangeModule(
  parseConfig({ modules: [{ name: 'm', ...settings }] }).modules[0],
  { ...DEFAULT_OPTIONS, ...THEMES.light }
);
const pointer = svg => {
  const [x1, y1, x2, y2] = svg.match(/<line x1="(.+?)" y1="(.+?)" x2="(.+?)" y2="(.+?)"/).slice(1).map(Number);
  return { dx: x2 - x1, dy: y2 - y1 };
};

for (const name of ['patch.yaml', 'big-cat-roar.yaml']) {
  test(`${name} renders with every connection found`, t => {
    const warn = t.mock.method(console, 'warn', () => {});
    const svg = generateSVGFromConfig(load(name));
    assert.doesNotMatch(svg, /NaN|undefined/);
    assert.equal(warn.mock.callCount(), 0);
    assert.doesNotMatch(svg, / T /, 'a cable fell back to a curve');
  });
}

test('cables from different ports never run on top of each other', () => {
  const svg = generateSVGFromConfig(load('big-cat-roar.yaml'));
  const cables = [...svg.matchAll(/<path d="(M [^A"]+)" fill="none" stroke="(?!#fff)[^"]+" stroke-width="2"\/>/g)]
    .map(([, d]) => [...d.matchAll(/(?:[ML]|,) ([\d.]+) ([\d.]+)/g)].map(m => [Number(m[1]), Number(m[2])]));
  const { connections } = load('big-cat-roar.yaml');
  assert.equal(cables.length, connections.length);
  // Straight runs start where the last corner ended, so compare same-row spans
  const runs = cables.flatMap((points, cable) => points.slice(1).flatMap((b, i) => {
    const a = points[i];
    return Math.abs(a[1] - b[1]) < 0.01 ? [{ cable, y: b[1], min: Math.min(a[0], b[0]), max: Math.max(a[0], b[0]) }] : [];
  }));
  for (const m of runs) {
    for (const n of runs) {
      if (m.cable >= n.cable || connections[m.cable].from === connections[n.cable].from) continue;
      const shared = Math.min(m.max, n.max) - Math.max(m.min, n.min);
      assert.ok(Math.abs(m.y - n.y) > 5 || shared < 1, `cables ${m.cable} and ${n.cable} overlap at y=${m.y}`);
    }
  }
});

test('cables stay out of groups they do not connect to, and inside their own', () => {
  const box = (name, x, y, extra) => ({ name, width: 100, height: 100, position: { x, y }, ...extra });
  const config = {
    modules: [
      box('A', 0, 60, { outputs: ['out'] }),
      {
        name: 'G',
        position: { x: 200, y: 0 },
        sections: ['one', 'two'].map(name => ({ name, width: 100, height: 100, inputs: ['in'], outputs: ['out'] }))
      },
      box('B', 440, 60, { inputs: ['in'] })
    ],
    connections: [
      { from: 'A:out', to: 'B:in', color: 'red' },
      { from: 'G/one:out', to: 'G/two:in', color: 'gray' }
    ]
  };
  const svg = drawClassic(config);
  const [, x, y, w, h] = svg.match(/<rect x="(\d+)" y="(\d+)" width="(\d+)" height="(\d+)" fill="#cfcfcf"/).map(Number);
  const cable = color => {
    const [, d] = svg.match(new RegExp(`<path d="([^"]+)" fill="none" stroke="${color}"`));
    return [...d.matchAll(/([\d.]+) ([\d.]+)/g)].map(m => [Number(m[1]), Number(m[2])]);
  };
  const past = cable('red');
  for (let i = 1; i < past.length; i++) {
    const [[ax, ay], [bx, by]] = [past[i - 1], past[i]];
    const clear = Math.max(ax, bx) <= x || Math.min(ax, bx) >= x + w || Math.max(ay, by) <= y || Math.min(ay, by) >= y + h;
    assert.ok(clear, `red cable enters the group near ${ax},${ay}`);
  }
  for (const [px, py] of cable('gray')) {
    assert.ok(px > x && px < x + w && py > y && py < y + h, `gray cable leaves the group at ${px},${py}`);
  }
});

test('a group grows around its internal cables and moves its neighbours over', () => {
  const section = name => ({ name, width: 100, height: 160, inputs: ['a', 'b', 'c', 'd'], outputs: ['a', 'b', 'c', 'd'] });
  const config = links => ({
    modules: [
      { name: 'G', position: { x: 0, y: 0 }, sections: ['one', 'two', 'three'].map(section) },
      { name: 'Right', width: 100, height: 100, position: { x: 200, y: 0 } },
      { name: 'Below', width: 100, height: 100, position: { x: 0, y: 700 } }
    ],
    connections: links.map(([from, to]) => ({ from: `G/${from}`, to: `G/${to}`, color: 'gray' }))
  });
  const rects = svg => [...svg.matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/g)]
    .map(m => m.slice(1).map(Number));
  const plain = rects(drawClassic(config([['one:a', 'two:a']])));
  const svg = drawClassic(config([
    ['one:a', 'two:a'], ['one:b', 'two:b'], ['one:c', 'two:c'], ['one:d', 'three:d'], ['three:a', 'one:a'], ['two:b', 'three:b']
  ]));
  const grown = rects(svg);
  const [x, y, w, h] = grown[0];
  assert.ok(w > plain[0][2], 'frame got wider');
  const right = r => r[r.length - 2];
  assert.equal(right(grown)[0] - right(plain)[0], w - plain[0][2], 'module on the right moved by the same amount');
  assert.ok(right(grown)[0] >= x + w + 20);
  const cables = [...svg.matchAll(/<path d="(M[^"]+)" fill="none" stroke="gray" stroke-width="2"\/>/g)];
  assert.equal(cables.length, 6);
  for (const [, d] of cables) {
    for (const [, px, py] of d.matchAll(/([\d.]+) ([\d.]+)/g)) {
      assert.ok(px > x && px < x + w && py > y && py < y + h, `cable leaves the group at ${px},${py}`);
    }
  }
});

test('knobs without positions keep clear of each other and of the module edge', () => {
  const names = ['a', 'long_name', 'c', 'd', 'e', 'f', 'g', 'h', 'i'];
  const { width, height, controls } = arrange({ knobs: names.map(name => ({ name, value: 0.5 })), inputs: ['in'], outputs: ['out'] });
  assert.equal(controls.length, names.length);
  controls.forEach((a, i) => {
    assert.ok(a.x - a.radius > 0 && a.x + a.radius < width && a.y + a.radius + 12 < height);
    controls.slice(i + 1).forEach(b => assert.ok(Math.abs(a.x - b.x) >= 34 || Math.abs(a.y - b.y) >= 50));
  });
});

test('knobRows sets the order of a panel', () => {
  const module = { knobs: ['a', 'b', 'c', 'd'].map(name => ({ name })), knobRows: [['c'], ['b', 'a']] };
  const at = Object.fromEntries(arrange(module).controls.map(({ knob, x, y }) => [knob.name, { x, y }]));
  assert.ok(at.c.y < at.a.y && at.a.y === at.b.y && at.b.x < at.a.x && at.d.y > at.a.y);
  assert.throws(() => arrange({ ...module, knobRows: [['nope']] }), /unknown knob "nope"/);
});

test('a knob with an input sits beside that port, and a switch is a box', () => {
  const { controls, portY } = arrange({
    inputs: ['fm', 'timbre'],
    knobs: [{ name: 'timbre_', input: 'timbre' }, { name: 'model', positions: ['a', 'b'] }]
  });
  assert.equal(controls[0].kind, 'attenuator');
  assert.equal(controls[0].y, portY(1));
  assert.equal(controls[1].kind, 'box');
});

test('columns place modules without overlap', () => {
  const svg = drawClassic({
    modules: [['a', 1], ['b', 1], ['c', 2]].map(([name, column]) => ({ name, column, inputs: ['in'], outputs: ['out'] })),
    connections: [{ from: 'a:out', to: 'c:in' }]
  });
  const [a, b, c] = [...svg.matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/g)].map(m => m.slice(1).map(Number));
  assert.ok(b[1] > a[1] + a[3] && b[0] === a[0]);
  assert.ok(c[0] > a[0] + a[2] && c[1] === a[1]);
});

test('columns line a module up with its cables', () => {
  const svg = drawClassic({
    modules: [
      { name: 'a', column: 1, outputs: ['x'] },
      { name: 'b', column: 1, outputs: ['l', 'r'] },
      { name: 'c', column: 2, inputs: ['left', 'right'] }
    ],
    connections: [{ from: 'b:l', to: 'c:left', color: 'red' }, { from: 'b:r', to: 'c:right', color: 'red' }]
  });
  const paths = [...svg.matchAll(/<path d="([^"]+)" fill="none" stroke="red"/g)].map(m => m[1]);
  assert.equal(paths.length, 2);
  paths.forEach(d => assert.doesNotMatch(d, /Q/, 'cable has a bend'));
});

for (const theme of Object.keys(THEMES)) {
  test(`theme ${theme} draws every part`, () => {
    for (const name of ['patch.yaml', 'big-cat-roar.yaml']) {
      const svg = drawClassic(load(name), { theme });
      assert.doesNotMatch(svg, /NaN|undefined|\[object/);
      for (const [, id] of svg.matchAll(/url\(#([^)]+)\)/g)) assert.ok(svg.includes(`id="${id}"`), `missing ${id}`);
    }
  });
}

test('a theme can draw a part its own way', () => {
  const config = { modules: [{ name: 'm', inputs: ['i'], knobs: [{ name: 'k', value: 0.25 }] }] };
  registerTheme('test', {
    base: 'dark',
    components: { knob: ({ name, value, angle }, theme) => `<star name="${name}" value="${value}" angle="${angle}" ink="${theme.valueColor}"/>` }
  });
  const svg = generateSVGFromConfig({ ...config, options: { theme: 'test', valueColor: 'gold' } });
  delete THEMES.test;
  assert.match(svg, /<star name="k" value="0.25" angle="-75" ink="gold"\/>/);
  assert.ok(svg.includes(THEMES.dark.backgroundColor), 'keeps the rest of its base');
  assert.throws(() => generateSVGFromConfig(config, { theme: 'nope' }), /Unknown theme "nope"/);
});

test('a knob with a single position renders', () => {
  const svg = knob({ value: 0, positions: ['only'] });
  assert.doesNotMatch(svg, /NaN/);
  assert.match(svg, />only</);
});

test('overriding a label keeps its title', () => {
  const config = {
    definitions: { D: { labels: [{ name: 'screen', title: 'Screen', text: 'old' }] } },
    modules: [{ name: 'm', definition: 'D', labels: { screen: 'new' } }]
  };
  const [label] = parseConfig(config).modules[0].labels;
  assert.equal(label.title, 'Screen');
  assert.equal(label.text, 'new');
});

test('knobs point to 7 o\'clock at 0, 12 at 0.5 and 5 at 1', () => {
  const [low, mid, high] = [0, 0.5, 1].map(value => pointer(knob({ value })));
  assert.ok(low.dx < 0 && low.dy > 0);
  assert.ok(Math.abs(mid.dx) < 1e-9 && mid.dy < 0);
  assert.ok(high.dx > 0 && high.dy > 0);
});

test('display replaces the knob number', () => {
  const svg = knob({ value: 0.5, display: '55 Hz' });
  assert.match(svg, />55 Hz</);
  assert.doesNotMatch(svg, />50</);
});

test('sections connect by Module/Section:port', t => {
  const warn = t.mock.method(console, 'warn', () => {});
  const svg = generateSVGFromConfig({
    modules: [{ name: 'Quad', sections: [{ name: 'A', outputs: ['out'] }, { name: 'B', inputs: ['in'] }] }],
    connections: [{ from: 'Quad/A:out', to: 'Quad/B:in', number: 7, label: 'sum' }]
  });
  assert.equal(warn.mock.callCount(), 0);
  assert.match(svg, />Quad</);
  assert.equal(svg.match(/>7</g).length, 2);
});

test('a cable does not jog just to keep its distance for a moment', () => {
  const port = (x, y, side) => ({ x, y, side });
  const [, route] = routeCables([
    { from: port(0, 211, 1), to: port(150, 300, -1), fromKey: 'a', toKey: 'b' },
    { from: port(100, 20, 1), to: port(200, 200, -1), fromKey: 'c', toKey: 'd' }
  ], [], { left: 0, top: 0, right: 300, bottom: 400 });
  assert.equal(route.length, 4, `expected two bends, got ${JSON.stringify(route)}`);
});

test('cables go around a module in the way', () => {
  const block = { x: 100, y: 0, width: 100, height: 200 };
  const [route] = routeCables(
    [{ from: { x: 50, y: 100, side: 1 }, to: { x: 250, y: 100, side: -1 }, fromKey: 'a', toKey: 'b' }],
    [block],
    { left: 0, top: -50, right: 300, bottom: 250 }
  );
  assert.ok(route.length > 2);
  for (let i = 1; i < route.length; i++) {
    const [a, b] = [route[i - 1], route[i]];
    const clear = Math.max(a.x, b.x) <= block.x || Math.min(a.x, b.x) >= block.x + block.width ||
      Math.max(a.y, b.y) <= block.y || Math.min(a.y, b.y) >= block.y + block.height;
    assert.ok(clear, `segment ${i} crosses the module`);
  }
});

test('routing: curve keeps the straight-across cables', () => {
  const config = load('patch.yaml');
  assert.match(generateSVGFromConfig(config, { routing: 'curve' }), / T /);
});
