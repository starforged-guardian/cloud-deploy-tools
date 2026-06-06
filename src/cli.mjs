import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { hasFlag, optionValue, optionValues, splitPassthrough } from "./args.mjs";
import { loadConfig, readConfigJsonc, resolveFrom } from "./config.mjs";
import { readEnvFiles } from "./env-file.mjs";
import { runCommand, runCommandList, stringifyEnv } from "./run.mjs";
import { runSmokeChecks } from "./smoke.mjs";

const DEFAULT_CONFIG_FILE = "cloudflare-deploy-tools.config.jsonc";

export async function main(argv = process.argv.slice(2)) {
  const { args, globals } = extractGlobalOptions(argv);
  const command = args[0] ?? "help";
  const commandArgs = args.slice(1);

  if (command === "help" || command === "--help" || command === "-h") {
    console.log(HELP_TEXT.trim());
    return;
  }

  if (command === "init") {
    await initConfig(commandArgs, globals);
    return;
  }

  const context = await createContext(globals);

  switch (command) {
    case "whoami":
      await runWrangler(context, ["whoami"]);
      break;
    case "wrangler":
      await runWrangler(context, commandArgs[0] === "--" ? commandArgs.slice(1) : commandArgs);
      break;
    case "tail":
      await tailWorker(commandArgs, context);
      break;
    case "d1:migrate":
      await d1Migrations(commandArgs, context, "apply");
      break;
    case "d1:list":
      await d1Migrations(commandArgs, context, "list");
      break;
    case "deploy":
    case "deploy:full":
      await deployFull(commandArgs, context);
      break;
    case "deploy:worker":
      await deployWorker(commandArgs, context);
      break;
    case "deploy:pages":
      await deployPages(commandArgs, context);
      break;
    case "secret:put":
      await putSecret(commandArgs, context);
      break;
    case "smoke":
      await smoke(commandArgs, context);
      break;
    default:
      throw new Error(`Unknown command "${command}". Run "cfdt help" for usage.`);
  }
}

async function createContext(globals) {
  const cwd = resolve(process.cwd(), globals.cwd ?? ".");
  const loaded = await loadConfig({ cwd, configPath: globals.configPath });
  const config = loaded.config;
  const configDir = loaded.path ? dirname(loaded.path) : cwd;
  const envFromConfigFiles = await readEnvFiles(config.envFiles, {
    baseDir: configDir,
    requiredDefault: false
  });
  const envFromCliFiles = await readEnvFiles(globals.envFiles.map((path) => ({ path, required: true })), {
    baseDir: cwd,
    requiredDefault: true
  });
  const env = {
    ...envFromConfigFiles,
    ...envFromCliFiles,
    ...stringifyEnv(config.env)
  };

  const logPath = config.wrangler?.logPath === false
    ? null
    : resolveFrom(configDir, config.wrangler?.logPath ?? ".wrangler/logs");
  if (logPath) {
    env.WRANGLER_LOG_PATH ??= logPath;
  }

  return {
    cwd,
    config,
    configPath: loaded.path,
    configDir,
    env
  };
}

async function initConfig(args, globals) {
  const cwd = resolve(process.cwd(), globals.cwd ?? ".");
  const target = resolve(cwd, optionValue(args, "--config", globals.configPath ?? DEFAULT_CONFIG_FILE));
  const force = hasFlag(args, "--force");

  if (existsSync(target) && !force) {
    throw new Error(`${target} already exists. Use --force to overwrite it.`);
  }

  await writeFile(target, CONFIG_TEMPLATE.trimStart(), "utf8");
  console.log(`Wrote ${target}`);
}

async function deployFull(args, context) {
  const { ownArgs, passthroughArgs } = splitPassthrough(args);
  if (hasFlag(ownArgs, "--help") || hasFlag(ownArgs, "-h")) {
    console.log(DEPLOY_HELP.trim());
    return;
  }

  const skipChecks = hasFlag(ownArgs, "--skip-checks");
  const skipD1 = hasFlag(ownArgs, "--skip-d1");
  const skipPages = hasFlag(ownArgs, "--skip-pages");
  const skipSmoke = hasFlag(ownArgs, "--skip-smoke");

  if (!skipChecks) {
    await runConfiguredCommands(context.config.checks, context, { label: "checks" });
  }

  if (!skipD1 && await hasD1Database(context, ownArgs)) {
    await d1Migrations([...ownArgs, "--skip-help"], context, "apply");
  }

  await deployWorker([...ownArgs, "--skip-checks", "--skip-health", "--", ...passthroughArgs], context);

  if (!skipPages && context.config.pages) {
    await deployPages(ownArgs, context);
  }

  if (!skipSmoke) {
    await smoke(ownArgs, context);
  }
}

