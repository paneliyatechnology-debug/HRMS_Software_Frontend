'use client';

import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Check, CheckCheck, Copy, RotateCcw, User } from 'lucide-react';
import type { AiMessage } from '../../services/ai.service';
import { AIReportAttachmentCard } from './AIReportAttachment';
import { AIRobotMascot } from './AIRobotMascot';

function formatAiDatesToDMY(text: string): string {
  if (!text) return text;
  return text.replace(/(?<![\/?&=a-zA-Z0-9-])(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])(?![T\d-])/g, '$3/$2/$1');
}

export const AIMessageBubble: React.FC<{
  message: AiMessage;
  onRetry?: () => void;
}> = ({ message, onRetry }) => {
  const [copied, setCopied] = useState(false);
  const isUser = message.role === 'user';
  const timeLabel = (() => {
    try {
      return new Date(message.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  })();

  const handleCopy = async () => {
    if (!message.content) return;
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  if (isUser) {
    return (
      <div className="flex items-end justify-end gap-2">
        <div className="max-w-[82%] bg-[#E8F5EC]/80 backdrop-blur-md border border-[#CDE7D6]/80 text-[#182820] px-3.5 py-2.5 rounded-2xl rounded-br-sm shadow-xs">
          <p className="text-xs leading-relaxed whitespace-pre-wrap break-words">{message.content}</p>
          <div className="mt-1 flex items-center justify-end gap-1 text-[10px] text-[#68766F]">
            <span>{timeLabel}</span>
            <CheckCheck className="w-3 h-3 text-[#087C35]" />
          </div>
        </div>
        <div className="w-7 h-7 rounded-full bg-[#065D35] text-white flex items-center justify-center shrink-0 shadow-2xs">
          <User className="w-3.5 h-3.5" />
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-start gap-2.5 min-w-0">
      <div className="w-7 h-7 rounded-full bg-gradient-to-br from-[#087C35] to-[#065D35] text-white flex items-center justify-center shrink-0 shadow-2xs mt-0.5 overflow-hidden">
        <AIRobotMascot mood="awake" eyeOffset={{ x: 0, y: 0 }} isReady className="w-6 h-6" />
      </div>
      <div
        className={`min-w-0 max-w-[85%] overflow-hidden px-3.5 py-2.5 rounded-2xl rounded-tl-sm border shadow-2xs ${
          message.status === 'error'
            ? 'bg-rose-50/80 backdrop-blur-md border-rose-200/80 text-rose-900'
            : 'bg-white/80 backdrop-blur-md border-white/70 ring-1 ring-emerald-950/5 text-[#182820]'
        }`}
      >
        <div className="prose prose-xs max-w-none text-xs leading-relaxed break-words [&_th]:bg-[#F2F8F5] [&_th]:border-b [&_th]:border-r [&_th]:border-[#D6ECE0] [&_th:last-child]:border-r-0 [&_th]:px-2 [&_th]:py-1.5 [&_th]:text-left [&_th]:font-bold [&_td]:border-t [&_td]:border-r [&_td]:border-[#E1E8E4] [&_td:last-child]:border-r-0 [&_td]:px-2 [&_td]:py-1.5 [&_ul]:list-disc [&_ul]:pl-4 [&_ol]:list-decimal [&_ol]:pl-4 [&_p]:my-1 [&_strong]:text-[#065D35]">
          <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            skipHtml
            components={{
              table: ({ children }) => (
                <div className="w-full overflow-x-auto my-2 rounded-lg border border-[#D6ECE0] [scrollbar-width:thin]">
                  <table className="w-full border-collapse text-[11px] whitespace-nowrap">{children}</table>
                </div>
              ),
            }}
          >
            {formatAiDatesToDMY(message.content)}
          </ReactMarkdown>
        </div>

        {Array.isArray(message.attachments) &&
          message.attachments.map((att) => <AIReportAttachmentCard key={att.id} attachment={att} />)}

        <div className="mt-1.5 flex items-center justify-between gap-3 text-[10px] text-[#68766F]">
          <div className="flex items-center gap-2">
            {message.content && (
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1 hover:text-[#065D35] transition cursor-pointer"
                title="Copy response"
              >
                {copied ? <Check className="w-3 h-3 text-[#087C35]" /> : <Copy className="w-3 h-3" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            )}
            {message.status === 'error' && onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex items-center gap-1 text-rose-700 hover:text-rose-900 font-semibold cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Retry</span>
              </button>
            )}
          </div>
          <span>{timeLabel}</span>
        </div>
      </div>
    </div>
  );
};
