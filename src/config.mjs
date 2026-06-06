import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, isAbsolute, resolve } from "node:path";

export const DEFAULT_CONFIG_FILES = [
  "cloudflare-deploy-tools.config.jsonc",
  "cf-deploy.config.jsonc"
];

export async function loadConfig({ cwd = process.cwd(), configPath = null } = {}) {
  const resolvedPath = configPath ? resolve(cwd, configPath) : findConfig(cwd);

  if (!resolvedPath) {
    return { config: {}, path: null, dir: cwd };
  }

  if (!existsSync(resolvedPath)) {
    throw new Error(`Config file not found: ${resolvedPath}`);
  }

  const config = await readConfigJsonc(resolvedPath);
  return { config, path: resolvedPath, dir: dirname(resolvedPath) };
}

export async function readConfigJsonc(filePath) {
  const raw = await readFile(filePath, "utf8");
  return parseJsonc(raw, filePath);
}

export function parseJsonc(raw, label = "JSONC input") {
  try {
    return JSON.parse(stripTrailingCommas(stripJsonComments(raw)));
  } catch (error) {
    throw new Error(`Could not parse ${label}: ${error.message}`);
  }
}

export function stripJsonComments(input) {
  let output = "";
  let inString = false;
  let quote = "";
  let escaped = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let index = 0; index < input.length; index += 1) {
    const char = input[index];
    const next = input[index + 1];

    if (inLineComment) {
      if (char === "\n" || char === "\r") {
        inLineComment = false;
        output += char;
      }
      continue;
    }

    if (inBlockComment) {
      if (char === "*" && next === "/") {
        inBlockComment = false;
        index += 1;
      } else if (char === "\n" || char === "\r") {
        output += char;
      }
      continue;
    }

    if (inString) {
      output += char;

      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === quote) {
        inString = false;
        quote = "";
      }
      continue;
    }

    if (char === "\"" || char === "'") {
      inString = true;
      quote = char;
      output += char;
      continue;
    }

    if (char === "/" && next === "/") {
      inLineComment = true;
      index += 1;
      continue;
    }

    if (char === "/" && next === "*") {
      inBlockComment = true;
      index += 1;
      continue;
    }

    output += char;
  }

  return output;
}

export function stripTrailingCommas(input) {
  let output = "";
  let inString = false;
  let quote = "";
  let escaped = false;

  for (let index = 0; index < input.length; index += 1) {
    const char = input[index];

    if (inString) {
      output += char;
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === quote) {
        inString = false;
        quote = "";
      }
      continue;
    }

    if (char === "\"" || char === "'") {
      inString = true;
      quote = char;
      output += char;
      continue;
    }

    if (char === ",") {
      let lookahead = index + 1;
      while (/\s/.test(input[lookahead] ?? "")) {
        lookahead += 1;
      }
      if (input[lookahead] === "}" || input[lookahead] === "]") {
        continue;
      }
    }

    output += char;
  }

  return output;
}

export function findConfig(cwd) {
  for (const filename of DEFAULT_CONFIG_FILES) {
    const candidate = resolve(cwd, filename);
    if (existsSync(candidate)) {
      return candidate;
    }
  }

  return null;
}

export function resolveFrom(baseDir, value) {
  if (!value) {
    return baseDir;
  }

  return isAbsolute(value) ? value : resolve(baseDir, value);
}

export function getJsonPath(value, path) {
  const parts = Array.isArray(path) ? path : String(path).split(".");
  let current = value;

  for (const part of parts) {
    if (current === null || current === undefined || part === "") {
      return undefined;
    }
    current = current[part];
  }

  return current;
}
