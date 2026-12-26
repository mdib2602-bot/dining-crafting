import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../../shared/api';
import type { RecipeLine, RecipeOverview, RecipeSupply } from '../../shared/types';

type Target = {
  kind: 'variant' | 'addon';
  id: number;
  title: string;
  subtitle: string;
  perLabel: string;
};

type DraftLine = {
  key: string;
  supplyId: string;
  amount: string;
  unit: string;
  archivedName?: string;
};

const LITER_UNITS = ['liters', 'liter', 'l'];

function unitChoices(unit: string): string[] {
  const u = unit.toLowerCase();
  if (u === 'kg') return [unit, 'g'];
  if (LITER_UNITS.includes(u)) return [unit, 'ml'];
  return [unit];
}

function toSupplyUnit(amount: number, chosen: string, supplyUnit: string): number {
  const u = supplyUnit.toLowerCase();
  if (chosen === 'g' && u === 'kg') return amount / 1000;
  if (chosen === 'ml' && LITER_UNITS.includes(u)) return amount / 1000;
  return amount;
}

function fromSupplyUnit(quantity: number, supplyUnit: string): { amount: string; unit: string } {
  const u = supplyUnit.toLowerCase();
  if (quantity < 1 && u === 'kg') return { amount: String(Math.round(quantity * 1000)), unit: 'g' };
  if (quantity < 1 && LITER_UNITS.includes(u)) return { amount: String(Math.round(quantity * 1000)), unit: 'ml' };
  return { amount: String(quantity), unit: supplyUnit };
}

function formatQuantity(line: RecipeLine): string {
  const d = fromSupplyUnit(line.quantity, line.unit);
  return `${d.amount} ${d.unit}`;
}

function capacity(lines: RecipeLine[], supplies: Map<string, RecipeSupply>): { count: number; limiting: string } | null {
  let best: { count: number; limiting: string } | null = null;
  for (const line of lines) {
    if (line.archived || line.quantity <= 0) continue;
    const supply = supplies.get(line.inventoryItemId);
    if (!supply) continue;
    const count = Math.floor(supply.storage_quantity / line.quantity + 1e-9);
    if (!best || count < best.count) best = { count, limiting: supply.name };
  }
  return best;
}

const keyOf = (kind: 'variant' | 'addon', id: number) => `${kind === 'variant' ? 'v' : 'a'}:${id}`;

