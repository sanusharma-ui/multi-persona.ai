// Tombstones prevent an offline device from restoring deleted conversations.
export function mergeHistory(local, remote) {
  const deleted = { ...local.deleted };
  for (const [id, stamp] of Object.entries(remote.deleted || {})) deleted[id] = Math.max(deleted[id] || 0, stamp);
  const chats = new Map((local.chats || []).map((chat) => [chat.id, chat]));
  for (const chat of remote.chats || []) {
    if (!chats.has(chat.id) || chat.updated > chats.get(chat.id).updated) chats.set(chat.id, chat);
  }
  for (const id of Object.keys(deleted)) chats.delete(id);
  const preferences = (remote.preferences?.updated || 0) > (local.preferences?.updated || 0)
    ? remote.preferences : local.preferences;
  return { ...local, chats: [...chats.values()], deleted, preferences };
}

export function cloudPayload(store) {
  return {
    chats: store.chats.map((chat) => ({ ...chat, messages: chat.messages.map((message) => {
      // Uploaded image bytes and local object URLs must remain device-local.
      const { imagePreview: _preview, image: _image, ...safe } = message;
      if (safe.request) {
        const { preview: _requestPreview, ...request } = safe.request;
        safe.request = request;
      }
      return safe;
    }) })),
    deleted: store.deleted || {}, preferences: store.preferences || {},
  };
}
