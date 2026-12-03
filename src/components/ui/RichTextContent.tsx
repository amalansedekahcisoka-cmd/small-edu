'use client';

import React from 'react';

/**
 * Parses inline formatting:
 * - Image URL: ![alt](https://...)
 * - Markdown Link: [teks](https://...)
 * - Bare URL: https://... or http://...
 * - Bold: **teks**, <b>teks</b>, <strong>teks</strong>
 * - Italic: *teks*, _teks_, <i>teks</i>, <em>teks</em>
 * - Underline: <u>teks</u>, __teks__
 * - Inline Code: `teks`
 */
export function renderFormattedInline(text: string): React.ReactNode {
  if (!text) return null;

  const regex = /(!\[[^\]]*?\]\(https?:\/\/[^\s)]+\)|\[[^\]]+?\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s<>()]+|<\/?b>|<\/?strong>|\*\*[^*]+?\*\*|<b>[\s\S]*?<\/b>|<strong>[\s\S]*?<\/strong>|<u>[\s\S]*?<\/u>|__[^_]+?__|<i>[\s\S]*?<\/i>|<em>[\s\S]*?<\/em>|\*[^*\n]+?\*|_[^_\n]+?_|`[^`]+?`)/g;

  const parts = text.split(regex);
  return parts.map((part, index) => {
    if (!part) return null;

    // Image via URL: ![alt](https://...)
    const imgMatch = part.match(/^!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)$/);
    if (imgMatch) {
      return (
        <span key={index} className="block my-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={imgMatch[2]}
            alt={imgMatch[1] || 'Gambar Materi'}
            className="max-w-full h-auto neo-border-sm mx-auto"
          />
          {imgMatch[1] && (
            <span className="block text-center text-xs font-mono text-zinc-500 mt-1">
              {imgMatch[1]}
            </span>
          )}
        </span>
      );
    }

    // Markdown Link: [label](https://...)
    const mdLinkMatch = part.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
    if (mdLinkMatch) {
      return (
        <a
          key={index}
          href={mdLinkMatch[2]}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-bold text-[#008080] underline decoration-2 underline-offset-2 hover:text-[#005959] break-all"
        >
          <span>{mdLinkMatch[1]}</span>
          <span className="text-xs no-underline">↗</span>
        </a>
      );
    }

    // Bare URL: https://... or http://...
    if (/^https?:\/\/[^\s<>()]+$/.test(part)) {
      return (
        <a
          key={index}
          href={part}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-bold text-[#008080] underline decoration-2 underline-offset-2 hover:text-[#005959] break-all"
        >
          <span>{part}</span>
          <span className="text-xs no-underline">↗</span>
        </a>
      );
    }

    // Bold: **text** or <b>text</b> or <strong>text</strong>
    if (part.startsWith('**') && part.endsWith('**') && part.length >= 4) {
      return <strong key={index} className="font-black text-black">{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('<b>') && part.endsWith('</b>')) {
      return <strong key={index} className="font-black text-black">{part.slice(3, -4)}</strong>;
    }
    if (part.startsWith('<strong>') && part.endsWith('</strong>')) {
      return <strong key={index} className="font-black text-black">{part.slice(8, -9)}</strong>;
    }

    // Underline: <u>text</u> or __text__
    if (part.startsWith('<u>') && part.endsWith('</u>')) {
      return <u key={index} className="underline decoration-2 underline-offset-2">{part.slice(3, -4)}</u>;
    }
    if (part.startsWith('__') && part.endsWith('__') && part.length >= 4) {
      return <u key={index} className="underline decoration-2 underline-offset-2">{part.slice(2, -2)}</u>;
    }

    // Italic: *text* or _text_ or <i>text</i> or <em>text</em>
    if (part.startsWith('<i>') && part.endsWith('</i>')) {
      return <em key={index} className="italic text-zinc-800">{part.slice(3, -4)}</em>;
    }
    if (part.startsWith('<em>') && part.endsWith('</em>')) {
      return <em key={index} className="italic text-zinc-800">{part.slice(4, -5)}</em>;
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length >= 2) {
      return <em key={index} className="italic text-zinc-800">{part.slice(1, -1)}</em>;
    }
    if (part.startsWith('_') && part.endsWith('_') && part.length >= 2) {
      return <em key={index} className="italic text-zinc-800">{part.slice(1, -1)}</em>;
    }

    // Code: `code`
    if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
      return (
        <code key={index} className="bg-zinc-200 text-pink-700 px-1 py-0.5 rounded font-mono text-xs">
          {part.slice(1, -1)}
        </code>
      );
    }

    return part;
  });
}

interface RichTextContentProps {
  content?: string;
  className?: string;
  defaultText?: string;
}

export const RichTextContent: React.FC<RichTextContentProps> = ({
  content,
  className = '',
  defaultText = 'Belum ada konten materi.',
}) => {
  const normalized = (content || defaultText).replace(/\r\n/g, '\n').trim();

  // Split into paragraph blocks by double newline or multiple empty lines
  const blocks = normalized.split(/\n\s*\n/);

  return (
    <div className={`space-y-4 font-sans text-sm sm:text-base leading-relaxed ${className}`}>
      {blocks.map((block, index) => {
        const trimmed = block.trim();
        if (!trimmed) return null;

        // Heading 1 (# ...)
        if (trimmed.startsWith('# ')) {
          return (
            <h1
              key={index}
              className="text-xl sm:text-2xl font-black border-b-2 border-black pb-2 text-black mt-2"
            >
              {renderFormattedInline(trimmed.replace(/^#\s+/, ''))}
            </h1>
          );
        }

        // Heading 2 (## ...)
        if (trimmed.startsWith('## ')) {
          return (
            <h2
              key={index}
              className="text-lg sm:text-xl font-black text-black mt-2"
            >
              {renderFormattedInline(trimmed.replace(/^##\s+/, ''))}
            </h2>
          );
        }

        // Heading 3 (### ...)
        if (trimmed.startsWith('### ')) {
          return (
            <h3
              key={index}
              className="text-base sm:text-lg font-bold bg-[#dfdbd2] px-2.5 py-1 border-l-4 border-black inline-block text-black mt-1"
            >
              {renderFormattedInline(trimmed.replace(/^###\s+/, ''))}
            </h3>
          );
        }

        // List block (* item, - item, • item)
        const lines = trimmed.split('\n');
        const isList = lines.length > 0 && lines.every((line) => /^[\*\-•]\s/.test(line.trim()));
        if (isList) {
          return (
            <ul key={index} className="list-disc list-inside space-y-1.5 bg-[#f9f8f4] p-3.5 neo-border-sm">
              {lines.map((item, i) => (
                <li key={i} className="text-sm text-zinc-900 leading-normal">
                  {renderFormattedInline(item.trim().replace(/^[\*\-•]\s+/, ''))}
                </li>
              ))}
            </ul>
          );
        }

        // Standard paragraph: retains internal single newlines with whitespace-pre-line
        return (
          <p
            key={index}
            className="text-justify text-zinc-900 whitespace-pre-line leading-relaxed"
          >
            {renderFormattedInline(trimmed)}
          </p>
        );
      })}
    </div>
  );
};

