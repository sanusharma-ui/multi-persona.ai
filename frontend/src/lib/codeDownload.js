const EXT_BY_LANG = {
  python: "py",
  py: "py",
  javascript: "js",
  js: "js",
  jsx: "jsx",
  typescript: "ts",
  ts: "ts",
  tsx: "tsx",
  html: "html",
  htm: "html",
  css: "css",
  scss: "scss",
  json: "json",
  markdown: "md",
  md: "md",
  bash: "sh",
  sh: "sh",
  shell: "sh",
  zsh: "sh",
  powershell: "ps1",
  ps1: "ps1",
  sql: "sql",
  yaml: "yml",
  yml: "yml",
  toml: "toml",
  xml: "xml",
  svg: "svg",
  java: "java",
  kotlin: "kt",
  kt: "kt",
  swift: "swift",
  go: "go",
  golang: "go",
  rust: "rs",
  rs: "rs",
  c: "c",
  cpp: "cpp",
  "c++": "cpp",
  csharp: "cs",
  cs: "cs",
  php: "php",
  ruby: "rb",
  rb: "rb",
  dart: "dart",
  r: "r",
  csv: "csv",
  env: "env",
  ini: "ini",
  txt: "txt",
  text: "txt",
};

const SPECIAL_FILENAMES = new Set(["dockerfile", "makefile", "procfile", "requirements.txt", "package.json"]);

