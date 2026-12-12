"use client";

import { memo, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import hljs from "highlight.js/lib/common";
import { Check, Copy } from "lucide-react";

function CodeBlock({ className, children }: { className?: string; children?: React.ReactNode }) {
  const [copied, setCopied] = useState(false);
  const code = String(children ?? "").replace(/\n$/, "");
  const lang = (className ?? "").replace("language-", "");

  let html = "";
  try {
    html = lang
      ? hljs.highlight(code, { language: lang, ignoreIllegals: true }).value
      : hljs.highlightAuto(code).value;
  } catch {
    html = code.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);
  }

  return (
    <div className="group relative my-3 border border-seam bg-[#0c0e10]">
      <div className="flex h-7 items-center justify-between border-b border-seam bg-[#111417] px-2.5">
        <span className="silk text-ink3">{lang || "text"}</span>
        <button
          onClick={() => {
            navigator.clipboard?.writeText(code);
            setCopied(true);
            setTimeout(() => setCopied(false), 1400);
          }}
          className="t inline-flex items-center gap-1 text-[10px] text-ink3 hover:text-amber"
        >
          {copied ? <Check size={11} /> : <Copy size={11} />}
          {copied ? "СКОПИРОВАНО" : "КОПИРОВАТЬ"}
        </button>
      </div>
      <pre className="overflow-x-auto p-3 text-[12px] leading-[1.6]">
        <code
          className="font-mono text-ink"
          dangerouslySetInnerHTML={{ __html: html }}
        />
      </pre>
    </div>
  );
}

function MarkdownBody({ text }: { text: string }) {
  return (
    <div className="md text-[14.5px] leading-[1.68] text-ink">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: (p) => <h3 className="mt-4 mb-2 font-display text-[16px] font-semibold text-ink first:mt-0" {...p} />,
          h2: (p) => <h3 className="mt-4 mb-2 font-display text-[15px] font-semibold text-ink first:mt-0" {...p} />,
          h3: (p) => <h4 className="mt-3.5 mb-1.5 font-display text-[13.5px] font-semibold text-ink first:mt-0" {...p} />,
          p: (p) => <p className="my-2 first:mt-0 last:mb-0" {...p} />,
          ul: (p) => <ul className="my-2 list-disc space-y-1 pl-5 marker:text-amberdk" {...p} />,
          ol: (p) => <ol className="my-2 list-decimal space-y-1 pl-5 marker:font-mono marker:text-amberdk" {...p} />,
          li: (p) => <li className="pl-0.5" {...p} />,
          strong: (p) => <strong className="font-semibold text-white" {...p} />,
          em: (p) => <em className="italic text-amberlt" {...p} />,
          a: (p) => (
            <a
              className="text-amber underline decoration-amberdk/50 underline-offset-2 hover:decoration-amber"
              target="_blank"
              rel="noreferrer"
              {...p}
            />
          ),
          blockquote: (p) => (
            <blockquote
              className="my-3 border-l-2 border-amberdk bg-amberdk/6 px-3 py-1.5 text-[13.5px] text-ink2"
              {...p}
            />
          ),
          hr: () => <hr className="my-4 border-seam" />,
          table: (p) => (
            <div className="my-3 overflow-x-auto border border-seam">
              <table className="w-full border-collapse text-[12.5px]" {...p} />
            </div>
          ),
          th: (p) => (
            <th
              className="silk border-b border-seam bg-[#131619] px-2.5 py-1.5 text-left text-ink3"
              {...p}
            />
          ),
          td: (p) => <td className="border-b border-seam/60 px-2.5 py-1.5" {...p} />,
          code: ({ className, children, ...rest }) => {
            const isBlock = /language-/.test(className ?? "");
            if (isBlock) return <CodeBlock className={className}>{children}</CodeBlock>;
            return (
              <code
                className="border border-seam bg-[#0d0f11] px-1 py-px font-mono text-[12.5px] text-amberlt"
                {...rest}
              >
                {children}
              </code>
            );
          },
          pre: ({ children }) => <>{children}</>,
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
}

export const Markdown = memo(MarkdownBody);
