import test from "node:test";
import assert from "node:assert/strict";
import { readSseStream } from "../src/lib/sseStream.js";

function makeSseResponse(chunks) {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
  return new Response(stream, {
    status: 200,
    headers: { "Content-Type": "text/event-stream" },
  });
}

test("readSseStream handles split chunks and returns final reply", async () => {
  const deltas = [];
  const response = makeSseResponse([
    'data: {"type":"delta","text":"Hel',
    'lo "}\n\ndata: {"type":"delta","text":"world!"}\r\n\r\n',
    'data: {"type":"done","reply":"Hello world!"}\n\n',
  ]);

  const reply = await readSseStream(response, {
    onDelta: (delta, full) => deltas.push({ delta, full }),
  });

  assert.equal(reply, "Hello world!");
  assert.deepEqual(deltas, [
    { delta: "Hello ", full: "Hello " },
    { delta: "world!", full: "Hello world!" },
  ]);
});

test("readSseStream throws on error event", async () => {
  const response = makeSseResponse([
    'data: {"type":"error","detail":"Provider busy"}\n\n',
  ]);

  await assert.rejects(() => readSseStream(response), /Provider busy/);
});

test("readSseStream forwards tool status events without polluting reply", async () => {
  const tools = [];
  const response = makeSseResponse([
    'data: {"type":"tool","name":"web_search","status":"running"}\n\n',
    'data: {"type":"delta","text":"Answer"}\n\n',
    'data: {"type":"done","reply":"Answer"}\n\n',
  ]);

  const reply = await readSseStream(response, {
    onTool: (event) => tools.push(event),
  });

  assert.equal(reply, "Answer");
  assert.deepEqual(tools, [{ type: "tool", name: "web_search", status: "running" }]);
});

test("readSseStream respects AbortSignal", async () => {
  const controller = new AbortController();
  controller.abort();
  const response = makeSseResponse(['data: {"type":"delta","text":"Hi"}\n\n']);

  await assert.rejects(
    () => readSseStream(response, { signal: controller.signal }),
    { name: "AbortError" },
  );
});