async function deployWorker(args, context) {
  const { ownArgs, passthroughArgs } = splitPassthrough(args);
  if (hasFlag(ownArgs, "--help") || hasFlag(ownArgs, "-h")) {
    console.log(WORKER_HELP.trim());
    return;
  }

  const worker = context.config.worker ?? {};
  const skipChecks = hasFlag(ownArgs, "--skip-checks");
  const skipBuild = hasFlag(ownArgs, "--skip-build");
  const skipHealth = hasFlag(ownArgs, "--skip-health");
  const dryRun = hasFlag(ownArgs, "--dry-run");
  const message = optionValue(ownArgs, "--message", worker.defaultMessage ?? `Worker deploy ${new Date().toISOString().slice(0, 10)}`);
  const envName = optionValue(ownArgs, "--env", worker.env ?? null);

  if (!skipBuild) {
    await runConfiguredCommands(worker.predeploy ?? worker.build, context, { label: "worker predeploy" });
  }

  if (!skipChecks) {
    await runConfiguredCommands(worker.checks, context, { label: "worker checks" });
  }

  const deployArgs = ["deploy"];
  if (worker.entrypoint) {
    deployArgs.push(worker.entrypoint);
  }
  deployArgs.push(...stringArray(worker.deployArgs, "worker.deployArgs"));
  if (envName) {
    deployArgs.push("--env", envName);
  }
  if (dryRun) {
    deployArgs.push("--dry-run");
  }
  if (message) {
    deployArgs.push("--message", message);
  }
  deployArgs.push(...passthroughArgs);

  await runWrangler(context, deployArgs);

  if (!dryRun && !skipHealth && worker.healthUrl) {
    await runSmokeChecks([workerHealthCheck(worker)], { logger: console });
  }
}

async function deployPages(args, context) {
  const { ownArgs, passthroughArgs } = splitPassthrough(args);
  if (hasFlag(ownArgs, "--help") || hasFlag(ownArgs, "-h")) {
    console.log(PAGES_HELP.trim());
    return;
  }

  const pages = context.config.pages;
  if (!pages) {
    throw new Error("No pages configuration found.");
  }

  const skipBuild = hasFlag(ownArgs, "--skip-build");
  const directory = optionValue(ownArgs, "--directory", pages.directory);
  const projectName = optionValue(ownArgs, "--project-name", pages.projectName);
  const branch = optionValue(ownArgs, "--branch", pages.branch ?? "main");

  if (!directory) {
    throw new Error("Pages deploy needs pages.directory or --directory.");
  }
  if (!projectName) {
    throw new Error("Pages deploy needs pages.projectName or --project-name.");
  }

  if (!skipBuild) {
    await runConfiguredCommands(pages.predeploy ?? pages.build, context, {
      label: "pages predeploy",
      env: stringifyEnv(pages.buildEnv)
    });
  }

  const deployArgs = [
    "pages",
    "deploy",
    directory,
    ...stringArray(pages.deployArgs, "pages.deployArgs"),
    "--project-name",
    projectName,
    "--branch",
    branch
  ];

  if (pages.commitDirty !== undefined) {
    deployArgs.push(`--commit-dirty=${String(Boolean(pages.commitDirty))}`);
  }

  deployArgs.push(...passthroughArgs);
  await runWrangler(context, deployArgs);
}

async function d1Migrations(args, context, mode) {
  const { ownArgs, passthroughArgs } = splitPassthrough(args);
  if (!hasFlag(ownArgs, "--skip-help") && (hasFlag(ownArgs, "--help") || hasFlag(ownArgs, "-h"))) {
    console.log(D1_HELP.trim());
    return;
  }

  const database = optionValue(ownArgs, "--database", context.config.d1?.database ?? await databaseFromWorkerConfig(context));
  if (!database) {
    throw new Error("D1 command needs d1.database, worker.configPath with d1_databases, or --database.");
  }

  const envName = optionValue(ownArgs, "--env", context.config.d1?.env ?? null);
  const useLocal = hasFlag(ownArgs, "--local");
  const useRemote = hasFlag(ownArgs, "--remote") || (!useLocal && context.config.d1?.remote !== false);
  const wranglerArgs = ["d1", "migrations", mode, database];

  if (useLocal) {
    wranglerArgs.push("--local");
  } else if (useRemote) {
    wranglerArgs.push("--remote");
  }

  if (envName) {
    wranglerArgs.push("--env", envName);
  }

  wranglerArgs.push(...passthroughArgs);
  await runWrangler(context, wranglerArgs);
}

