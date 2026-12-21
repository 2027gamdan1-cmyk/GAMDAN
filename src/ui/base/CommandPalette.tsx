import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useCommandPalette, GlobalCommandRegistrar } from '../../features/command/hooks';
import { useLiveCommandSearch } from '../../features/command/useLiveCommandSearch';
import type { CommandAction } from '../../features/command/store';
import { Search, CornerDownLeft, Loader2 } from 'lucide-react';
import { cn } from '../../core/utils';

const CommandPalette: React.FC = () => {
  const { isOpen, closePalette, actions } = useCommandPalette();
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isOpen) {
      const timer = window.setTimeout(() => inputRef.current?.focus(), 100);
      return () => {
        window.clearTimeout(timer);
      };
    }
    setQuery('');
    setSelectedIndex(0);
    return undefined;
  }, [isOpen]);

  const { liveActions, isSearching } = useLiveCommandSearch(isOpen, query, closePalette);

  const filteredActions = useMemo(() => {
    const base = !query
      ? actions
      : (() => {
          const lowerQuery = query.toLowerCase();
          return actions.filter(
            action =>
              action.title.toLowerCase().includes(lowerQuery) ||
              action.keywords?.toLowerCase().includes(lowerQuery) ||
              action.section.toLowerCase().includes(lowerQuery)
          );
        })();
    return liveActions.length > 0 ? [...liveActions, ...base] : base;
  }, [actions, liveActions, query]);

  const groupedActions: Record<string, CommandAction[]> = useMemo(() => {
    // Fix: Added a type assertion to the reduce accumulator to ensure TypeScript correctly infers the shape of the grouped actions object.
    return filteredActions.reduce<Record<string, CommandAction[]>>((acc, action) => {
      if (!acc[action.section]) {
        acc[action.section] = [];
      }
      acc[action.section].push(action);
      return acc;
    }, {});
  }, [filteredActions]);

  const orderedActions = useMemo(
    () => Object.values(groupedActions).flat(),
    [groupedActions]
  );

  useEffect(() => {
    if (selectedIndex >= orderedActions.length || Number.isNaN(selectedIndex)) {
      setSelectedIndex(0);
    }
  }, [orderedActions.length, selectedIndex]);

  // Scroll selected item into view
  useEffect(() => {
    const selectedItem = resultsRef.current?.querySelector(`[data-index="${String(selectedIndex)}"]`);
    selectedItem?.scrollIntoView({ block: 'nearest' });
  }, [selectedIndex]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      closePalette();
      return;
    }
    if (orderedActions.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex(prev => (prev + 1) % orderedActions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex(prev => (prev - 1 + orderedActions.length) % orderedActions.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const action = orderedActions.at(selectedIndex);
      if (action !== undefined) action.onSelect();
    }
  };

  if (!isOpen) return <GlobalCommandRegistrar />;

  let currentIndex = -1;

  return (
    <div
      className="fixed inset-0 z-[200] flex items-start justify-center bg-slate-900/50 px-2.5 pt-8 backdrop-blur-sm sm:px-4 sm:pt-20"
      onClick={closePalette}
    >
      <GlobalCommandRegistrar />
      <div
        className="animate-in fade-in zoom-in-95 flex max-h-[80dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] shadow-2xl duration-200"
        onClick={e => {
          e.stopPropagation();
        }}
        onKeyDown={handleKeyDown}
      >
        <div className="flex items-center gap-2.5 border-b border-[var(--app-border)] p-3 sm:gap-3 sm:p-4">
          <Search size={20} className="text-[var(--app-text-secondary)]" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={e => {
              setQuery(e.target.value);
            }}
            placeholder="ابحث عن صفحة، قطعة غيار، رقم OEM، عميل، مورد أو فاتورة..."
            className="w-full bg-transparent text-base font-medium text-[var(--app-text)] outline-none placeholder:text-[var(--app-text-secondary)] placeholder:opacity-60"
          />
          {isSearching && (
            <Loader2 size={16} className="shrink-0 animate-spin text-blue-500" />
          )}
        </div>

        <div ref={resultsRef} className="custom-scrollbar max-h-[400px] overflow-y-auto p-2">
          {Object.entries(groupedActions).map(([section, sectionActions]) => (
            <div key={section} className="mb-2">
              <h3 className="px-3 py-1.5 text-xs font-semibold tracking-wide text-[var(--app-text-secondary)]">
                {section}
              </h3>
              {sectionActions.map(action => {
                currentIndex++;
                const isSelected = currentIndex === selectedIndex;
                return (
                  <button
                    key={action.id}
                    data-index={currentIndex}
                    onClick={action.onSelect}
                    className={cn(
                      'flex w-full items-center justify-between rounded-lg p-3 text-right transition-colors',
                      isSelected ? 'bg-blue-600 text-white' : 'hover:bg-[var(--app-surface-hover)]'
                    )}
                  >
                    <div className="flex items-center gap-3">
                      <action.icon
                        size={16}
                        className={isSelected ? 'text-white' : 'text-[var(--app-text-secondary)]'}
                      />
                      <span
                        className={cn(
                          'text-sm font-medium',
                          isSelected ? 'text-white' : 'text-[var(--app-text)]'
                        )}
                      >
                        {action.title}
                      </span>
                    </div>
                    {isSelected && <CornerDownLeft size={16} className="text-blue-200" />}
                  </button>
                );
              })}
            </div>
          ))}
          {filteredActions.length === 0 && (
            <p className="py-10 text-center text-sm font-medium text-[var(--app-text-secondary)]">
              لا توجد نتائج مطابقة
            </p>
          )}
        </div>
      </div>
    </div>
  );
};

export default CommandPalette;
