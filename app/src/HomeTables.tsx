import { blankTable, getSampleTable, SAMPLE_TABLES, type BasewaveTable } from '../../engine/src';
import type { StoredTable } from './tableStorage';

function editedLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return 'edited today';
  return `edited ${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
}

function plural(n: number, one: string): string {
  return `${n} ${one}${n === 1 ? '' : 's'}`;
}

/** Tables tab home: saved tables first (On This Device), samples second. Shown when no table is open. */
export default function HomeTables({
  saved,
  persistent,
  onOpenSaved,
  onLoad,
}: {
  saved: StoredTable[];
  persistent: boolean;
  onOpenSaved: (t: StoredTable) => void;
  onLoad: (t: BasewaveTable) => void;
}) {
  return (
    <section className="table-panel home-tables" aria-label="Tables">
      {saved.length > 0 && (
        <>
          <div className="home-sec">
            <h2>Your Tables</h2>
            <span>{persistent ? 'On This Device' : 'This Session Only'}</span>
          </div>
          <ul className="home-list">
            {saved.map((s) => (
              <li key={s.id}>
                <button type="button" className="home-row" onClick={() => onOpenSaved(s)}>
                  <span className="home-row-name">
                    {s.name || 'Untitled Table'}
                    <small>
                      {plural(s.table.columns.length, 'column')}, {plural(s.table.rows.length, 'row')}
                      {editedLabel(s.updatedAt) ? `, ${editedLabel(s.updatedAt)}` : ''}
                    </small>
                  </span>
                  <span className="home-chev" aria-hidden="true">&rsaquo;</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="home-sec">
        <h2>Start From a Sample</h2>
      </div>
      <ul className="home-list">
        {SAMPLE_TABLES.map((s) => (
          <li key={s.id}>
            <button
              type="button"
              className="home-row"
              onClick={() => onLoad(getSampleTable(s.id) ?? blankTable())}
            >
              <span className="home-row-name">
                {s.label}
                <small>{s.description}</small>
              </span>
              <span className="home-chev" aria-hidden="true">+</span>
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className="primary-btn home-blank" onClick={() => onLoad(blankTable())}>
        Start Blank Table
      </button>
    </section>
  );
}
