/**
 * Basewave - Your App's Data
 *
 * Pattern: copy-as-code for generating realistic mock data structures.
 *
 * User flow:
 * 1. Paste or import your real data schema/source
 * 2. Configure mocking rules (field types, distributions, relationships)
 * 3. Generate mock data
 * 4. Copy the generated mock code to use in your tests/development
 *
 * Parsing and generation run through the deterministic engine (engine/src):
 * parseSchema() detects the format, generateMock() fills it with mock values.
 */

import { Component, useEffect, useRef, useState, type ReactNode } from 'react';
import { generateMock, generateMockRows, parseSchema, toMockCode, DEFAULT_ROWS, MAX_ROWS } from '../../engine/src';
import type { BasewaveTable, SchemaImport, SchemaType } from '../../engine/src';
import { openTableStorage, type TableStorage } from './tableStorage';
import ThemeToggle from './ThemeToggle';
import TableEditor from './TableEditor';
import BasewaveLiv from './BasewaveLiv';
import HomeTables from './HomeTables';
import HeaderMenu from './HeaderMenu';
import type { StoredTable } from './tableStorage';

import './index.css';

const FORMAT_LABELS: Record<SchemaType, string> = {
  'typescript-interface': 'TypeScript Interface',
  'typescript-type': 'TypeScript Type',
  'json-schema': 'JSON Schema',
  'json': 'Sample JSON',
  'zod-schema': 'Zod Schema',
  'yup-schema': 'Yup Schema',
  'graphql-type': 'GraphQL SDL',
};

/** One-click starting points for the import box, one per format Basewave reads. */
export const SCHEMA_EXAMPLES: { id: string; label: string; text: string }[] = [
  {
    id: 'ts',
    label: 'TypeScript',
    text: `interface Recipe {
  id: string;
  title: string;
  minutes: number;
  vegetarian: boolean;
  createdAt: Date;
}
`,
  },
  {
    id: 'json-schema',
    label: 'JSON Schema',
    text: `{
  "type": "object",
  "title": "Recipe",
  "properties": {
    "id": { "type": "string" },
    "title": { "type": "string" },
    "minutes": { "type": "integer" }
  }
}
`,
  },
  {
    id: 'json',
    label: 'Sample JSON',
    text: `{
  "id": "r_1",
  "title": "Skillet Lasagna",
  "minutes": 35,
  "vegetarian": false
}
`,
  },
  {
    id: 'graphql',
    label: 'GraphQL',
    text: `type Recipe {
  id: ID!
  title: String!
  minutes: Int
  vegetarian: Boolean
}
`,
  },
];

/** How many unrecognized field names to list before summarizing the rest. */
const NOTE_LIMIT = 6;

interface Result {
  code: string;
  format: string;
  name: string;
  unrecognized: string[];
}

/** Keeps a render failure in the result panel from blanking the whole app. Remounted
 *  (via `key`) for each new result, so the next Generate gets a fresh chance. */
class ResultBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      return (
        <section className="export-panel">
          <h2>Generated Mock</h2>
          <div className="error" role="alert">
            Basewave generated mock data but could not display it. Try a smaller or simpler schema.
          </div>
        </section>
      );
    }
    return this.props.children;
  }
}

/** Render generated data as code in the shape of the pasted schema. TypeScript output is
 *  typed against the source so it compiles when pasted back: date fields emit
 *  new Date("...") for a `createdAt: Date`, and an object root emits an exported array
 *  (`export const mockRecipe: Recipe[]`) with one entry per row. Other formats get plain
 *  JSON, where dates stay ISO strings. */
function toCode(imp: SchemaImport, data: unknown): string {
  const isTs = imp.schemaType === 'typescript-interface' || imp.schemaType === 'typescript-type';
  if (isTs) {
    return toMockCode(String(imp.config.name), imp.config.root, data, imp.config.root.type === 'object');
  }
  return `${JSON.stringify(data, null, 2)}\n`;
}

