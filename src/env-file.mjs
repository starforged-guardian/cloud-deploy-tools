import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { resolveFrom } from "./config.mjs";

export async function readEnvFiles(entries, { baseDir, requiredDefault = false } = {}) {
  const env = {};

  for (const entry of normalizeEnvFileEntries(entries, requiredDefault)) {
    const filePath = resolveFrom(baseDir, entry.path);
    if (!existsSync(filePath)) {
      if (entry.required) {
        throw new Error(`Environment file not found: ${filePath}`);
      }
      continue;
    }

    Object.assign(env, parseEnvFile(await readFile(filePath, "utf8"), filePath));
  }

  return env;
}

export function parseEnvFile(raw, label = ".env file") {
  const env = {};
  const lines = raw.split(/\r?\n/);

  for (let index = 0; index < lines.length; index += 1) {
    let line = lines[index].trim();
    if (!line || line.startsWith("#")) {
      continue;
    }

    if (line.startsWith("export ")) {
      line = line.slice("export ".length).trimStart();
    }

    const equals = line.indexOf("=");
    if (equals < 1) {
      throw new Error(`Invalid env line in ${label}:${index + 1}`);
    }

    const key = line.slice(0, equals).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
      throw new Error(`Invalid env key "${key}" in ${label}:${index + 1}`);
    }

    env[key] = unquoteEnvValue(line.slice(equals + 1).trim());
  }

  return env;
}

function normalizeEnvFileEntries(entries, requiredDefault) {
  if (!entries) {
    return [];
  }

  const list = Array.isArray(entries) ? entries : [entries];
  return list.map((entry) => {
    if (typeof entry === "string") {
      return { path: entry, required: requiredDefault };
    }

    if (entry && typeof entry.path === "string") {
      return {
        path: entry.path,
        required: entry.required ?? requiredDefault
      };
    }

    throw new Error("envFiles entries must be strings or objects with a path field.");
  });
}

function unquoteEnvValue(value) {
  if (value.length >= 2) {
    const first = value[0];
    const last = value[value.length - 1];
    if ((first === "\"" && last === "\"") || (first === "'" && last === "'")) {
      return value.slice(1, -1);
    }
  }

  return value;
}