async function tailWorker(args, context) {
  const { ownArgs, passthroughArgs } = splitPassthrough(args);
  const name = optionValue(ownArgs, "--name", context.config.worker?.name ?? null);
  const format = optionValue(ownArgs, "--format", null);
  const wranglerArgs = ["tail"];

  if (name) {
    wranglerArgs.push(name);
  }
  if (format) {
    wranglerArgs.push("--format", format);
  }

  wranglerArgs.push(...passthroughArgs);
  await runWrangler(context, wranglerArgs);
}

async function putSecret(args, context) {
  const { ownArgs, passthroughArgs } = splitPassthrough(args);
  if (hasFlag(ownArgs, "--help") || hasFlag(ownArgs, "-h")) {
    console.log(SECRET_HELP.trim());
    return;
  }

  const name = ownArgs.find((arg) => !arg.startsWith("--"));
  if (!name) {
    throw new Error("secret:put needs a secret name.");
  }

  const value = await secretValue(ownArgs, context);
  const pagesMode = hasFlag(ownArgs, "--pages");

  if (pagesMode) {
    const projectName = optionValue(ownArgs, "--project-name", context.config.pages?.projectName ?? null);
    if (!projectName) {
      throw new Error("Pages secret upload needs pages.projectName or --project-name.");
    }
    await runWrangler(context, ["pages", "secret", "put", name, "--project-name", projectName, ...passthroughArgs], { input: value });
    return;
  }

  await runWrangler(context, ["secret", "put", name, ...passthroughArgs], { input: value });
}

async function smoke(args, context) {
  const timeoutMs = Number(optionValue(args, "--timeout-ms", context.config.smokeTimeoutMs ?? 15000));
  const configured = Array.isArray(context.config.smoke) ? context.config.smoke : [];
  const checks = configured.length > 0
    ? configured
    : context.config.worker?.healthUrl
      ? [workerHealthCheck(context.config.worker)]
      : [];

  await runSmokeChecks(checks, { logger: console, timeoutMs });
}

async function runConfiguredCommands(commands, context, options = {}) {
  await runCommandList(commands, {
    cwd: context.configDir,
    env: {
      ...context.env,
      ...stringifyEnv(options.env)
    },
    label: options.label
  });
}

async function runWrangler(context, wranglerArgs, options = {}) {
  const command = stringArray(context.config.wrangler?.command ?? ["npx", "wrangler"], "wrangler.command");
  const extraArgs = stringArray(context.config.wrangler?.args, "wrangler.args");
  const cwd = resolveFrom(context.configDir, context.config.wrangler?.cwd ?? ".");

  await runCommand([...command, ...extraArgs, ...wranglerArgs], {
    cwd,
    env: {
      ...context.env,
      ...stringifyEnv(options.env)
    },
    input: options.input
  });
}

async function databaseFromWorkerConfig(context) {
  const configPath = context.config.worker?.configPath;
  if (!configPath) {
    return null;
  }

  const workerConfigPath = resolveFrom(context.configDir, configPath);
  if (!existsSync(workerConfigPath)) {
    return null;
  }

  const workerConfig = await readConfigJsonc(workerConfigPath);
  const database = workerConfig.d1_databases?.[0];
  return database?.database_name ?? database?.binding ?? null;
}

async function hasD1Database(context, args) {
  return Boolean(optionValue(args, "--database", context.config.d1?.database ?? await databaseFromWorkerConfig(context)));
}

async function secretValue(args, context) {
  const fromEnv = optionValue(args, "--from-env", null);
  if (fromEnv) {
    const value = context.env[fromEnv] ?? process.env[fromEnv];
    if (value === undefined) {
      throw new Error(`Environment variable ${fromEnv} is not set.`);
    }
    return value;
  }

  const file = optionValue(args, "--file", null);
  if (file) {
    return await readFile(resolveFrom(context.configDir, file), "utf8");
  }

  if (process.stdin.isTTY) {
    throw new Error("Provide the secret with --from-env, --file, or stdin.");
  }

  return await readStdin();
}

function workerHealthCheck(worker) {
  return {
    name: worker.healthName ?? "Worker health",
    url: worker.healthUrl,
    expectStatus: worker.healthStatus ?? 200,
    expectJson: worker.healthExpectJson
  };
}

function stringArray(value, label) {
  if (value === undefined || value === null) {
    return [];
  }
  if (!Array.isArray(value) || !value.every((item) => typeof item === "string")) {
    throw new Error(`${label} must be an array of strings.`);
  }
  return value;
}