export default function App({ embedded = false }: { embedded?: boolean }) {
  const [schemaInput, setSchemaInput] = useState<string>('');
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);
  const [tab, setTab] = useState<'tables' | 'schema'>('tables');
  const [runId, setRunId] = useState<number>(0);
  // Device storage for tables, opened once. The last open table is restored on load so a
  // reload brings the editor back to it (ui-1127 part 3).
  const [session] = useState(() => {
    const storage = openTableStorage();
    const last = storage.getLastOpen();
    return { storage, table: last?.table ?? null, id: last?.id ?? null, persistent: storage.persistent };
  });
  const storage: TableStorage = session.storage;
  const [table, setTable] = useState<BasewaveTable | null>(session.table);
  const tableIdRef = useRef<string | null>(session.id);
  // 'saved' when the last autosave reached device storage, 'memory' when it only lives in
  // memory for this session (private mode), which the editor shows as not saved on the device.
  const [saveState, setSaveState] = useState<'saved' | 'memory'>(session.persistent ? 'saved' : 'memory');
  // True when the open table has changes that are not on the device; only then a reload can
  // lose work, so only then the beforeunload guard is installed.
  const [unsaved, setUnsaved] = useState(false);

  // Autosave every edit to the device and report whether the write landed there.
  const persist = (t: BasewaveTable, id: string | null): string => {
    const res = storage.save(t, id ?? undefined);
    tableIdRef.current = res.id;
    setSaveState(res.persistent ? 'saved' : 'memory');
    setUnsaved(!res.persistent);
    return res.id;
  };

  const handleLoadTable = (t: BasewaveTable) => {
    persist(t, null);
    setTable(t);
  };

  const handleOpenSaved = (s: StoredTable) => {
    storage.setLastOpen(s.id);
    tableIdRef.current = s.id;
    setTable(s.table);
  };

  const handleChangeTable = (t: BasewaveTable) => {
    persist(t, tableIdRef.current);
    setTable(t);
  };

  // Closing the editor keeps the saved copy on the device; the TableEditor confirms first.
  const handleClearTable = () => {
    storage.setLastOpen(null);
    tableIdRef.current = null;
    setTable(null);
    setUnsaved(false);
  };

  // Reload guard: only when there are unsaved (memory-only) changes.
  useEffect(() => {
    if (!unsaved) return;
    const guard = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', guard);
    return () => window.removeEventListener('beforeunload', guard);
  }, [unsaved]);
  // Rows is edited as text so it can be empty while typing; it is parsed and clamped on blur,
  // Enter and Generate. `rows` is the last valid value (an empty blur falls back to it).
  const [rows, setRows] = useState<number>(DEFAULT_ROWS);
  const [rowsDraft, setRowsDraft] = useState<string>(String(DEFAULT_ROWS));
  const commitRows = (): number => {
    const n = Math.floor(Number(rowsDraft));
    const next = rowsDraft.trim() !== '' && Number.isFinite(n) ? Math.max(1, Math.min(MAX_ROWS, n)) : rows;
    setRows(next);
    setRowsDraft(String(next));
    return next;
  };

  const handleGenerateMock = () => {
    setError(null);
    setCopied(false);
    if (!schemaInput.trim()) {
      setError('Please enter a schema or paste your data source');
      setResult(null);
      return;
    }

    const unreadable =
      'Basewave could not read this schema. Paste a TypeScript interface or type, a JSON Schema, sample JSON, or a GraphQL type.';
    // Parsing can throw on hostile input (deep nesting); it must surface as an error, never a blank app
    let imp: SchemaImport | null;
    try {
      imp = parseSchema(schemaInput);
    } catch {
      imp = null;
    }
    if (!imp) {
      setResult(null);
      setError(unreadable);
      return;
    }

    try {
      const rowCount = commitRows();
      // Object roots emit one record per row; array roots take the row count as their length
      const { data } = imp.config.root.type === 'object'
        ? generateMockRows(imp.config, { rows: rowCount })
        : generateMock(imp.config, { count: rowCount });
      setResult({
        code: toCode(imp, data),
        format: FORMAT_LABELS[imp.schemaType] ?? 'Schema',
        name: String(imp.config.name),
        unrecognized: imp.unrecognized.map(String),
      });
      setRunId((n) => n + 1);
    } catch {
      setResult(null);
      setError('Basewave read this schema but could not generate mock data for it.');
    }
  };

  const handleCopy = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setError('Copy failed. Select the code and copy it manually.');
    }
  };

  const unrecognizedNote = (fields: string[]) => {
    const shown = fields.slice(0, NOTE_LIMIT).join(', ');
    const more = fields.length > NOTE_LIMIT ? ` and ${fields.length - NOTE_LIMIT} more` : '';
    const noun = fields.length === 1 ? 'field was' : 'fields were';
    return `${fields.length} ${noun} not recognized and left out: ${shown}${more}.`;
  };

  return (
    <div className="mockwave-app">
      <header className="mockwave-header">
        <div className="header-row">
          <div className="brand">
            <h1>Basewave</h1>
            <span className="data-tag">Data</span>
          </div>
          {!embedded && (
            <div className="header-tools">
              <ThemeToggle />
              <HeaderMenu />
            </div>
          )}
        </div>
      </header>

      <main className="mockwave-main">
        <div className="bw-tabs" role="tablist" aria-label="Basewave Tools">
          <button
            type="button"
            role="tab"
            id="bw-tab-tables"
            aria-selected={tab === 'tables'}
            aria-controls="bw-panel-tables"
            className={`bw-tab${tab === 'tables' ? ' active' : ''}`}
            onClick={() => setTab('tables')}
          >
            Tables
          </button>
          <button
            type="button"
            role="tab"
            id="bw-tab-schema"
            aria-selected={tab === 'schema'}
            aria-controls="bw-panel-schema"
            className={`bw-tab${tab === 'schema' ? ' active' : ''}`}
            onClick={() => setTab('schema')}
          >
            Schema to Mock
          </button>
        </div>

        {tab === 'tables' && (
          <div role="tabpanel" id="bw-panel-tables" aria-labelledby="bw-tab-tables">
            {table ? (
              <TableEditor
                table={table}
                onLoad={handleLoadTable}
                onChange={handleChangeTable}
                onClear={handleClearTable}
                saveState={saveState}
              />
            ) : (
              <HomeTables
                saved={storage.loadAll()}
                persistent={storage.persistent}
                onOpenSaved={handleOpenSaved}
                onLoad={handleLoadTable}
              />
            )}
          </div>
        )}

        {tab === 'schema' && (
          <div role="tabpanel" id="bw-panel-schema" aria-labelledby="bw-tab-schema" className="bw-schema">
        <section className="import-panel" aria-labelledby="import-heading">
          <div className="panel-head">
            <h2 id="import-heading">Import Your Schema</h2>
          </div>
          <p>
            Paste your data schema, TypeScript interface, or JSON structure below.
            Basewave will generate realistic mock data that matches your structure.
          </p>

          <div className="example-row" role="group" aria-label="Start from an example">
            <span className="example-label">Start from</span>
            {SCHEMA_EXAMPLES.map((ex) => (
              <button
                key={ex.id}
                type="button"
                className="chip"
                onClick={() => {
                  setSchemaInput(ex.text);
                  setError(null);
                }}
              >
                {ex.label}
              </button>
            ))}
          </div>

          <textarea
            value={schemaInput}
            onChange={(e) => setSchemaInput(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                e.preventDefault();
                handleGenerateMock();
              }
            }}
            aria-label="Schema"
            spellCheck={false}
            placeholder={`Paste your schema here, e.g.:

// TypeScript interface
interface User {
  id: string;
  name: string;
  email: string;
  age: number;
  isActive: boolean;
  createdAt: Date;
}

// Or JSON Schema
{
  "type": "object",
  "properties": {
    "id": { "type": "string" },
    "name": { "type": "string" }
  }
}`}
            rows={12}
          />

          {error && <div className="error" role="alert">{error}</div>}

          <div className="qw-rows">
            <label className="example-label" htmlFor="bw-rows">Rows</label>
            <input
              id="bw-rows"
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_ROWS}
              value={rowsDraft}
              onChange={(e) => setRowsDraft(e.target.value)}
              onBlur={commitRows}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey) {
                  e.preventDefault();
                  commitRows();
                }
              }}
            />
            <button
              type="button"
              className="qw-clear"
              onClick={() => {
                setSchemaInput('');
                setError(null);
              }}
              disabled={!schemaInput}
            >
              Clear
            </button>
          </div>

          <div className="import-actions">
            <button
              className="primary-btn"
              onClick={handleGenerateMock}
              disabled={!schemaInput.trim()}
            >
              Generate Mock Data
            </button>
          </div>
        </section>

        {result && (
          <ResultBoundary key={runId}>
            <section className="export-panel">
              <div className="panel-head">
                <h2>Generated Mock</h2>
              </div>
              <p className="detected">
                Detected {result.format}: <code>{result.name}</code>
              </p>
              {result.unrecognized.length > 0 && (
                <p className="note">{unrecognizedNote(result.unrecognized)}</p>
              )}
              <div className="tabs">
                <button className="tab active">Code</button>
                <button className="tab" disabled title="Coming Soon">Diff</button>
              </div>
              <pre className="code-output">{result.code}</pre>
              <div className="copy-actions">
                <button className="btn" onClick={handleCopy}>
                  {copied ? 'Copied' : 'Copy Mock Code'}
                </button>
                <button className="btn" disabled title="Coming Soon">
                  Copy Diff
                </button>
              </div>
            </section>
          </ResultBoundary>
        )}
          </div>
        )}
      </main>

      <footer className="mockwave-footer">
        {/* Basewave ships as a free preview: every feature works with no account or purchase. */}
        <p>
          About: free preview, part of WaveRider.{' '}
          {storage.persistent ? 'Tables save on this device.' : 'Tables are not saved on this device in this browser.'}
        </p>
      </footer>

      {/* Liv is the shared floating bubble (design-system LivDock). The footer reserves its lane. */}
      <BasewaveLiv />
    </div>
  );
}
