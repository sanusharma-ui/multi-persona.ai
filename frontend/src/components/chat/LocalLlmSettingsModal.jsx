import { useEffect, useRef, useState } from "react";
import { getAccessToken } from "../../lib/auth";

export default function LocalLlmSettingsModal({
  config,
  backendUrl,
  userId,
  onSave,
  onClose,
}) {
  const dialogRef = useRef(null);
  const [enabled, setEnabled] = useState(Boolean(config?.enabled));
  const [baseUrl, setBaseUrl] = useState(config?.baseUrl || "");
  const [model, setModel] = useState(config?.model || "");
  const [apiKey, setApiKey] = useState(config?.apiKey || "");
  const [maxTokens, setMaxTokens] = useState(config?.maxTokens || "");
  const [temperature, setTemperature] = useState(config?.temperature || "");
  const [testing, setTesting] = useState(false);
  const [status, setStatus] = useState(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const handleTest = async () => {
    const trimmed = baseUrl.trim();
    if (!trimmed) {
      setStatus({ ok: false, text: "Enter your Ngrok or local LLM URL first." });
      return;
    }
    setTesting(true);
    setStatus(null);
    try {
      const token = await getAccessToken(userId);
      const res = await fetch(`${backendUrl}/local-llm/test`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ base_url: trimmed, model: model.trim(), api_key: apiKey.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setStatus({ ok: false, text: data.detail || "Could not connect to this endpoint." });
        return;
      }
      const models = Array.isArray(data.models) ? data.models : [];
      if (!model.trim() && models.length) {
        setModel(models[0]);
      }
      setStatus({
        ok: true,
        text: models.length
          ? `Connected! Found ${models.length} model(s).`
          : "Connected! Endpoint is reachable.",
        models,
      });
    } catch (err) {
      setStatus({ ok: false, text: err.message || "Connection test failed." });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = (e) => {
    e.preventDefault();
    if (enabled && !baseUrl.trim()) {
      setStatus({ ok: false, text: "Enter a URL before enabling Local LLM." });
      return;
    }
    onSave({
      enabled,
      baseUrl: baseUrl.trim(),
      model: model.trim(),
      apiKey: apiKey.trim(),
      maxTokens: maxTokens.trim(),
      temperature: temperature.trim(),
    });
    onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      className="local-llm-dialog"
      aria-labelledby="local-llm-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <form onSubmit={handleSave}>
        <div className="local-llm-header">
          <div>
            <h2 id="local-llm-title">Local / Colab LLM Channel</h2>
            <p className="local-llm-subtitle">
              Route Chatbot, Personas, Council, Streaming & Tools through your Google Colab (Ngrok) or local OpenAI-compatible server with no input, token, or timeout limits.
            </p>
          </div>
        </div>

        <div className="local-llm-toggle-row">
          <div>
            <div className="local-llm-toggle-title">
              {enabled ? "Local LLM Active" : "Cloud APIs Active (Groq / Gemini)"}
            </div>
            <div className="local-llm-toggle-desc">
              {enabled
                ? "Requests route to your custom URL below."
                : "Enable to shift traffic to your Colab / Ngrok URL."}
            </div>
          </div>
          <label className="local-llm-switch" aria-label="Enable Local LLM">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
            />
            <span className="local-llm-slider" />
          </label>
        </div>

        <div className="local-llm-field">
          <label htmlFor="local-llm-url">Ngrok / Endpoint Base URL</label>
          <input
            id="local-llm-url"
            type="url"
            placeholder="https://xxxx-xx-xx.ngrok-free.app"
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
          />
        </div>

        <div className="local-llm-field">
          <label htmlFor="local-llm-model">Model Name (optional — auto-detects if blank)</label>
          <input
            id="local-llm-model"
            type="text"
            placeholder="e.g. qwen2.5:7b or meta-llama/Llama-3.1-8B-Instruct"
            value={model}
            onChange={(e) => setModel(e.target.value)}
          />
        </div>

        <div className="local-llm-field">
          <label htmlFor="local-llm-key">API Key (optional)</label>
          <input
            id="local-llm-key"
            type="password"
            placeholder="Leave blank if your endpoint has no auth"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
          />
        </div>

        <div className="local-llm-field">
          <label htmlFor="local-llm-max-tokens">Max Output Tokens (optional — set 16384 if Colab cuts off code)</label>
          <input
            id="local-llm-max-tokens"
            type="number"
            min="256"
            placeholder="Blank = server default (or pick 16384 / 32768)"
            value={maxTokens}
            onChange={(e) => setMaxTokens(e.target.value)}
          />
          <div className="local-llm-models" style={{ marginTop: "6px" }}>
            {[["", "Auto"], ["8192", "8192"], ["16384", "16384"], ["32768", "32768"]].map(([val, label]) => (
              <button
                key={label}
                type="button"
                className="local-llm-model-chip"
                onClick={() => setMaxTokens(val)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="local-llm-field">
          <label htmlFor="local-llm-temp">Temperature (optional — auto uses 0.4 for sharp coding)</label>
          <input
            id="local-llm-temp"
            type="number"
            step="0.1"
            min="0"
            max="2"
            placeholder="Blank = Auto (0.4 code / 0.65 chat)"
            value={temperature}
            onChange={(e) => setTemperature(e.target.value)}
          />
        </div>

        {status && (
          <div className={`local-llm-status ${status.ok ? "is-ok" : "is-err"}`} role="status">
            <div>{status.text}</div>
            {status.models?.length > 0 && (
              <div className="local-llm-models">
                {status.models.map((m) => (
                  <button
                    key={m}
                    type="button"
                    className="local-llm-model-chip"
                    onClick={() => setModel(m)}
                  >
                    {m}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="local-llm-actions">
          <button
            type="button"
            className="local-llm-btn"
            onClick={handleTest}
            disabled={testing}
          >
            {testing ? "Testing…" : "Test Connection"}
          </button>
          <div className="local-llm-actions-right">
            <button type="button" className="local-llm-btn" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="local-llm-btn primary">
              Save
            </button>
          </div>
        </div>
      </form>
    </dialog>
  );
}
