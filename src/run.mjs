import { spawn } from "node:child_process";
import { resolveFrom } from "./config.mjs";

export async function runCommand(spec, options = {}) {
  const normalized = normalizeCommandSpec(spec);
  const cwd = resolveFrom(options.cwd ?? process.cwd(), normalized.cwd ?? ".");
  const env = {
    ...process.env,
    ...options.env,
    ...stringifyEnv(normalized.env)
  };
  const label = normalized.name ?? options.label ?? formatCommand([normalized.command, ...normalized.args]);

  if (options.dryRun) {
    console.log(`$ ${formatCommand([normalized.command, ...normalized.args])}`);
    return;
  }

  console.log(`> ${label}`);
  await spawnCommand(normalized.command, normalized.args, {
    cwd,
    env,
    input: options.input
  });
}

export async function runCommandList(commands, options = {}) {
  for (const command of normalizeCommandList(commands)) {
    await runCommand(command, options);
  }
}

export function normalizeCommandList(commands) {
  if (!commands) {
    return [];
  }

  if (Array.isArray(commands) && commands.every((item) => typeof item === "string")) {
    return [commands];
  }

  if (Array.isArray(commands)) {
    return commands;
  }

  throw new Error("Command lists must be arrays of command arrays or command objects.");
}

export function normalizeCommandSpec(spec) {
  if (Array.isArray(spec)) {
    if (spec.length === 0 || !spec.every((part) => typeof part === "string")) {
      throw new Error("Command arrays must contain one or more string entries.");
    }

    return {
      command: spec[0],
      args: spec.slice(1),
      cwd: ".",
      env: {}
    };
  }

  if (spec && typeof spec === "object" && Array.isArray(spec.command)) {
    if (spec.command.length === 0 || !spec.command.every((part) => typeof part === "string")) {
      throw new Error("Command object command arrays must contain one or more string entries.");
    }

    return {
      command: spec.command[0],
      args: spec.command.slice(1),
      cwd: spec.cwd ?? ".",
      env: spec.env ?? {},
      name: spec.name
    };
  }

  throw new Error("Commands must be arrays, or objects with a command array.");
}

export function stringifyEnv(env = {}) {
  const result = {};
  for (const [key, value] of Object.entries(env)) {
    if (value !== undefined && value !== null) {
      result[key] = String(value);
    }
  }
  return result;
}

export function formatCommand(parts) {
  return parts.map(quoteShellPart).join(" ");
}

function spawnCommand(command, args, options) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: options.env,
      stdio: [options.input === undefined ? "inherit" : "pipe", "inherit", "inherit"]
    });

    if (options.input !== undefined) {
      child.stdin.end(options.input);
    }

    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) {
        resolvePromise();
      } else {
        reject(new Error(`${formatCommand([command, ...args])} exited with code ${code}`));
      }
    });
  });
}

function quoteShellPart(part) {
  if (/^[A-Za-z0-9_./:=@%+-]+$/.test(part)) {
    return part;
  }

  return JSON.stringify(part);
}
