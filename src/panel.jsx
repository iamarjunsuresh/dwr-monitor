import './index.css';
import { useState, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { parseRequest, parseResponse } from './dwr-parser';
import CallList from './components/CallList';
import CallDetail from './components/CallDetail';
import { ResizablePanelGroup, ResizablePanel, ResizableHandle } from '@/components/ui/resizable';

function App() {
  const [calls, setCalls] = useState([]);
  const [selected, setSelected] = useState(null);
  const [query, setQuery] = useState('');

  useEffect(() => {
    const handler = (e) => {
      if (e.data?.type !== 'dwr-call') return;
      const req = parseRequest(e.data.requestBody);
      const res = parseResponse(e.data.body);
      setCalls(prev => {
        const next = [...prev, { raw: e.data, req, res, id: prev.length }];
        if (prev.length === 0) setSelected(0);
        return next;
      });
    };
    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, []);

  return (
    <ResizablePanelGroup direction="horizontal" className="h-full text-sm font-mono">
      <ResizablePanel defaultSize={35} minSize={15}>
        <div className="h-full flex flex-col">
          <div className="flex items-center justify-between px-2 py-1 border-b bg-muted text-xs shrink-0">
            <span className="font-semibold">Calls ({calls.length})</span>
            <button
              className="text-muted-foreground hover:text-foreground"
              onClick={() => { setCalls([]); setSelected(null); setQuery(''); }}
            >
              Clear
            </button>
          </div>
          <div className="px-2 py-1 border-b bg-muted shrink-0">
            <input
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search calls…"
              className="w-full px-2 py-0.5 text-xs rounded border border-border bg-background text-foreground placeholder:text-muted-foreground outline-hidden focus:border-accent-foreground"
            />
          </div>
          <CallList calls={calls} selected={selected} onSelect={setSelected} query={query} />
        </div>
      </ResizablePanel>
      <ResizableHandle withHandle />
      <ResizablePanel defaultSize={65}>
        {selected !== null && calls[selected]
          ? <CallDetail call={calls[selected]} />
          : <div className="p-4 text-muted-foreground">Select a call</div>
        }
      </ResizablePanel>
    </ResizablePanelGroup>
  );
}

createRoot(document.getElementById('root')).render(<App />);
