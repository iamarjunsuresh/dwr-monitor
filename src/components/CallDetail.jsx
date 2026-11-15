/** @import { CallEntry } from '@/lib/types.js' */
import { useState, useMemo, useEffect, useRef } from "react";
import { JsonView, collapseAllNested } from "react-json-view-lite";
import "react-json-view-lite/dist/index.css";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const HIGHLIGHT_KEY = "json-search";

const jsonViewStyle = {
  container: "json-container",
  basicChildStyle: "json-child",
  childFieldsContainer: "json-fields",
  label: "json-label",
  clickableLabel: "json-label json-clickable",
  nullValue: "json-null",
  undefinedValue: "json-null",
  stringValue: "json-string",
  booleanValue: "json-boolean",
  numberValue: "json-number",
  otherValue: "json-other",
  punctuation: "json-punctuation",
  collapseIcon: "json-icon collapse-icon json-clickable",
  expandIcon: "json-icon expand-icon json-clickable",
  collapsedContent: "json-collapsed json-clickable",
  noQuotesForStringValues: false,
  quotesForFieldNames: false,
  ariaLables: { collapseJson: "collapse", expandJson: "expand" },
};

function applyHighlight(container, query) {
  CSS.highlights.delete(HIGHLIGHT_KEY);
  if (!query || !container) return;
  const q = query.toLowerCase();
  const ranges = [];
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) {
    const text = node.textContent.toLowerCase();
    let pos = 0;
    while ((pos = text.indexOf(q, pos)) !== -1) {
      const range = new Range();
      range.setStart(node, pos);
      range.setEnd(node, pos + q.length);
      ranges.push(range);
      pos += q.length;
    }
  }
  if (ranges.length)
    CSS.highlights.set(HIGHLIGHT_KEY, new Highlight(...ranges));
}

export default function CallDetail({ call }) {
  const req = call.req.calls[0];
  const res = call.res.results[0];
  return (
    <div className="h-full flex flex-col">
      <Tabs defaultValue="response" className="mx-2 pt-2 h-full">
        <TabsList >
          <TabsTrigger value="response">Response</TabsTrigger>
          <TabsTrigger value="request">Request</TabsTrigger>
        </TabsList>
        <TabsContent value="response" className="h-full overflow-auto" >
          <Section title="Response">
            {res?.error ? (
              <Field label="Error">
                <pre className="text-destructive whitespace-pre-wrap">
                  {res.error}
                </pre>
              </Field>
            ) : (
              <ResponseResult value={res?.value} />
            )}
            {false && (
              <CollapsibleField label="Raw body">
                <pre className="whitespace-pre-wrap text-xs">
                  {call.raw.body}
                </pre>
              </CollapsibleField>
            )}
          </Section>
        </TabsContent>
        <TabsContent value="request" className="h-full overflow-auto" >
          <Section title="Request">
            <Field label="URL" className><span className="wrap-anywhere">{call.raw.url}</span></Field>
            <Field label="Script">{req?.scriptName}</Field>
            <Field label="Method">{req?.methodName}</Field>
            <Field label="Params">
              <JsonView
                data={req?.params ?? []}
                style={jsonViewStyle}
                shouldExpandNode={(level) => level <= 2}
                clickToExpandNode={true}
              />
            </Field>
            {false && (
              <CollapsibleField label="Raw body">
                <pre className="whitespace-pre-wrap text-xs">
                  {call.raw.requestBody}
                </pre>
              </CollapsibleField>
            )}
          </Section>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function ResponseResult({ value }) {
  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");
  const containerRef = useRef(null);

  useEffect(() => {
    const t = setTimeout(() => setQuery(input), 200);
    return () => clearTimeout(t);
  }, [input]);

  const filtered = useMemo(() => {
    if (!query || value == null) return value;
    const q = query.toLowerCase();
    const matches = (v) => JSON.stringify(v).toLowerCase().includes(q);
    if (Array.isArray(value)) return value.filter(matches);
    if (typeof value === "object") {
      return Object.fromEntries(
        Object.entries(value).filter(
          ([k, v]) => k.toLowerCase().includes(q) || matches(v),
        ),
      );
    }
    return value;
  }, [value, query]);

  // expand all when searching so matches are visible, collapse when cleared
  const shouldExpand = query ? () => true : (level) => level <= 1;

  useEffect(() => {
    applyHighlight(containerRef.current, query);
    return () => CSS.highlights.delete(HIGHLIGHT_KEY);
  }, [query, filtered]);

  const searchResultCount = Array.isArray(filtered)
    ? filtered.length
    : filtered != null
      ? Object.keys(filtered).length
      : 0;

  return (
    <div className="mb-2">
      <input
        value={input}
        onChange={(e) => setInput(e.target.value)}
        placeholder="Search…"
        className="w-full mb-2 px-2 py-1 text-xs rounded border border-border bg-muted text-foreground placeholder:text-muted-foreground outline-hidden focus:border-accent-foreground"
      />
      {query && (
        <p className="text-xs text-muted-foreground mb-2">
          {searchResultCount > 0 ? (
            <>
              Found {searchResultCount} matches for <b>{query}</b>
            </>
          ) : (
            <>
              No matches found for <b>{query}</b>
            </>
          )}
        </p>
      )}
      <div ref={containerRef}>
        {filtered != null ? (
          <JsonView
            data={filtered}
            style={jsonViewStyle}
            shouldExpandNode={shouldExpand}
            clickToExpandNode={true}
          />
        ) : (
          <span className="text-muted-foreground">null</span>
        )}
      </div>
    </div>
  );
}

function Section({ title, children }) {
  return (
    <ScrollArea className="flex-1 p-1 ">
      <p className="font-semibold text-xs uppercase text-muted-foreground mb-2">
        {title}
      </p>
      {children}
    </ScrollArea>
  );
}

function Field({ label, children }) {
  return (
    <div className="mb-2">
      <span className="text-xs text-muted-foreground mr-1">{label}:</span>
      {children}
    </div>
  );
}

function CollapsibleField({ label, children }) {
  return (
    <Collapsible className="mb-2">
      <CollapsibleTrigger className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1">
        <span>▶</span> {label}
      </CollapsibleTrigger>
      <CollapsibleContent className="mt-1">{children}</CollapsibleContent>
    </Collapsible>
  );
}
