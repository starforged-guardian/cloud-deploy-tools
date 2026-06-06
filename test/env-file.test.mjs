import test from "node:test";
import assert from "node:assert/strict";
import { parseEnvFile } from "../src/env-file.mjs";

test("parseEnvFile handles common env syntax", () => {
  assert.deepEqual(parseEnvFile(`
    # ignored
    API_TOKEN=abc123
    export ACCOUNT_ID="account"
    PRIVATE_KEY='value with spaces'
  `), {
    API_TOKEN: "abc123",
    ACCOUNT_ID: "account",
    PRIVATE_KEY: "value with spaces"
  });
});

test("parseEnvFile rejects invalid keys", () => {
  assert.throws(() => parseEnvFile("1BAD=value"), /Invalid env key/);
});