function extractGlobalOptions(argv) {
  const args = [];
  const globals = {
    configPath: null,
    cwd: null,
    envFiles: []
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    if (arg === "--config") {
      globals.configPath = argv[++index];
    } else if (arg.startsWith("--config=")) {
      globals.configPath = arg.slice("--config=".length);
    } else if (arg === "--cwd") {
      globals.cwd = argv[++index];
    } else if (arg.startsWith("--cwd=")) {
      globals.cwd = arg.slice("--cwd=".length);
    } else if (arg === "--env-file") {
      globals.envFiles.push(argv[++index]);
    } else if (arg.startsWith("--env-file=")) {
      globals.envFiles.push(arg.slice("--env-file=".length));
    } else {
      args.push(arg);
    }
  }

  for (const [key, value] of Object.entries(globals)) {
    if ((key === "configPath" || key === "cwd") && value === undefined) {
      throw new Error(`${key} needs a value.`);
    }
  }

  return { args, globals };
}

async function readStdin() {
  let value = "";
  process.stdin.setEncoding("utf8");
  for await (const chunk of process.stdin) {
    value += chunk;
  }
  return value;
}

const HELP_TEXT = `
cfdt - Cloudflare deployment tools

Usage:
  cfdt [--config file] [--cwd dir] [--env-file file] <command> [options]

Commands:
  init             Write a starter config file
  whoami           Run wrangler whoami
  wrangler -- ...  Pass arguments directly to Wrangler
  deploy           Run checks, D1 migrations, Worker deploy, Pages deploy, smoke checks
  deploy:worker    Deploy a Worker
  deploy:pages     Build and deploy Cloudflare Pages
  d1:migrate       Apply D1 migrations
  d1:list          List unapplied D1 migrations
  secret:put       Upload a Worker or Pages secret without echoing it
  smoke            Run configured HTTP smoke checks
  tail             Run wrangler tail

Run "cfdt <command> --help" for command-specific options.
`;

const DEPLOY_HELP = `
Usage:
  cfdt deploy --message "Release reason"
  cfdt deploy --skip-checks --skip-pages --skip-smoke

Runs configured checks, D1 migrations, Worker deploy, optional Pages deploy, and smoke checks.
`;

const WORKER_HELP = `
Usage:
  cfdt deploy:worker --message "Short reason"
  cfdt deploy:worker --dry-run
  cfdt deploy:worker --skip-checks --skip-build
  cfdt deploy:worker -- --keep-vars
`;

const PAGES_HELP = `
Usage:
  cfdt deploy:pages --branch main
  cfdt deploy:pages --project-name my-pages-project --directory dist
  cfdt deploy:pages --skip-build
`;

const D1_HELP = `
Usage:
  cfdt d1:migrate
  cfdt d1:list
  cfdt d1:migrate --database my-db --local
`;

const SECRET_HELP = `
Usage:
  cfdt secret:put API_TOKEN --from-env API_TOKEN
  cfdt secret:put PRIVATE_KEY --file ./private-key.txt
  printf '%s' "$API_TOKEN" | cfdt secret:put API_TOKEN
  cfdt secret:put SESSION_SECRET --pages --project-name my-pages-project --from-env SESSION_SECRET
`;

const CONFIG_TEMPLATE = `
{
  "$schema": "./node_modules/cloudflare-deploy-tools/schema/cloudflare-deploy-tools.schema.json",

  "envFiles": [
    { "path": ".env.cloudflare", "required": false }
  ],

  "wrangler": {
    "command": ["npm", "exec", "--", "wrangler"],
    "cwd": ".",
    "logPath": ".wrangler/logs"
  },

  "checks": [
    ["npm", "run", "typecheck"],
    ["npm", "test"]
  ],

  "worker": {
    "name": "example-worker",
    "configPath": "wrangler.jsonc",
    "predeploy": [],
    "checks": [
      ["npm", "run", "typecheck"]
    ],
    "healthUrl": "https://api.example.com/health",
    "healthExpectJson": {
      "configuration.ready": true
    }
  },

  "d1": {
    "database": "example-db",
    "remote": true
  },

  "pages": {
    "projectName": "example-admin",
    "directory": "dist",
    "branch": "main",
    "predeploy": [
      ["npm", "run", "build"]
    ],
    "commitDirty": true
  },

  "smoke": [
    {
      "name": "Worker health",
      "url": "https://api.example.com/health",
      "expectStatus": 200,
      "expectJson": {
        "configuration.ready": true
      }
    },
    {
      "name": "Admin Access redirect",
      "url": "https://admin.example.com",
      "method": "HEAD",
      "redirect": "manual",
      "expectStatus": 302,
      "expectHeaderIncludes": {
        "location": "cloudflareaccess.com"
      }
    }
  ]
}
`;
