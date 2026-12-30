/**
 * Merge instance settings into a definition's knobs or labels
 * @param {Array} base - Items from the definition
 * @param {Array|Object} overrides - Full replacement list, or a map of
 *   name: value, or name: {property: value}
 * @param {string} shorthand - Property that a plain value sets
 * @returns {Array} Merged items
 */
function applyOverrides(base = [], overrides, shorthand) {
  if (!overrides) return base;
  if (Array.isArray(overrides)) return overrides;
  return base.map(item => {
    const override = overrides[item.name];
    if (override === undefined || override === null) return item;
    if (typeof override === 'object') return { ...item, ...override, name: item.name };
    return { ...item, [shorthand]: override };
  });
}

/**
 * Parse and validate configuration
 * @param {Object} config - Raw configuration object
 * @returns {Object} Validated configuration
 */
export function parseConfig(config) {
  // Parse module definitions (templates)
  const definitions = {};
  if (config.definitions) {
    for (const [defName, defConfig] of Object.entries(config.definitions)) {
      definitions[defName] = {
        type: defConfig.type || defName,
        inputs: defConfig.inputs || [],
        outputs: defConfig.outputs || [],
        knobs: defConfig.knobs || [],
        labels: defConfig.labels || [],
        width: defConfig.width,
        height: defConfig.height,
        knobRows: defConfig.knobRows
      };
    }
  }

  // Parse module instances
  if (!config.modules || !Array.isArray(config.modules)) {
    throw new Error('Configuration must have a "modules" array');
  }

  const parseModule = (module, where) => {
    if (!module.name) {
      throw new Error(`${where} must have a "name" property`);
    }

    // If module references a definition, use it as base
    let baseModule = {};
    if (module.definition && definitions[module.definition]) {
      baseModule = { ...definitions[module.definition] };
    }

    // Instances override knobs and labels by name, or replace the whole list
    const knobs = applyOverrides(baseModule.knobs, module.knobs, 'value');
    const labels = applyOverrides(baseModule.labels, module.labels, 'text');

    return {
      name: module.name,
      type: module.definition || baseModule.type || 'default',
      position: module.position || { x: 0, y: 0 },
      inputs: module.inputs || baseModule.inputs || [],
      outputs: module.outputs || baseModule.outputs || [],
      knobs: knobs,
      labels: labels,
      width: module.width || baseModule.width,
      height: module.height || baseModule.height,
      knobRows: module.knobRows || baseModule.knobRows
    };
  };

  const validatedModules = config.modules.map((module, index) => {
    const parsed = parseModule(module, `Module at index ${index}`);
    parsed.column = module.column;
    if (module.sections) {
      if (!Array.isArray(module.sections)) {
        throw new Error(`"sections" of module "${module.name}" must be an array`);
      }
      parsed.columns = module.columns;
      parsed.sections = module.sections.map((section, i) => ({
        ...parseModule(section, `Section at index ${i} of module "${module.name}"`),
        // Unlike a module's, a section's position stays undefined when it isn't
        // given, so the renderer knows to place it
        position: section.position,
        row: section.row
      }));
    }
    return parsed;
  });

  const connections = (config.connections || []).map((conn, index) => {
    if (!conn.from || !conn.to) {
      throw new Error(`Connection at index ${index} must have "from" and "to" properties`);
    }
    return {
      from: conn.from,
      to: conn.to,
      color: conn.color || '#333',
      label: conn.label,
      number: conn.number
    };
  });

  return {
    title: config.title,
    definitions: definitions,
    modules: validatedModules,
    connections: connections,
    options: config.options || {}
  };
}
