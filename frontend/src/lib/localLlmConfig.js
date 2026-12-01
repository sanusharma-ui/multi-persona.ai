import { readPreference, writePreference } from "./preferences.js";

const STORAGE_KEY = "shifts-local-llm-v1";

export const DEFAULT_LOCAL_LLM_CONFIG = {
  enabled: false,
  baseUrl: "",
  model: "",
  apiKey: "",
};

export function readLocalLlmConfig() {
  const raw = readPreference(STORAGE_KEY, "");
  if (!raw) return { ...DEFAULT_LOCAL_LLM_CONFIG };
  try {
    const parsed = JSON.parse(raw);
    return {
      enabled: Boolean(parsed?.enabled),
      baseUrl: typeof parsed?.baseUrl === "string" ? parsed.baseUrl : "",
      model: typeof parsed?.model === "string" ? parsed.model : "",
      apiKey: typeof parsed?.apiKey === "string" ? parsed.apiKey : "",
    };
  } catch {
    return { ...DEFAULT_LOCAL_LLM_CONFIG };
  }
}

export function writeLocalLlmConfig(config) {
  const normalized = {
    enabled: Boolean(config?.enabled),
    baseUrl: String(config?.baseUrl || "").trim(),
    model: String(config?.model || "").trim(),
    apiKey: String(config?.apiKey || "").trim(),
  };
  writePreference(STORAGE_KEY, JSON.stringify(normalized));
  return normalized;
}

export function localLlmHeaders(config) {
  const url = String(config?.baseUrl || "").trim();
  if (!config?.enabled || !url) return {};
  const headers = { "x-local-llm-url": url };
  const model = String(config?.model || "").trim();
  const apiKey = String(config?.apiKey || "").trim();
  if (model) headers["x-local-llm-model"] = model;
  if (apiKey) headers["x-local-llm-key"] = apiKey;
  return headers;
}
