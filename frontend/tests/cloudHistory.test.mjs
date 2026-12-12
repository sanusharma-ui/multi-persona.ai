import test from "node:test";
import assert from "node:assert/strict";
import { mergeHistory, cloudPayload } from "../src/lib/cloudHistory.js";

test("migration keeps local chats and imports other-device chats", () => {
  const local = { active: "a", chats: [{ id: "a", updated: 2 }] };
  const merged = mergeHistory(local, { chats: [{ id: "b", updated: 3 }] });
  assert.deepEqual(merged.chats.map((c) => c.id), ["a", "b"]);
  assert.equal(merged.active, "a");
});
test("deletion survives stale offline uploads and newer edits", () => {
  assert.deepEqual(mergeHistory({ chats: [{ id: "a", updated: 99 }] }, { deleted: { a: 3 } }).chats, []);
  assert.deepEqual(mergeHistory({ chats: [], deleted: { a: 3 } }, { chats: [{ id: "a", updated: 2 }] }).chats, []);
});
test("newest conversation and preferences win without mutating originals", () => {
  const local = { chats: [{ id: "a", updated: 2 }], preferences: { updated: 1, favorites: [] } };
  const merged = mergeHistory(local, { chats: [{ id: "a", updated: 3 }], preferences: { updated: 2, favorites: ["neo"] } });
  assert.equal(merged.chats[0].updated, 3);
  assert.equal(local.chats[0].updated, 2);
  assert.deepEqual(merged.preferences.favorites, ["neo"]);
});
test("uploaded image bytes stay device-local, including retry metadata", () => {
  const message = { content: "hello", image: "data:secret", request: { preview: "data:secret", text: "hello" } };
  const payload = cloudPayload({ chats: [{ messages: [message] }] });
  assert.equal(JSON.stringify(payload).includes("secret"), false);
  assert.equal(message.request.preview, "data:secret");
});
