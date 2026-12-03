'use client';

import React from 'react';
import { Bold, Italic, Underline, Heading1, Heading3, List, CornerDownLeft, Link as LinkIcon, Image as ImageIcon, Maximize2, Minimize2 } from 'lucide-react';

interface RichTextToolbarProps {
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  value: string;
  onChange: (val: string) => void;
  onToggleFullScreen?: () => void;
  isFullScreen?: boolean;
}

export const RichTextToolbar: React.FC<RichTextToolbarProps> = ({
  textareaRef,
  value,
  onChange,
  onToggleFullScreen,
  isFullScreen = false,
}) => {
  const applyWrap = (prefix: string, suffix: string, placeholder: string) => {
    const el = textareaRef.current;
    if (!el) {
      onChange(value + `${prefix}${placeholder}${suffix}`);
      return;
    }

    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const selected = value.slice(start, end);

    const replacement = selected.length > 0 ? `${prefix}${selected}${suffix}` : `${prefix}${placeholder}${suffix}`;
    const nextVal = value.slice(0, start) + replacement + value.slice(end);

    onChange(nextVal);

    // Reposition cursor and refocus
    setTimeout(() => {
      el.focus();
      const newCursor = start + prefix.length + (selected.length > 0 ? selected.length : placeholder.length);
      el.setSelectionRange(
        selected.length > 0 ? start + prefix.length : start + prefix.length,
        newCursor
      );
    }, 0);
  };

  const applyLinePrefix = (linePrefix: string, placeholder: string) => {
    const el = textareaRef.current;
    if (!el) {
      onChange(value + `\n${linePrefix}${placeholder}\n`);
      return;
    }

    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const selected = value.slice(start, end);

    const insertText = selected.length > 0
      ? `\n${linePrefix}${selected}\n`
      : `\n${linePrefix}${placeholder}\n`;

    const nextVal = value.slice(0, start) + insertText + value.slice(end);
    onChange(nextVal);

    setTimeout(() => {
      el.focus();
    }, 0);
  };

  return (
    <div className="flex items-center gap-1 p-1.5 bg-[#f0f0ee] neo-border-sm flex-wrap text-xs font-mono mb-1">
      <span className="text-[10px] font-bold text-zinc-500 uppercase px-1">Format:</span>

      <button
        type="button"
        onClick={() => applyWrap('**', '**', 'teks tebal')}
        className="px-2 py-1 bg-white hover:bg-zinc-100 neo-border-sm font-bold flex items-center gap-1 shadow-xs transition-colors"
        title="Tebal / Bold (**teks**)"
      >
        <Bold className="w-3.5 h-3.5" />
        <span className="font-black">B</span>
      </button>

      <button
        type="button"
        onClick={() => applyWrap('*', '*', 'teks miring')}
        className="px-2 py-1 bg-white hover:bg-zinc-100 neo-border-sm italic flex items-center gap-1 shadow-xs transition-colors"
        title="Miring / Italic (*teks*)"
      >
        <Italic className="w-3.5 h-3.5" />
        <span>I</span>
      </button>

      <button
        type="button"
        onClick={() => applyWrap('<u>', '</u>', 'teks garis bawah')}
        className="px-2 py-1 bg-white hover:bg-zinc-100 neo-border-sm underline flex items-center gap-1 shadow-xs transition-colors"
        title="Garis Bawah / Underline (<u>teks</u>)"
      >
        <Underline className="w-3.5 h-3.5" />
        <span>U</span>
      </button>

      <div className="w-[1px] h-4 bg-zinc-300 mx-1" />

      <button
        type="button"
        onClick={() => applyLinePrefix('# ', 'Judul Utama')}
        className="px-2 py-1 bg-white hover:bg-zinc-100 neo-border-sm flex items-center gap-1 shadow-xs transition-colors"
        title="Judul Utama (# Judul)"
      >
        <Heading1 className="w-3.5 h-3.5" />
        <span className="text-[10px] font-bold">H1</span>
      </button>

      <button
        type="button"
        onClick={() => applyLinePrefix('### ', 'Sub-Judul Bahasan')}
        className="px-2 py-1 bg-white hover:bg-zinc-100 neo-border-sm flex items-center gap-1 shadow-xs transition-colors"
        title="Sub Judul (### Sub-Judul)"
      >
        <Heading3 className="w-3.5 h-3.5" />
        <span className="text-[10px] font-bold">H3</span>
      </button>

      <button
        type="button"
        onClick={() => applyLinePrefix('- ', 'Poin materi')}
        className="px-2 py-1 bg-white hover:bg-zinc-100 neo-border-sm flex items-center gap-1 shadow-xs transition-colors"
        title="Daftar Poin (- Poin)"
      >
        <List className="w-3.5 h-3.5" />
        <span className="text-[10px]">Poin</span>
      </button>

      <button
        type="button"
        onClick={() => applyWrap('[', '](https://)', 'Teks Link')}
        className="px-2 py-1 bg-white hover:bg-teal-50 neo-border-sm flex items-center gap-1 shadow-xs transition-colors"
        title="Sisipkan Direct Link ([Teks](https://...))"
      >
        <LinkIcon className="w-3.5 h-3.5 text-[#008080]" />
        <span className="text-[10px] font-bold text-[#008080]">Link</span>
      </button>

      <button
        type="button"
        onClick={() => applyWrap('![', '](https://)', 'Keterangan Gambar')}
        className="px-2 py-1 bg-white hover:bg-zinc-100 neo-border-sm flex items-center gap-1 shadow-xs transition-colors"
        title="Sisipkan Gambar via URL (![Keterangan](https://...))"
      >
        <ImageIcon className="w-3.5 h-3.5 text-zinc-700" />
        <span className="text-[10px]">Gambar URL</span>
      </button>

      <button
        type="button"
        onClick={() => applyWrap('\n\n', '', '')}
        className="px-2 py-1 bg-white hover:bg-zinc-100 neo-border-sm flex items-center gap-1 shadow-xs transition-colors"
        title="Buat Paragraf Baru (Enter Dua Kali)"
      >
        <CornerDownLeft className="w-3.5 h-3.5 text-teal-700" />
        <span className="text-[10px] font-bold text-teal-900">Enter</span>
      </button>

      {onToggleFullScreen && (
        <button
          type="button"
          onClick={onToggleFullScreen}
          className="ml-auto px-2.5 py-1 bg-[#ffde59] hover:bg-yellow-400 neo-border-sm flex items-center gap-1 shadow-xs transition-colors font-bold text-black"
          title={isFullScreen ? 'Kembali ke ukuran normal' : 'Buka editor layar penuh agar lebih leluasa mengetik'}
        >
          {isFullScreen ? (
            <>
              <Minimize2 className="w-3.5 h-3.5" />
              <span className="text-[10px]">Kecilkan</span>
            </>
          ) : (
            <>
              <Maximize2 className="w-3.5 h-3.5" />
              <span className="text-[10px]">Layar Penuh</span>
            </>
          )}
        </button>
      )}
    </div>
  );
};

