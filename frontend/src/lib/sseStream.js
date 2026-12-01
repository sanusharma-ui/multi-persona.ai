/**
 * Reads an SSE response stream (`text/event-stream`) and dispatches parsed JSON events.
 * Handles chunk boundaries, CRLF line endings, and AbortSignal cancellation.
 */
export async function readSseStream(response, { signal, onDelta, onTool, onDone, onError } = {}) {
  if (!response.body) {
    throw new Error("Streaming is not supported by this browser.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finalReply = "";
  let doneReceived = false;

  const processEventBlock = (block) => {
    const dataLines = [];
    for (const rawLine of block.split(/\r?\n/)) {
      if (rawLine.startsWith("data:")) {
        dataLines.push(rawLine.slice(5).trimStart());
      }
    }
    if (!dataLines.length) return;

    const rawPayload = dataLines.join("\n").trim();
    if (!rawPayload || rawPayload === "[DONE]") return;

    let event;
    try {
      event = JSON.parse(rawPayload);
    } catch {
      return;
    }

    if (event.type === "delta" && typeof event.text === "string") {
      finalReply += event.text;
      onDelta?.(event.text, finalReply);
    } else if (event.type === "tool") {
      onTool?.(event);
    } else if (event.type === "done") {
      doneReceived = true;
      if (typeof event.reply === "string" && event.reply) {
        finalReply = event.reply;
      }
      onDone?.(finalReply, event);
    } else if (event.type === "error") {
      const message = typeof event.detail === "string" && event.detail
        ? event.detail
        : "Stream failed. Please retry.";
      onError?.(message, event);
      throw new Error(message);
    }
  };

  try {
    while (true) {
      if (signal?.aborted) {
        throw new DOMException("Aborted", "AbortError");
      }
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const parts = buffer.split(/\r?\n\r?\n/);
      buffer = parts.pop() ?? "";
      for (const part of parts) {
        if (part.trim()) processEventBlock(part);
      }
    }

    buffer += decoder.decode();
    if (buffer.trim()) {
      processEventBlock(buffer);
    }
  } finally {
    try {
      await reader.cancel();
    } catch {
      // Ignore reader cancellation errors on already-closed streams.
    }
  }

  if (!doneReceived && !finalReply) {
    throw new Error("No response received. Please retry.");
  }
  return finalReply;
}
