import test from "node:test";
import assert from "node:assert/strict";
import { localLlmHeaders } from "../src/lib/localLlmConfig.js";

test("localLlmHeaders returns empty object when disabled or URL missing", () => {
  assert.deepEqual(localLlmHeaders({ enabled: false, baseUrl: "https://abc.ngrok-free.app" }), {});
  assert.deepEqual(localLlmHeaders({ enabled: true, baseUrl: "   " }), {});
});

test("localLlmHeaders returns custom headers when enabled", () => {
  assert.deepEqual(
    localLlmHeaders({
      enabled: true,
      baseUrl: "https://abc.ngrok-free.app",
      model: "qwen2.5:7b",
      apiKey: "tok",
    }),
    {
      "x-local-llm-url": "https://abc.ngrok-free.app",
      "x-local-llm-model": "qwen2.5:7b",
      "x-local-llm-key": "tok",
    },
  );
});
