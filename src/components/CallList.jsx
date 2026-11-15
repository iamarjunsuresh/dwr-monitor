/** @import { CallEntry } from '@/lib/types.js' */
import { useRef, useMemo } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

const ROW_HEIGHT = 58;
const HEADER_HEIGHT = 28;

function CallRow({ c, selected, onSelect }) {
  return (
    <div
      className={cn(
        'px-2 py-2 cursor-pointer hover:bg-accent flex flex-col gap-0.5',
        selected === c.id && 'bg-accent'
      )}
      style={{ height: ROW_HEIGHT }}
      onClick={() => onSelect(c.id)}
    >
      <div className="flex items-center gap-1">
        <span className="truncate">{c.req.calls[0]?.methodName ?? '?'}</span>
        {c.res.results[0]?.error && (
          <Badge variant="destructive" className="text-xs shrink-0">err</Badge>
        )}
      </div>
      <span className="text-xs text-muted-foreground truncate">{c.req.calls[0]?.scriptName ?? '?'}</span>
    </div>
  );
}

function buildItems(calls, query) {
  if (!query) return calls.map(c => ({ type: 'row', c }));

  const q = query.toLowerCase();
  const nameMatches = [];
  const responseMatches = [];
  const nameMatchIds = new Set();

  for (const c of calls) {
    const sc = c.req.calls[0]?.scriptName ?? '';
    const mn = c.req.calls[0]?.methodName ?? '';
    if (sc.toLowerCase().includes(q) || mn.toLowerCase().includes(q)) {
      nameMatches.push(c);
      nameMatchIds.add(c.id);
    }
  }
  for (const c of calls) {
    if (nameMatchIds.has(c.id)) continue;
    if (JSON.stringify(c.res.results[0]?.value ?? '').toLowerCase().includes(q)) {
      responseMatches.push(c);
    }
  }

  if (nameMatches.length === 0 && responseMatches.length === 0)
    return [{ type: 'empty' }];

  const items = [];
  if (nameMatches.length > 0) {
    items.push({ type: 'header', label: `Matched in Script / Method (${nameMatches.length})` });
    nameMatches.forEach(c => items.push({ type: 'row', c }));
  }
  if (responseMatches.length > 0) {
    items.push({ type: 'header', label: `Matched in Response (${responseMatches.length})` });
    responseMatches.forEach(c => items.push({ type: 'row', c }));
  }
  return items;
}

export default function CallList({ calls, selected, onSelect, query }) {
  const parentRef = useRef(null);

  const items = useMemo(() => buildItems(calls, query), [calls, query]);

  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => parentRef.current,
    estimateSize: i => items[i].type === 'header' ? HEADER_HEIGHT : items[i].type === 'empty' ? 48 : ROW_HEIGHT,
  });

  return (
    <div ref={parentRef} className="flex-1 overflow-auto">
      <div style={{ height: virtualizer.getTotalSize(), position: 'relative' }}>
        {virtualizer.getVirtualItems().map(vrow => {
          const item = items[vrow.index];
          return (
            <div key={vrow.key} style={{ position: 'absolute', top: vrow.start, width: '100%', height: vrow.size }}>
              {item.type === 'header' && (
                <div className="px-2 py-1 text-xs font-semibold uppercase text-muted-foreground bg-muted border-b h-full flex items-center">
                  {item.label}
                </div>
              )}
              {item.type === 'row' && (
                <CallRow c={item.c} selected={selected} onSelect={onSelect} />
              )}
              {item.type === 'empty' && (
                <div className="px-2 py-4 text-xs text-muted-foreground text-center">No results</div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
