'use client';

import React, { useMemo, useState } from 'react';
import { MessageSquare, Search, Trash2 } from 'lucide-react';
import type { AiConversation } from '../../services/ai.service';

export const AIChatHistory: React.FC<{
  conversations: AiConversation[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
}> = ({ conversations, activeId, onSelect, onDelete }) => {
  const [query, setQuery] = useState('');

  const grouped = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q
      ? conversations.filter((c) => c.title.toLowerCase().includes(q))
      : conversations;

    const todayStr = new Date().toISOString().slice(0, 10);
    const yestDate = new Date();
    yestDate.setDate(yestDate.getDate() - 1);
    const yestStr = yestDate.toISOString().slice(0, 10);

    const groups: { label: string; items: AiConversation[] }[] = [
      { label: 'Today', items: [] },
      { label: 'Yesterday', items: [] },
      { label: 'Previous', items: [] },
    ];

    for (const item of filtered) {
      const d = String(item.updatedAt || item.createdAt || '').slice(0, 10);
      if (d === todayStr) groups[0].items.push(item);
      else if (d === yestStr) groups[1].items.push(item);
      else groups[2].items.push(item);
    }

    return groups.filter((g) => g.items.length > 0);
  }, [conversations, query]);

  return (
    <div className="w-full sm:w-56 border-b sm:border-b-0 sm:border-r border-white/60 bg-white/45 backdrop-blur-md flex flex-col shrink-0 max-h-56 sm:max-h-none">
      <div className="p-2.5 border-b border-[#E1E8E4]">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#68766F] absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search chats..."
            className="w-full pl-8 pr-2.5 py-1.5 rounded-lg border border-[#E1E8E4] bg-white text-[11px] text-[#182820] placeholder:text-[#68766F] focus:outline-none focus:border-[#087C35]"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-3 [scrollbar-width:thin]">
        {grouped.length === 0 ? (
          <p className="text-[11px] text-[#68766F] text-center py-6">No saved chats yet.</p>
        ) : (
          grouped.map((g) => (
            <div key={g.label} className="space-y-1">
              <p className="px-2 text-[10px] font-bold uppercase tracking-wider text-[#68766F]">{g.label}</p>
              {g.items.map((c) => {
                const active = c.id === activeId;
                return (
                  <div
                    key={c.id}
                    onClick={() => onSelect(c.id)}
                    className={`group px-2.5 py-2 rounded-xl cursor-pointer flex items-start justify-between gap-1.5 transition ${
                      active
                        ? 'bg-[#E8F5EC] border border-[#CDE7D6] text-[#065D35]'
                        : 'hover:bg-white text-[#182820] border border-transparent'
                    }`}
                  >
                    <div className="flex items-start gap-2 min-w-0">
                      <MessageSquare className="w-3.5 h-3.5 mt-0.5 shrink-0 text-[#087C35]" />
                      <div className="min-w-0">
                        <p className="text-[11px] font-semibold truncate">{c.title}</p>
                        <p className="text-[9.5px] text-[#68766F]">
                          {(() => {
                            const dt = new Date(c.updatedAt || c.createdAt);
                            if (Number.isNaN(dt.getTime())) return '';
                            const dd = String(dt.getDate()).padStart(2, '0');
                            const mm = String(dt.getMonth() + 1).padStart(2, '0');
                            const yyyy = dt.getFullYear();
                            const time = dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                            return `${dd}/${mm}/${yyyy} • ${time}`;
                          })()}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDelete(c.id);
                      }}
                      className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-rose-50 text-slate-400 hover:text-rose-600 transition cursor-pointer shrink-0"
                      title="Delete chat"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          ))
        )}
      </div>
    </div>
  );
};
