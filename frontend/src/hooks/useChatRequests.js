import { useEffect, useRef, useState } from "react";
import { newId } from "./useConversations";
import { revealResponse } from "../lib/revealResponse";
import { readSseStream } from "../lib/sseStream";
import { getAccessToken, supabase } from "../lib/auth";
import { assistantContext } from "../lib/assistantContext";
import { localLlmHeaders } from "../lib/localLlmConfig";

export default function useChatRequests({ history, backendUrl, userId, language, localLlmConfig }) {
  const [loading, setLoading] = useState(false);
  const activeRequest = useRef(null);
  const stop = () => {
    activeRequest.current?.abort();
    activeRequest.current = null;
    setLoading(false);
    history.setMessages((prev) => prev.map((m) => m.pending || m.isTyping
      ? { ...m, pending: false, isTyping: false, stopped: true, failed: true,
          content: m.isTyping && m.content ? m.content : "Response stopped. You can retry." } : m));
  };
  useEffect(() => () => {
    activeRequest.current?.abort();
    activeRequest.current = null;
  }, []);

  const send = async ({ text, preview = null, members, retryId = null }) => {
    if (activeRequest.current) return;
    const controller = new AbortController();
    activeRequest.current = controller;
    const context = history.active.context;
    const isAssistant = history.active.mode === "assistant";
    if (members.some((member) => (member === "assistant") !== isAssistant)) {
      activeRequest.current = null;
      return;
    }
    const localLlmEnabled = Boolean(localLlmConfig?.enabled && localLlmConfig?.baseUrl);
    const transcript = isAssistant ? assistantContext(history.messages, retryId, { unlimited: localLlmEnabled }) : undefined;
    const timestamp = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const council = members.length > 1 || history.messages.find((m) => m.id === retryId)?.council;
    const replies = members.map((persona) => ({
      id: retryId || newId(), role: "assistant", persona, council, pending: true,
      content: "Thinking…", timestamp, request: { text, preview, members: [persona] },
    }));
    history.setMessages((prev) => retryId
      ? prev.map((m) => m.id === retryId ? replies[0] : m)
      : [...prev, { id: newId(), role: "user", content: text || "Sent an image.", image: preview, timestamp }, ...replies]);
    setLoading(true);
    try {
      await Promise.allSettled(replies.map(async (reply) => {
        const memberController = new AbortController();
        const cancelMember = () => memberController.abort();
        controller.signal.addEventListener("abort", cancelMember, { once: true });
        if (controller.signal.aborted) cancelMember();
        const timer = localLlmEnabled ? null : setTimeout(cancelMember, 120000);
        try {
          const token = await getAccessToken(userId);
          if (activeRequest.current !== controller) return;
          const headers = {
            Authorization: `Bearer ${token}`,
            "x-conversation-id": context,
            ...localLlmHeaders(localLlmConfig),
          };
          let body;
          let path;
          if (preview) {
            const blob = await (await fetch(preview)).blob();
            body = new FormData();
            body.append("file", blob, "image");
            body.append("message", text);
            body.append("language", language);
            if (isAssistant) body.append("history", JSON.stringify(transcript));
            path = isAssistant ? "/assistant/image/stream" : "/chat/image/stream?mode=" + encodeURIComponent(reply.persona);
          } else {
            headers["Content-Type"] = "application/json";
            body = JSON.stringify({ message: text, language, ...(isAssistant ? { history: transcript } : {}) });
            path = isAssistant ? "/assistant/chat/stream" : "/chat/stream?mode=" + encodeURIComponent(reply.persona);
          }
          headers["Accept"] = "text/event-stream, application/json";
          const response = await fetch(backendUrl + path, { method: "POST", headers, body, signal: memberController.signal });
          if (activeRequest.current !== controller) return;
          if (response.status === 401) {
            clearTimeout(timer);
            // A revoked session must return to login, including sessions in other tabs.
            await supabase.auth.signOut({ scope: "local" });
            throw new Error("Your session has expired. Please sign in again.");
          }
          if (!response.ok) {
            clearTimeout(timer);
            const errData = await response.json().catch(() => ({}));
            throw new Error(typeof errData.detail === "string" ? errData.detail : "Request failed (" + response.status + "). Please retry.");
          }

          const contentType = response.headers.get("content-type") || "";
          let finalContent = "";
          if (contentType.includes("text/event-stream")) {
            const toolLabels = {
              web_search: "Searching the web…",
              fetch_webpage: "Reading webpage…",
              calculate: "Calculating…",
              get_current_datetime: "Checking date & time…",
            };
            finalContent = await readSseStream(response, {
              signal: memberController.signal,
              onTool: (event) => {
                if (activeRequest.current !== controller) return;
                const label = toolLabels[event.name] || `Using ${event.name || "tool"}…`;
                history.setMessages((prev) => prev.map((m) => m.id === reply.id && m.pending
                  ? { ...m, content: label } : m), { persist: false });
              },
              onDelta: (_delta, accumulated) => {
                if (activeRequest.current !== controller) return;
                history.setMessages((prev) => prev.map((m) => m.id === reply.id
                  ? { ...m, pending: false, isTyping: true, failed: false, content: accumulated } : m), { persist: false });
              },
            });
            clearTimeout(timer);
          } else {
            const data = await response.json().catch(() => ({}));
            clearTimeout(timer);
            if (!data.reply) throw new Error("No response received. Please retry.");
            finalContent = String(data.reply);
            if (!isAssistant) await revealResponse(finalContent, memberController.signal, (content) => {
              if (activeRequest.current !== controller) return;
              history.setMessages((prev) => prev.map((m) => m.id === reply.id
                ? { ...m, pending: false, isTyping: true, failed: false, content } : m), { persist: false });
            });
          }

          if (activeRequest.current !== controller) return;
          if (memberController.signal.aborted) throw new DOMException("Response timed out", "AbortError");
          history.setMessages((prev) => prev.map((m) => m.id === reply.id
            ? { ...m, pending: false, isTyping: false, failed: false, content: finalContent } : m));
        } catch (error) {
          if (activeRequest.current !== controller) return;
          const content = error.name === "AbortError"
            ? "The response took too long. Please retry."
            : error.message === "Failed to fetch" ? "Connection failed. Check your connection and retry." : error.message;
          history.setMessages((prev) => prev.map((m) => m.id === reply.id
            ? { ...m, pending: false, isTyping: false, failed: true, content } : m));
        } finally {
          clearTimeout(timer);
          controller.signal.removeEventListener("abort", cancelMember);
        }
      }));
    } finally {
      if (activeRequest.current === controller) {
        activeRequest.current = null;
        setLoading(false);
      }
    }
  };
  return { loading, send, stop };
}
