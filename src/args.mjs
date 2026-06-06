export function hasFlag(args, name) {
  return args.includes(name);
}

export function optionValue(args, name, fallback = null) {
  const inlinePrefix = `${name}=`;
  const inline = args.find((arg) => arg.startsWith(inlinePrefix));
  if (inline) {
    return inline.slice(inlinePrefix.length);
  }

  const index = args.indexOf(name);
  if (index >= 0 && args[index + 1] && !args[index + 1].startsWith("--")) {
    return args[index + 1];
  }

  return fallback;
}

export function optionValues(args, name) {
  const values = [];
  const inlinePrefix = `${name}=`;

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg.startsWith(inlinePrefix)) {
      values.push(arg.slice(inlinePrefix.length));
    } else if (arg === name && args[index + 1] && !args[index + 1].startsWith("--")) {
      values.push(args[index + 1]);
      index += 1;
    }
  }

  return values;
}

export function splitPassthrough(args) {
  const marker = args.indexOf("--");
  if (marker < 0) {
    return { ownArgs: args, passthroughArgs: [] };
  }

  return {
    ownArgs: args.slice(0, marker),
    passthroughArgs: args.slice(marker + 1)
  };
}
