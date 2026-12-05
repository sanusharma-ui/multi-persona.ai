import React, { useState, useCallback } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import { oneDark } from "react-syntax-highlighter/dist/cjs/styles/prism";
import { downloadCodeFile, parseFenceDescriptor } from "../../lib/codeDownload";

function CodeBlock({ language, filename = "", code }) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);

  const handleCopy = useCallback(() => {
    if (!navigator.clipboard) { setCopyError(true); return; }
    navigator.clipboard.writeText(code).then(() => {
      setCopyError(false);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }).catch(() => setCopyError(true));
  }, [code]);

  const handleDownload = useCallback(() => {
    const extMap = { python: "py", javascript: "js", typescript: "ts", html: "html", css: "css", json: "json", bash: "sh", sql: "sql", markdown: "md" };
    const fallbackName = `code.${extMap[language] || (language && language !== "text" ? language : "txt")}`;
    downloadCodeFile({ filename: filename || fallbackName, content: code });
  }, [code, filename, language]);

  return (
    <div className="code-block">
      <div className="code-header">
        <div className="code-header-left">
          <div className="code-dots" aria-hidden="true">
            <span className="dot dot-red" />
            <span className="dot dot-yellow" />
            <span className="dot dot-green" />
          </div>
          <span className="code-lang">
            <span className="code-lang-dot" />
            {filename ? filename : language.toUpperCase()}
          </span>
        </div>

        <div className="code-header-actions">
          <button
            type="button"
            className="copy-btn"
            onClick={handleDownload}
            title={`Download ${filename || language}`}
            aria-label="Download code file"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
            <span>Download</span>
          </button>

          <button
            className={`copy-btn ${copied ? "copied" : ""}`}
            onClick={handleCopy}
            title="Copy code"
            aria-label="Copy code snippet"
          >
          {copied ? (
            <>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
              <span>Copied!</span>
            </>
          ) : (
            <>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
              <span>Copy</span>
            </>
          )}
        </button>
        </div>
      </div>

      {copyError && <p className="code-copy-error" role="status">Copy unavailable. Select the code to copy manually.</p>}

      <SyntaxHighlighter
        language={language}
        style={oneDark}
        customStyle={{
          margin: 0,
          borderRadius: "0 0 12px 12px",
          fontSize: "0.86rem",
          lineHeight: "1.65",
          padding: "16px 18px",
          background: "#12141c",
        }}
        showLineNumbers={false}
      >
        {code}
      </SyntaxHighlighter>
    </div>
  );
}

export default function MarkdownMessage({ message }) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      components={{
        pre({ children }) {
          const child = React.Children.toArray(children)[0];
          if (!React.isValidElement(child)) return <pre>{children}</pre>;
          const match = /language-([^\s]+)/.exec(child.props.className || "");
          const { language, filename } = parseFenceDescriptor(match?.[1] || "text");
          return <CodeBlock language={language} filename={filename} code={String(child.props.children).replace(/\n$/, "")} />;
        },
        code: ({ children, className }) => <code className={className || "inline-code"}>{children}</code>,
      }}
    >
      {message}
    </ReactMarkdown>
  );
}
