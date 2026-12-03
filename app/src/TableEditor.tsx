/**
 * Basewave table editor: the data module's first-screen feature. Load a sample data set
 * (or start blank), edit columns (name + Text/Number/Boolean/Date) and rows inline, and
 * copy the contract output (column schema with the rows) as code for Fluxwave.
 *
 * Mobile-first: the table scrolls inside its own container, never the page.
 */

import { useState } from 'react';
import {
  addColumn,
  checkBasewaveTable,
  COLUMN_LABELS,
  COLUMN_TYPES,
  isInvalidCell,
  removeColumn,
  renameColumn,
  serializeTable,
  setCell,
  setColumnType,
  typedCellValue,
  blankTable,
  getSampleTable,
  SAMPLE_TABLES,
  type BasewaveTable,
  type ColumnType,
} from '../../engine/src';

interface Props {
  table: BasewaveTable | null;
  onLoad: (t: BasewaveTable) => void;
  onChange: (t: BasewaveTable) => void;
  onClear: () => void;
  /** Autosave result for the open table: 'saved' on the device, 'memory' only for this session. */
  saveState: 'saved' | 'memory' | null;
}

function displayTyped(value: unknown, type: ColumnType): string {
  if (type === 'boolean') return value ? 'True' : 'False';
  return String(value);
}

interface CellProps {
  value: unknown;
  type: ColumnType;
  label: string;
  /** The kept raw value does not fit the column's current type (a type change never deletes it). */
  invalid: boolean;
  onCommit: (v: unknown) => void;
}

/** One inline-editable cell: a button that opens an input on click or Enter. The cell keeps the
 *  raw entered value; the shown text and the invalid flag are derived from it. */
function Cell({ value, type, label, invalid, onCommit }: CellProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');

  const start = () => {
    setDraft(value === undefined || value === null ? '' : String(value));
    setEditing(true);
  };

  // Editing commits the raw entered text as the cell's new source of truth.
  const commit = () => {
    onCommit(draft === '' ? undefined : draft);
    setEditing(false);
  };

  if (!editing) {
    const typed = typedCellValue(type, value);
    const shown =
      typed !== undefined ? displayTyped(typed, type) : value === undefined || value === null ? '' : String(value);
    return (
      <button
        type="button"
        className={invalid ? 'cell cell-invalid' : 'cell'}
        aria-label={label}
        aria-invalid={invalid || undefined}
        title={invalid ? `${label}: ${shown} (not a valid ${COLUMN_LABELS[type]} value, kept as-is)` : `${label}: ${shown}`}
        onClick={start}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            start();
          }
        }}
      >
        {shown}
      </button>
    );
  }

  if (type === 'boolean') {
    const typed = typedCellValue(type, value);
    return (
      <select
        className="cell-input"
        aria-label={label}
        autoFocus
        value={typed === undefined ? '' : String(typed)}
        onChange={(e) => {
          onCommit(e.target.value === '' ? undefined : e.target.value);
          setEditing(false);
        }}
        onBlur={() => setEditing(false)}
      >
        <option value="">Blank</option>
        <option value="true">True</option>
        <option value="false">False</option>
      </select>
    );
  }

  const inputType = type === 'number' ? 'number' : type === 'date' ? 'date' : 'text';
  return (
    <input
      className="cell-input"
      aria-label={label}
      autoFocus
      type={inputType}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          commit();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          setEditing(false);
        }
      }}
    />
  );
}

