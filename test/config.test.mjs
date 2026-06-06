import test from "node:test";
import assert from "node:assert/strict";
import { getJsonPath, parseJsonc, stripJsonComments, stripTrailingCommas } from "../src/config.mjs";

test("parseJsonc handles comments and trailing commas", () => {
  const config = parseJsonc(`
    {
      // line comment
      "url": "https://example.com/a//b",
      "items": [1, 2,],
      "nested": {
        "ready": true,
      },
      /* block comment */
      "tail": "ok"
    }
  `);

  assert.deepEqual(config, {
    url: "https://example.com/a//b",
    items: [1, 2],
    nested: { ready: true },
    tail: "ok"
  });
});

test("stripJsonComments preserves comment-like text in strings", () => {
  const raw = `{ "a": "https://example.com", "b": "/* not a comment */" }`;
  assert.equal(stripJsonComments(raw), raw);
});

test("stripTrailingCommas preserves commas in strings", () => {
  const raw = `{ "a": "hello,]", "b": [1,], }`;
  assert.equal(stripTrailingCommas(raw), `{ "a": "hello,]", "b": [1] }`);
});

test("getJsonPath reads dotted paths", () => {
  assert.equal(getJsonPath({ configuration: { ready: true } }, "configuration.ready"), true);
  assert.equal(getJsonPath({ configuration: {} }, "configuration.ready"), undefined);
});