export function RecipeEditor({ token }: { token: string }) {
  const [data, setData] = useState<RecipeOverview | null>(null);
  const [mode, setMode] = useState<'variant' | 'addon'>('variant');
  const [search, setSearch] = useState('');
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [target, setTarget] = useState<Target | null>(null);
  const [draft, setDraft] = useState<DraftLine[]>([]);
  const [copyFrom, setCopyFrom] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await apiFetch<RecipeOverview>('/api/recipes', { token }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load recipes.');
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  const supplyMap = useMemo(() => new Map((data?.supplies ?? []).map(s => [s.id, s])), [data]);

  const supplyGroups = useMemo(() => {
    const groups = new Map<string, RecipeSupply[]>();
    for (const s of data?.supplies ?? []) {
      const list = groups.get(s.product_type) ?? [];
      list.push(s);
      groups.set(s.product_type, list);
    }
    return [...groups.entries()];
  }, [data]);

  const linesByTarget = useMemo(() => {
    const map = new Map<string, RecipeLine[]>();
    for (const line of data?.lines ?? []) {
      const key = line.variantId != null ? keyOf('variant', line.variantId) : keyOf('addon', line.addonId ?? 0);
      const list = map.get(key) ?? [];
      list.push(line);
      map.set(key, list);
    }
    return map;
  }, [data]);

  const targets = useMemo<Target[]>(() => {
    if (!data) return [];
    if (mode === 'variant') {
      return data.dishes.map(d => ({
        kind: 'variant' as const,
        id: d.id,
        title: d.name,
        subtitle: `${d.size} \u00b7 ${d.craft_base ? 'Craft base' : d.category}`,
        perLabel: 'per portion'
      }));
    }
    return data.addons.map(a => ({
      kind: 'addon' as const,
      id: a.id,
      title: a.name,
      subtitle: `${a.section} \u00b7 serving \u2248 ${a.servingGrams} g`,
      perLabel: `per serving (\u2248 ${a.servingGrams} g)`
    }));
  }, [data, mode]);

  const visibleTargets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return targets.filter(t => {
      if (onlyMissing && (linesByTarget.get(keyOf(t.kind, t.id))?.length ?? 0) > 0) return false;
      if (q && !t.title.toLowerCase().includes(q) && !t.subtitle.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [targets, search, onlyMissing, linesByTarget]);

  const coveredCount = targets.filter(t => (linesByTarget.get(keyOf(t.kind, t.id))?.length ?? 0) > 0).length;

  const copyOptions = useMemo(
    () =>
      targets.filter(
        t => t.id !== target?.id && (linesByTarget.get(keyOf(t.kind, t.id))?.length ?? 0) > 0
      ),
    [targets, target, linesByTarget]
  );

  function draftFromLines(lines: RecipeLine[]): DraftLine[] {
    return lines.map(line => {
      if (line.archived) {
        return { key: line.id, supplyId: line.inventoryItemId, amount: '', unit: line.unit, archivedName: line.supplyName };
      }
      const shown = fromSupplyUnit(line.quantity, line.unit);
      return { key: line.id, supplyId: line.inventoryItemId, amount: shown.amount, unit: shown.unit };
    });
  }

  function startEdit(t: Target) {
    setTarget(t);
    setDraft(draftFromLines(linesByTarget.get(keyOf(t.kind, t.id)) ?? []));
    setCopyFrom('');
    setError('');
    setNotice('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function applyCopy(value: string) {
    setCopyFrom(value);
    if (!value) return;
    const source = copyOptions.find(t => keyOf(t.kind, t.id) === value);
    if (!source) return;
    const lines = (linesByTarget.get(keyOf(source.kind, source.id)) ?? []).filter(l => !l.archived);
    setDraft(draftFromLines(lines).map((row, i) => ({ ...row, key: `copy-${i}-${row.supplyId}` })));
  }

  function updateRow(key: string, patch: Partial<DraftLine>) {
    setDraft(rows => rows.map(r => (r.key === key ? { ...r, ...patch } : r)));
  }

  function addRow() {
    const firstFree = (data?.supplies ?? []).find(s => !draft.some(r => r.supplyId === s.id));
    if (!firstFree) {
      setError('Every supply is already in this recipe.');
      return;
    }
    setDraft(rows => [
      ...rows,
      { key: `new-${Date.now()}-${rows.length}`, supplyId: firstFree.id, amount: '', unit: unitChoices(firstFree.unit)[0] }
    ]);
  }

  function changeSupply(key: string, supplyId: string) {
    const supply = supplyMap.get(supplyId);
    updateRow(key, { supplyId, unit: supply ? unitChoices(supply.unit)[0] : '' });
  }

  async function save() {
    if (!target) return;
    const lines: { inventoryItemId: string; quantity: number }[] = [];
    const seen = new Set<string>();
    for (const row of draft) {
      if (row.archivedName) continue;
      const supply = supplyMap.get(row.supplyId);
      const amount = Number(row.amount);
      if (!supply || !Number.isFinite(amount) || amount <= 0) {
        setError('Choose a supply and enter a quantity above zero on every line.');
        return;
      }
      if (seen.has(row.supplyId)) {
        setError(`"${supply.name}" appears twice. Use one line per supply.`);
        return;
      }
      seen.add(row.supplyId);
      lines.push({ inventoryItemId: row.supplyId, quantity: toSupplyUnit(amount, row.unit, supply.unit) });
    }
    setBusy(true);
    setError('');
    try {
      await apiFetch<void>(`/api/recipes/${target.kind}/${target.id}`, { method: 'PUT', token, body: { lines } });
      setNotice(
        lines.length
          ? `Saved recipe for "${target.title}" (${lines.length} supply line${lines.length === 1 ? '' : 's'}).`
          : `Cleared the recipe for "${target.title}".`
      );
      setTarget(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the recipe.');
    } finally {
      setBusy(false);
    }
  }

  if (!data) {
    return (
      <article className="status-card">
        <h2>{error || 'Loading recipes...'}</h2>
      </article>
    );
  }

  return (
    <div className="stack">
      {error && (
        <div className="error-banner" role="alert">
          <span>{error}</span>
          <button type="button" className="retry-btn" onClick={() => setError('')}>
            Dismiss
          </button>
        </div>
      )}
      {notice && (
        <div className="notice-banner" role="status">
          <span>{notice}</span>
          <button type="button" className="ghost-light-btn" onClick={() => setNotice('')}>
            Dismiss
          </button>
        </div>
      )}

      {target && (
        <article className="panel-card alert-panel">
          <p className="eyebrow">EDIT RECIPE</p>
          <h2>{target.title}</h2>
          <p className="muted small">
            {target.subtitle}. Enter the raw supplies used <strong>{target.perLabel}</strong>. They are deducted from
            storage automatically when the kitchen starts preparing an order.
          </p>

          {copyOptions.length > 0 && (
            <label className="small" style={{ display: 'block', margin: '10px 0' }}>
              Copy from another recipe
              <select value={copyFrom} onChange={e => applyCopy(e.target.value)}>
                <option value="">Choose a recipe to copy...</option>
                {copyOptions.map(t => (
                  <option key={keyOf(t.kind, t.id)} value={keyOf(t.kind, t.id)}>
                    {t.title} ({t.subtitle})
                  </option>
                ))}
              </select>
            </label>
          )}

          {draft.length === 0 ? (
            <p className="muted small" style={{ margin: '10px 0' }}>
              No supplies yet. Add the first one below.
            </p>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Supply</th>
                    <th>Quantity {target.perLabel}</th>
                    <th>In storage</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {draft.map(row => {
                    const supply = supplyMap.get(row.supplyId);
                    if (row.archivedName) {
                      return (
                        <tr key={row.key}>
                          <td>
                            <strong>{row.archivedName}</strong> <span className="badge red">Archived</span>
                          </td>
                          <td className="muted small">Removed when you save</td>
                          <td />
                          <td>
                            <button
                              type="button"
                              className="danger-btn"
                              onClick={() => setDraft(rows => rows.filter(r => r.key !== row.key))}
                            >
                              Remove
                            </button>
                          </td>
                        </tr>
                      );
                    }
                    return (
                      <tr key={row.key}>
                        <td>
                          <select value={row.supplyId} onChange={e => changeSupply(row.key, e.target.value)}>
                            {supplyGroups.map(([type, list]) => (
                              <optgroup key={type} label={type}>
                                {list.map(s => (
                                  <option
                                    key={s.id}
                                    value={s.id}
                                    disabled={s.id !== row.supplyId && draft.some(r => r.supplyId === s.id)}
                                  >
                                    {s.name}
                                  </option>
                                ))}
                              </optgroup>
                            ))}
                          </select>
                        </td>
                        <td>
                          <div className="inline-actions">
                            <input
                              type="number"
                              step="any"
                              min="0"
                              style={{ width: 110 }}
                              value={row.amount}
                              placeholder="e.g. 150"
                              onChange={e => updateRow(row.key, { amount: e.target.value })}
                            />
                            <select value={row.unit} onChange={e => updateRow(row.key, { unit: e.target.value })}>
                              {unitChoices(supply?.unit ?? row.unit).map(u => (
                                <option key={u} value={u}>
                                  {u}
                                </option>
                              ))}
                            </select>
                          </div>
                        </td>
                        <td>
                          {supply ? (
                            <>
                              {supply.storage_quantity} {supply.unit}
                            </>
                          ) : (
                            '-'
                          )}
                        </td>
                        <td>
                          <button
                            type="button"
                            className="danger-btn"
                            onClick={() => setDraft(rows => rows.filter(r => r.key !== row.key))}
                          >
                            Remove
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div className="inline-actions" style={{ marginTop: 12 }}>
            <button type="button" className="ghost-btn" onClick={addRow} disabled={busy}>
              + Add supply
            </button>
            <button type="button" disabled={busy} onClick={() => void save()}>
              {busy ? 'Saving...' : 'Save recipe'}
            </button>
            <button type="button" className="ghost-btn" disabled={busy} onClick={() => setTarget(null)}>
              Cancel
            </button>
          </div>
        </article>
      )}

      <article className="panel-card">
        <div className="catalog-head">
          <div>
            <p className="eyebrow">RECIPES &amp; AUTOMATIC STOCK USE</p>
            <h2>
              {mode === 'variant' ? 'Dishes & craft bases' : 'Craft ingredients'} ({coveredCount}/{targets.length} have a
              recipe)
            </h2>
          </div>
          <input
            type="text"
            placeholder="Search by name..."
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>

        <div className="catalog-filters">
          <button type="button" aria-pressed={mode === 'variant'} onClick={() => setMode('variant')}>
            Dishes &amp; Craft Bases
          </button>
          <button type="button" aria-pressed={mode === 'addon'} onClick={() => setMode('addon')}>
            Craft Ingredients
          </button>
          <button type="button" aria-pressed={onlyMissing} onClick={() => setOnlyMissing(v => !v)}>
            Missing recipe only
          </button>
          <button type="button" className="ghost-btn" onClick={() => void load()}>
            Refresh stock
          </button>
        </div>

        {visibleTargets.length === 0 ? (
          <p className="muted small">Nothing matches your filter.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{mode === 'variant' ? 'Dish' : 'Ingredient'}</th>
                  <th>Recipe</th>
                  <th>{mode === 'variant' ? 'Portions possible' : 'Servings possible'}</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {visibleTargets.map(t => {
                  const lines = linesByTarget.get(keyOf(t.kind, t.id)) ?? [];
                  const cap = capacity(lines, supplyMap);
                  const editing = target?.kind === t.kind && target.id === t.id;
                  return (
                    <tr key={keyOf(t.kind, t.id)} style={editing ? { outline: '1px solid #d4a24c' } : undefined}>
                      <td>
                        <strong>{t.title}</strong>
                        <div className="muted small">{t.subtitle}</div>
                      </td>
                      <td>
                        {lines.length === 0 ? (
                          <span className="badge yellow">No recipe</span>
                        ) : (
                          <div className="muted small">
                            {lines.map(l => (
                              <div key={l.id}>
                                {l.supplyName}: <strong>{formatQuantity(l)}</strong>
                                {l.archived && <span className="badge red"> archived</span>}
                              </div>
                            ))}
                          </div>
                        )}
                      </td>
                      <td>
                        {cap ? (
                          <>
                            <span className={`badge ${cap.count <= 0 ? 'red' : cap.count <= 5 ? 'yellow' : 'green'}`}>
                              {cap.count}
                            </span>
                            <div className="muted small">limited by {cap.limiting}</div>
                          </>
                        ) : (
                          <span className="muted small">-</span>
                        )}
                      </td>
                      <td>
                        <button type="button" className="ghost-btn" onClick={() => startEdit(t)}>
                          {lines.length ? 'Edit recipe' : 'Add recipe'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </article>
    </div>
  );
}
