import { getJsonPath } from "./config.mjs";

export async function runSmokeChecks(checks, options = {}) {
  const logger = options.logger ?? console;
  const list = Array.isArray(checks) ? checks : [];

  if (list.length === 0) {
    logger.log("No smoke checks configured.");
    return [];
  }

  const results = [];

  for (const check of list) {
    const name = check.name ?? check.url;
    logger.log(`Checking ${name}...`);

    const response = await fetchWithTimeout(check.url, {
      method: check.method ?? "GET",
      headers: check.headers,
      body: check.body,
      redirect: check.redirect ?? "follow",
      timeoutMs: check.timeoutMs ?? options.timeoutMs ?? 15000
    });

    await assertResponse(check, response);
    logger.log(`${name} passed.`);
    results.push({ name, status: response.status });
  }

  return results;
}

async function assertResponse(check, response) {
  const expectedStatus = check.expectStatus ?? check.expect?.status;
  if (expectedStatus !== undefined) {
    const statuses = Array.isArray(expectedStatus) ? expectedStatus : [expectedStatus];
    assert(statuses.includes(response.status), `${check.name ?? check.url} returned ${response.status}, expected ${statuses.join(", ")}`);
  }

  const expectedHeaders = check.expectHeaderIncludes ?? check.expect?.headerIncludes ?? {};
  for (const [name, expected] of Object.entries(expectedHeaders)) {
    const actual = response.headers.get(name) ?? "";
    assert(actual.includes(String(expected)), `${check.name ?? check.url} header ${name} did not include ${expected}`);
  }

  const needsText = check.expectTextIncludes !== undefined || check.expect?.textIncludes !== undefined;
  const expectedJson = check.expectJson ?? check.expect?.json;

  if (expectedJson === undefined && !needsText) {
    return;
  }

  const text = await response.text();

  if (needsText) {
    const includes = check.expectTextIncludes ?? check.expect.textIncludes;
    const snippets = Array.isArray(includes) ? includes : [includes];
    for (const snippet of snippets) {
      assert(text.includes(String(snippet)), `${check.name ?? check.url} body did not include ${snippet}`);
    }
  }

  if (expectedJson !== undefined) {
    let body;
    try {
      body = JSON.parse(text);
    } catch (error) {
      throw new Error(`${check.name ?? check.url} did not return JSON: ${error.message}`);
    }

    for (const [path, expected] of Object.entries(expectedJson)) {
      const actual = getJsonPath(body, path);
      assert(deepEqual(actual, expected), `${check.name ?? check.url} JSON ${path} was ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`);
    }
  }
}

async function fetchWithTimeout(url, options) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs);

  try {
    return await fetch(url, {
      method: options.method,
      headers: options.headers,
      body: options.body,
      redirect: options.redirect,
      signal: controller.signal
    });
  } finally {
    clearTimeout(timeout);
  }
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function deepEqual(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}