export function parseFenceDescriptor(rawInfo = "") {
  const info = String(rawInfo || "").trim();
  if (!info) return { language: "text", filename: "" };

  // Handle ```python:app.py or ```ts:src/main.ts
  const colonMatch = /^([a-zA-Z0-9_+#.-]+):([^\s]+)$/.exec(info);
  if (colonMatch) {
    return {
      language: colonMatch[1].toLowerCase(),
      filename: sanitizeRelativePath(colonMatch[2]),
    };
  }

  // Handle ```js filename="app.js" or ```python app.py
  const parts = info.split(/\s+/);
  const lang = (parts[0] || "text").toLowerCase();
  const rest = parts.slice(1).join(" ");
  const attrMatch = /(?:file|filename|path)\s*=\s*["']?([^"'\s]+)["']?/i.exec(rest);
  if (attrMatch) {
    return { language: lang, filename: sanitizeRelativePath(attrMatch[1]) };
  }
  if (parts[1] && looksLikeFilename(parts[1])) {
    return { language: lang, filename: sanitizeRelativePath(parts[1]) };
  }
  return { language: lang, filename: "" };
}

function looksLikeFilename(candidate) {
  const s = String(candidate || "").trim().replace(/^["'`]|["'`]$/g, "");
  if (!s || s.length > 140 || /\s/.test(s)) return false;
  if (SPECIAL_FILENAMES.has(s.toLowerCase())) return true;
  return /^(?:[a-zA-Z0-9_.-]+\/)*[a-zA-Z0-9_.-]+\.[a-zA-Z0-9]{1,12}$/.test(s);
}

export function sanitizeRelativePath(rawPath) {
  const cleaned = String(rawPath || "")
    .trim()
    .replace(/\\/g, "/")
    .replace(/^["'`(<[]+|[>"'`)\]:,;]+$/g, "")
    .replace(/^\/+/, "");
  const safeSegments = cleaned
    .split("/")
    .filter((seg) => seg && seg !== "." && seg !== "..")
    .map((seg) => seg.replace(/[^\w.\-+@]/g, "_"));
  return safeSegments.join("/");
}

function filenameFromContext(precedingText, code) {
  const lines = String(precedingText || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(-2)
    .reverse();

  for (const line of lines) {
    const fileLabel = /(?:file|filename|path)\s*[:\-]\s*`?([^`\s]+)`?/i.exec(line);
    if (fileLabel && looksLikeFilename(fileLabel[1])) {
      return sanitizeRelativePath(fileLabel[1]);
    }
    const inlineTicks = /`([^`\s]+)`/.exec(line);
    if (inlineTicks && looksLikeFilename(inlineTicks[1])) {
      return sanitizeRelativePath(inlineTicks[1]);
    }
    const boldOrHeading = /^(?:#{1,6}\s*)?(?:\d+[.)]\s*)?(?:\*\*|__)?([^\s*#`]+)(?:\*\*|__)?:?$/.exec(line);
    if (boldOrHeading && looksLikeFilename(boldOrHeading[1])) {
      return sanitizeRelativePath(boldOrHeading[1]);
    }
  }

  const firstCodeLine = String(code || "").split(/\r?\n/, 1)[0]?.trim() || "";
  const commentMatch = /^(?:\/\/|#|<!--|\/\*)\s*(?:file\s*:\s*)?([^\s*<>]+)\s*(?:-->|\*\/)?$/i.exec(firstCodeLine);
  if (commentMatch && looksLikeFilename(commentMatch[1])) {
    return sanitizeRelativePath(commentMatch[1]);
  }
  return "";
}

function defaultFilenameForLanguage(language) {
  const lower = (language || "text").toLowerCase();
  if (lower === "dockerfile") return "Dockerfile";
  const ext = EXT_BY_LANG[lower] || "txt";
  const base = ext === "html" ? "index" : ext === "css" ? "styles" : ext === "json" ? "data" : "code";
  return `${base}.${ext}`;
}

function makeUniqueFilename(candidate, used) {
  let name = candidate || "code.txt";
  if (!used.has(name.toLowerCase())) {
    used.add(name.toLowerCase());
    return name;
  }
  const slashIdx = name.lastIndexOf("/");
  const dir = slashIdx >= 0 ? name.slice(0, slashIdx + 1) : "";
  const base = slashIdx >= 0 ? name.slice(slashIdx + 1) : name;
  const dotIdx = base.lastIndexOf(".");
  const stem = dotIdx > 0 ? base.slice(0, dotIdx) : base;
  const ext = dotIdx > 0 ? base.slice(dotIdx) : "";

  let counter = 2;
  while (used.has(`${dir}${stem}_${counter}${ext}`.toLowerCase())) {
    counter += 1;
  }
  name = `${dir}${stem}_${counter}${ext}`;
  used.add(name.toLowerCase());
  return name;
}

export function extractCodeFiles(markdownText) {
  const text = String(markdownText || "");
  if (!text.trim()) return [];

  const fenceRegex = /(^|\r?\n)(`{3,}|~{3,})([^\r\n]*)\r?\n([\s\S]*?)(?:\r?\n\2(?=\r?\n|$)|$)/g;
  const files = [];
  const usedNames = new Set();
  let lastEnd = 0;
  let match;

  while ((match = fenceRegex.exec(text)) !== null) {
    const rawInfo = match[3];
    const code = match[4];
    const preceding = text.slice(lastEnd, match.index);
    lastEnd = fenceRegex.lastIndex;

    const { language, filename: fenceFilename } = parseFenceDescriptor(rawInfo);
    const detected = fenceFilename || filenameFromContext(preceding, code) || defaultFilenameForLanguage(language);
    const uniqueName = makeUniqueFilename(detected, usedNames);

    files.push({
      filename: uniqueName,
      language,
      content: code,
    });
  }
  return files;
}

// CRC-32 table for standard ZIP archives
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function dosDateTime(date = new Date()) {
  const year = Math.max(1980, date.getFullYear());
  const dosTime =
    ((date.getHours() & 0x1f) << 11) |
    ((date.getMinutes() & 0x3f) << 5) |
    ((date.getSeconds() >> 1) & 0x1f);
  const dosDate =
    (((year - 1980) & 0x7f) << 9) |
    (((date.getMonth() + 1) & 0x0f) << 5) |
    (date.getDate() & 0x1f);
  return { dosTime, dosDate };
}

export function createZipBytes(files) {
  const encoder = new TextEncoder();
  const { dosTime, dosDate } = dosDateTime();
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = encoder.encode(sanitizeRelativePath(file.filename) || "code.txt");
    const dataBytes = encoder.encode(String(file.content ?? ""));
    const sum = crc32(dataBytes);

    // Local File Header (30 bytes + filename)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);          // version needed
    lv.setUint16(6, 0x0800, true);      // UTF-8 filename flag
    lv.setUint16(8, 0, true);           // STORE (no compression)
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, sum, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, dataBytes);

    // Central Directory Header (46 bytes + filename)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, sum, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + dataBytes.length;
  }

  const centralSize = centralParts.reduce((s, part) => s + part.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalLength = offset + centralSize + eocd.length;
  const archive = new Uint8Array(totalLength);
  let cursor = 0;
  for (const part of [...localParts, ...centralParts, eocd]) {
    archive.set(part, cursor);
    cursor += part.length;
  }
  return archive;
}

export function createZipBlob(files) {
  return new Blob([createZipBytes(files)], { type: "application/zip" });
}

function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadCodeFile(file) {
  const name = (file?.filename || "code.txt").split("/").pop() || "code.txt";
  const blob = new Blob([String(file?.content ?? "")], { type: "text/plain;charset=utf-8" });
  triggerBlobDownload(blob, name);
}

export function downloadCodeZip(files, zipName = "shifts-code-pack.zip") {
  if (!Array.isArray(files) || !files.length) return;
  const blob = createZipBlob(files);
  triggerBlobDownload(blob, zipName);
}