export default function TableEditor({ table, onLoad, onChange, onClear, saveState }: Props) {
  const [copied, setCopied] = useState(false);
  // Close Table asks first: nothing is ever discarded without a confirm.
  const [confirmingClose, setConfirmingClose] = useState(false);
  // Row and column removes ask first too, in the same inline confirm style.
  const [pendingRemove, setPendingRemove] = useState<{ kind: 'row' | 'column'; index: number } | null>(null);

  if (!table) {
    return (
      <section className="import-panel table-panel">
        <h2>Table Editor</h2>
        <p>No table loaded. Load a sample data set or start a blank table, then edit it here.</p>
        <div className="sample-grid">
          {SAMPLE_TABLES.map((s) => (
            <button
              key={s.id}
              type="button"
              className="btn sample-btn"
              onClick={() => onLoad(getSampleTable(s.id) ?? blankTable())}
            >
              <span className="sample-label">{s.label}</span>
              <span className="sample-desc">{s.description}</span>
            </button>
          ))}
        </div>
        <button type="button" className="primary-btn" onClick={() => onLoad(blankTable())}>
          Start Blank Table
        </button>
      </section>
    );
  }

  const errors = checkBasewaveTable(table);
  const code = serializeTable(table);
  // While any cell is invalid, the Contract Output shows the banner state, not the code.
  const invalidCells = table.rows.reduce(
    (n, row) => n + table.columns.filter((col) => isInvalidCell(row[col.id], col.type)).length,
    0,
  );

  const addRow = () => onChange({ ...table, rows: [...table.rows, {}] });

  const removeRow = (ri: number) => onChange({ ...table, rows: table.rows.filter((_, i) => i !== ri) });

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // clipboard blocked; the output stays selectable for a manual copy
    }
  };

  return (
    <section className="import-panel table-panel">
      <h2>Table Editor</h2>
      <div className="table-toolbar">
        <label className="table-name">
          <span>Table Name</span>
          <input
            value={table.name}
            onChange={(e) => onChange({ ...table, name: e.target.value })}
            aria-label="Table name"
            spellCheck={false}
          />
        </label>
        <button type="button" className="btn" onClick={() => onChange(addColumn(table))}>
          Add Column
        </button>
        <button type="button" className="btn" onClick={addRow}>
          Add Row
        </button>
        {pendingRemove && (
          <div
            className="confirm-row"
            role="group"
            aria-label={pendingRemove.kind === 'row' ? 'Confirm removing the row' : 'Confirm removing the column'}
          >
            <span className="confirm-note">
              {pendingRemove.kind === 'row'
                ? `Remove row ${pendingRemove.index + 1}? Its values will be deleted.`
                : `Remove column ${table.columns[pendingRemove.index]?.name || pendingRemove.index + 1}? Its values in every row will be deleted.`}
            </span>
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => {
                const { kind, index } = pendingRemove;
                setPendingRemove(null);
                if (kind === 'row') removeRow(index);
                else onChange(removeColumn(table, index));
              }}
            >
              {pendingRemove.kind === 'row' ? 'Confirm Remove Row' : 'Confirm Remove Column'}
            </button>
            <button type="button" className="btn" onClick={() => setPendingRemove(null)}>
              Keep It
            </button>
          </div>
        )}
        {confirmingClose ? (
          <div className="confirm-row" role="group" aria-label="Confirm closing the table">
            <span className="confirm-note">
              {saveState === 'memory'
                ? 'Close this table? It is not saved on this device and will be lost.'
                : 'Close this table? Your edits are saved on this device.'}
            </span>
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => {
                setConfirmingClose(false);
                setPendingRemove(null);
                onClear();
              }}
            >
              Confirm Close
            </button>
            <button type="button" className="btn" onClick={() => setConfirmingClose(false)}>
              Keep Editing
            </button>
          </div>
        ) : (
          <button type="button" className="btn" onClick={() => setConfirmingClose(true)}>
            Close Table
          </button>
        )}
        <span
          className={saveState === 'memory' ? 'save-state save-state-unsaved' : 'save-state'}
          aria-live="polite"
        >
          {saveState === 'memory' ? 'Not Saved on This Device' : 'Saved'}
        </span>
      </div>

      {errors.length > 0 && (
        <div className="error" role="alert">
          {errors.map((e, i) => (
            <div key={`${i}-${e}`}>{e}</div>
          ))}
        </div>
      )}

      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              {table.columns.map((col, ci) => (
                <th key={col.id} scope="col">
                  <div className="th-inner">
                    <input
                      className="col-name"
                      value={col.name}
                      aria-label={`Column ${ci + 1} name`}
                      spellCheck={false}
                      onChange={(e) => onChange(renameColumn(table, ci, e.target.value))}
                    />
                    <select
                      className="col-type"
                      value={col.type}
                      aria-label={`Column ${ci + 1} type`}
                      onChange={(e) => onChange(setColumnType(table, ci, e.target.value as ColumnType))}
                    >
                      {COLUMN_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {COLUMN_LABELS[t]}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="btn btn-sm"
                      aria-label={`Remove column ${col.name || ci + 1}`}
                      onClick={() => setPendingRemove({ kind: 'column', index: ci })}
                    >
                      Remove
                    </button>
                  </div>
                </th>
              ))}
              <th className="row-actions-head">
                <span className="visually-hidden">Row Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {table.rows.length === 0 && (
              <tr>
                <td className="empty-rows" colSpan={Math.max(table.columns.length, 1) + 1}>
                  No rows yet. Use Add Row.
                </td>
              </tr>
            )}
            {table.rows.map((row, ri) => (
              <tr key={ri}>
                {table.columns.map((col, ci) => (
                  <td key={col.id}>
                    <Cell
                      value={row[col.id]}
                      type={col.type}
                      label={`Row ${ri + 1}, ${col.name || `column ${ci + 1}`}`}
                      invalid={isInvalidCell(row[col.id], col.type)}
                      onCommit={(v) => onChange(setCell(table, ri, ci, v))}
                    />
                  </td>
                ))}
                <td className="row-actions">
                  <button
                    type="button"
                    className="btn btn-sm"
                    aria-label={`Remove row ${ri + 1}`}
                    onClick={() => setPendingRemove({ kind: 'row', index: ri })}
                  >
                    Remove
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="hint">
        Click a cell, or focus it and press Enter, to edit. Enter commits, Esc cancels, Tab moves to the next
        control.
      </p>

      <h3 className="output-heading">Contract Output</h3>
      {invalidCells > 0 ? (
        <div className="error" role="alert">
          <div>
            {invalidCells} invalid cell{invalidCells === 1 ? '' : 's'}: the contract output is hidden until every
            cell fits its column type. Edit the cell or switch the column type back to fix it.
          </div>
        </div>
      ) : (
        <pre className="code-output">{code}</pre>
      )}
      <div className="copy-actions">
        <button type="button" className="btn" onClick={handleCopy} disabled={errors.length > 0}>
          {copied ? 'Copied' : 'Copy Table Code'}
        </button>
      </div>
    </section>
  );
}
