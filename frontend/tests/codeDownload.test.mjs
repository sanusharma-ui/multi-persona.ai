import test from "node:test";
import assert from "node:assert/strict";
import { createZipBytes, extractCodeFiles, parseFenceDescriptor, sanitizeRelativePath } from "../src/lib/codeDownload.js";

test("parseFenceDescriptor handles colon filenames and attributes", () => {
  assert.deepEqual(parseFenceDescriptor("python:backend/app.py"), {
    language: "python",
    filename: "backend/app.py",
  });
  assert.deepEqual(parseFenceDescriptor('js filename="src/index.js"'), {
    language: "js",
    filename: "src/index.js",
  });
  assert.deepEqual(parseFenceDescriptor("typescript"), {
    language: "typescript",
    filename: "",
  });
});

test("sanitizeRelativePath strips traversal segments", () => {
  assert.equal(sanitizeRelativePath("../../etc/passwd"), "etc/passwd");
  assert.equal(sanitizeRelativePath("src\\App.jsx"), "src/App.jsx");
});

test("extractCodeFiles detects filenames from fences, labels, and comments", () => {
  const md = [
    "File: `backend/main.py`",
    "```python",
    "print('hello')",
    "```",
    "",
    "```html:public/index.html",
    "<h1>Hi</h1>",
    "```",
    "",
    "```javascript",
    "// utils/math.js",
    "export const add = (a, b) => a + b;",
    "```",
    "",
    "```python",
    "x = 1",
    "```",
  ].join("\n");

  const files = extractCodeFiles(md);
  assert.deepEqual(
    files.map((f) => f.filename),
    ["backend/main.py", "public/index.html", "utils/math.js", "code.py"],
  );
  assert.equal(files[0].content, "print('hello')");
});

test("extractCodeFiles deduplicates repeated filenames", () => {
  const md = "```python\na = 1\n```\n\n```python\nb = 2\n```";
  const files = extractCodeFiles(md);
  assert.deepEqual(files.map((f) => f.filename), ["code.py", "code_2.py"]);
});

test("createZipBytes produces valid ZIP headers and EOCD record", () => {
  const files = [
    { filename: "app.py", content: "print('hi')" },
    { filename: "src/index.js", content: "console.log(1);" },
  ];
  const bytes = createZipBytes(files);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  // Local file header signature PK\x03\x04
  assert.equal(view.getUint32(0, true), 0x04034b50);
  // End of central directory signature PK\x05\x06 at tail
  const eocdOffset = bytes.length - 22;
  assert.equal(view.getUint32(eocdOffset, true), 0x06054b50);
  // Entry count = 2
  assert.equal(view.getUint16(eocdOffset + 8, true), 2);
  assert.equal(view.getUint16(eocdOffset + 10, true), 2);
  // Contains filenames and contents
  const ascii = new TextDecoder().decode(bytes);
  assert.ok(ascii.includes("app.py"));
  assert.ok(ascii.includes("src/index.js"));
  assert.ok(ascii.includes("print('hi')"));
  assert.ok(ascii.includes("console.log(1);"));
});
