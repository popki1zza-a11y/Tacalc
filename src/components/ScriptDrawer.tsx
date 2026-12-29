import { Check, Copy, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import type { CalcHistoryEntry } from '../lib/storage';

interface ScriptDrawerProps {
  history: CalcHistoryEntry[];
  onClose: () => void;
  onSelectResult: (result: string) => void;
  onClearHistory: () => void;
  onRunPreset: (expression: string, value: number) => void;
}

const PRESETS = [
  { label: 'K/D Bonus', formula: '50 × 2', value: 100 },
  { label: 'Pro Target', formula: '25 × 4', value: 100 },
  { label: 'Prize Pool', formula: '1000 × 100', value: 100000 },
  { label: 'Tax +18%', formula: '1000 × 1.18', value: 1180 },
];

export function ScriptDrawer({
  history,
  onClose,
  onSelectResult,
  onClearHistory,
  onRunPreset,
}: ScriptDrawerProps) {
  const [copiedId, setCopiedId] = useState<number | null>(null);

  const handleCopy = (entry: CalcHistoryEntry) => {
    navigator.clipboard?.writeText(entry.result).catch(() => {});
    setCopiedId(entry.id);
    window.setTimeout(() => setCopiedId(null), 1200);
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-end sm:items-center justify-center bg-black/70 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="script-drawer-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[82dvh] w-full sm:max-w-[396px] flex-col rounded-t-3xl sm:rounded-3xl border border-[#38BDF8]/30 bg-[#0A101D] text-[#F1F5F9] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-3.5">
          <div>
            <h2 id="script-drawer-title" className="font-display text-lg font-extrabold tracking-tight text-[#F8FAFC]">
              SCRIPT
            </h2>
            <p className="font-mono text-[11px] text-[#64748B]">Quick formulas & history tape</p>
          </div>
          <div className="flex items-center gap-1.5">
            {history.length > 0 && (
              <button
                type="button"
                aria-label="Clear history"
                onClick={onClearHistory}
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/[0.08] bg-[#101826] text-[#94A3B8] hover:text-[#EF4444]"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              aria-label="Close SCRIPT panel"
              onClick={onClose}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/[0.08] bg-[#101826] text-[#94A3B8] hover:text-[#F8FAFC]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Quick Formula Scripts */}
        <div className="border-b border-white/[0.08] px-5 py-3.5">
          <div className="mb-2 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#38BDF8]">
            Quick Scripts
          </div>
          <div className="grid grid-cols-2 gap-2">
            {PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  onRunPreset(p.formula, p.value);
                  onClose();
                }}
                className="flex flex-col items-start rounded-xl border border-[#38BDF8]/20 bg-[#0E182B] px-3 py-2 text-left transition-colors hover:border-[#00E676]/45 hover:bg-[#112036] active:scale-95"
              >
                <span className="font-display text-xs font-bold text-[#F1F5F9]">{p.label}</span>
                <span className="font-mono text-[11px] text-[#00E676] tabular-nums">{p.formula}</span>
              </button>
            ))}
          </div>
        </div>

        {/* History Tape */}
        <div className="flex-1 overflow-y-auto px-5 py-3">
          <div className="mb-2 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#94A3B8]">
            History
          </div>
          {history.length === 0 ? (
            <div className="py-8 text-center font-mono text-xs text-[#64748B]">
              No calculations yet
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {history.map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.07] bg-[#0F1726] px-3 py-2.5"
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectResult(entry.result);
                      onClose();
                    }}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="truncate font-mono text-[11px] text-[#64748B] tabular-nums">
                      {entry.expression}
                    </div>
                    <div className="truncate font-display text-lg font-extrabold text-[#00E676] tabular-nums">
                      {entry.result}
                    </div>
                  </button>
                  <button
                    type="button"
                    aria-label="Copy result"
                    onClick={() => handleCopy(entry)}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#94A3B8] hover:bg-white/10 hover:text-[#F8FAFC]"
                  >
                    {copiedId === entry.id ? (
                      <Check className="h-4 w-4 text-[#00E676]" aria-hidden="true" />
                    ) : (
                      <Copy className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
