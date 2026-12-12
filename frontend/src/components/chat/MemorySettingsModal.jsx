import { useCallback, useEffect, useRef, useState } from "react";
import { getAccessToken } from "../../lib/auth";

export default function MemorySettingsModal({ backendUrl, userId, conversationId, persona, onClose }) {
  const dialog = useRef(null);
  const [profile, setProfile] = useState({ name: "", interests: "", notes: "" });
  const [turns, setTurns] = useState(0);
  const [status, setStatus] = useState("Loading memory...");
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const url = `${backendUrl}/memory/persona/${encodeURIComponent(persona)}`;
  const request = useCallback(async (method, body) => {
    const token = await getAccessToken(userId);
    const response = await fetch(url, {
      method,
      headers: { Authorization: `Bearer ${token}`, "X-Conversation-ID": conversationId, ...(body ? { "Content-Type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (!response.ok) throw new Error("Memory could not be updated. Please try again.");
    return response.json();
  }, [url, userId, conversationId]);
  useEffect(() => {
    if (!dialog.current.open) dialog.current.showModal();
    let cancelled = false;
    request("GET").then((data) => {
      if (cancelled) return;
      setProfile({ name: data.profile.name || "", interests: (data.profile.interests || []).join(", "), notes: JSON.stringify(data.profile.notes || {}, null, 2) });
      setTurns(data.remembered_turns || 0);
      setLoaded(true);
      setStatus("");
    }).catch(() => { if (!cancelled) setStatus("Could not load memory. Please reopen and try again."); });
    return () => { cancelled = true; };
  }, [request]);
  const save = async () => {
    if (!loaded) return;
    let notes;
    try { notes = JSON.parse(profile.notes || "{}"); }
    catch { setStatus("Notes must be valid JSON, for example {\"goal\": \"learn\"}."); return; }
    if (!notes || Array.isArray(notes) || typeof notes !== "object" || Object.values(notes).some((value) => typeof value !== "string")) {
      setStatus("Notes must be an object with text values."); return;
    }
    setBusy(true);
    try {
      await request("PUT", { name: profile.name.trim() || null, interests: profile.interests.split(",").map((value) => value.trim()).filter(Boolean), notes });
      setStatus("Memory saved.");
    } catch (error) { setStatus(error.message); }
    finally { setBusy(false); }
  };
  const clear = async () => {
    if (!loaded) return;
    if (!window.confirm(`Forget this conversation's ${persona} memory? This cannot be undone.`)) return;
    setBusy(true);
    try {
      await request("DELETE");
      setProfile({ name: "", interests: "", notes: "{}" });
      setTurns(0);
      setStatus("Memory forgotten.");
    } catch (error) { setStatus(error.message); }
    finally { setBusy(false); }
  };
  return <dialog ref={dialog} className="local-llm-dialog" aria-labelledby="memory-title" onCancel={onClose}>
    <h2 id="memory-title">{persona} memory</h2>
    <p>This companion remembers these details in the current conversation. Chat history is managed separately in History.</p>
    <p>{turns} remembered turns</p>
    <label>Name <input value={profile.name} maxLength={100} onChange={(event) => setProfile({ ...profile, name: event.target.value })} /></label>
    <label>Interests, separated by commas <input value={profile.interests} maxLength={500} onChange={(event) => setProfile({ ...profile, interests: event.target.value })} /></label>
    <label>Notes as JSON <textarea value={profile.notes} rows={5} maxLength={4000} onChange={(event) => setProfile({ ...profile, notes: event.target.value })} /></label>
    <p role="status">{status}</p>
    <div className="memory-actions"><button disabled={busy || !loaded} onClick={save}>Save memory</button><button disabled={busy || !loaded} onClick={clear}>Forget memory</button><button onClick={onClose}>Close</button></div>
  </dialog>;
}
