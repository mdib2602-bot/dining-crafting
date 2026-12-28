import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../../shared/api';
import { money } from '../../shared/format';
import type { RecipeLine, RecipeOverview, RecipeSupply } from '../../shared/types';

type RecipeSection = 'main' | 'craft' | 'addon';
type StatusFilter = 'all' | 'missing' | 'low';

type Target = {
  kind: 'variant' | 'addon';
  section: RecipeSection;
  groupKey: string;
  groupLabel: string;
  id: number;
  title: string;
  subtitle: string;
  perLabel: string;
  priceMinor: number;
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
  if (u === 'kg') return ['g', unit];
  if (LITER_UNITS.includes(u)) return ['ml', unit];
  return [unit];
}

function defaultUnitForSupply(unit: string): string {
  return unitChoices(unit)[0];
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

function presetAmountsForUnit(unit: string): string[] {
  const u = unit.toLowerCase();
  if (u === 'g') return ['50', '100', '150', '200'];
  if (u === 'ml') return ['25', '50', '100'];
  if (u === 'pcs' || u === 'pc' || u === 'unit' || u === 'units') return ['1', '2', '4'];
  return [];
}

function computeCapacityFromQty(
  entries: { supplyId: string; quantity: number }[],
  supplies: Map<string, RecipeSupply>
): { count: number; limiting: string } | null {
  let best: { count: number; limiting: string } | null = null;
  for (const e of entries) {
    if (e.quantity <= 0) continue;
    const supply = supplies.get(e.supplyId);
    if (!supply) continue;
    const count = Math.floor(supply.storage_quantity / e.quantity + 1e-9);
    if (!best || count < best.count) best = { count, limiting: supply.name };
  }
  return best;
}

function computeCostMinor(
  entries: { supplyId: string; quantity: number }[],
  supplies: Map<string, RecipeSupply>
): number {
  let total = 0;
  for (const e of entries) {
    if (e.quantity <= 0) continue;
    const supply = supplies.get(e.supplyId);
    if (!supply) continue;
    total += e.quantity * (supply.unit_cost_minor ?? 0);
  }
  return Math.round(total);
}

const keyOf = (kind: 'variant' | 'addon', id: number) => `${kind === 'variant' ? 'v' : 'a'}:${id}`;

export function RecipeEditor({ token, refreshTick = 0 }: { token: string; refreshTick?: number }) {
  const [data, setData] = useState<RecipeOverview | null>(null);
  const [section, setSection] = useState<RecipeSection>('main');
  const [subFilter, setSubFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [search, setSearch] = useState('');
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [draft, setDraft] = useState<DraftLine[]>([]);
  const [copyFrom, setCopyFrom] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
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
  }, [load, refreshTick]);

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

  const labelMaps = useMemo(() => {
    const craft = new Map((data?.craftStyles ?? []).map(s => [s.key, s.label]));
    const steps = new Map((data?.addonSections ?? []).map(s => [s.key, s.label]));
    const cats = new Map((data?.categories ?? []).map(c => [c.key, c.label]));
    return { craft, steps, cats };
  }, [data]);

  const allTargets = useMemo<Target[]>(() => {
    if (!data) return [];
    const main: Target[] = data.dishes
      .filter(d => !d.craft_base)
      .map(d => ({
        kind: 'variant',
        section: 'main',
        groupKey: d.category,
        groupLabel: labelMaps.cats.get(d.category) ?? d.category,
        id: d.id,
        title: d.name,
        subtitle: d.size,
        perLabel: 'per portion',
        priceMinor: Number(d.price ?? 0)
      }));
    const craft: Target[] = data.dishes
      .filter(d => Boolean(d.craft_base))
      .map(d => {
        const styleKey = d.craft_base ?? d.category;
        return {
          kind: 'variant',
          section: 'craft',
          groupKey: styleKey,
          groupLabel: labelMaps.craft.get(styleKey) ?? styleKey,
          id: d.id,
          title: d.name,
          subtitle: d.size,
          perLabel: 'per base',
          priceMinor: Number(d.price ?? 0)
        };
      });
    const addons: Target[] = data.addons.map(a => ({
      kind: 'addon',
      section: 'addon',
      groupKey: a.section,
      groupLabel: labelMaps.steps.get(a.section) ?? a.section,
      id: a.id,
      title: a.name,
      subtitle: `≈ ${a.servingGrams} g serving`,
      perLabel: `per serving (≈ ${a.servingGrams} g)`,
      priceMinor: Number(a.price ?? 0)
    }));
    return [...main, ...craft, ...addons];
  }, [data, labelMaps]);

  const sectionTargets = useMemo(() => {
    return {
      main: allTargets.filter(t => t.section === 'main'),
      craft: allTargets.filter(t => t.section === 'craft'),
      addon: allTargets.filter(t => t.section === 'addon')
    };
  }, [allTargets]);

  const currentSectionList = sectionTargets[section];

  const subTabs = useMemo(() => {
    const order =
      section === 'main'
        ? (data?.categories ?? [])
        : section === 'craft'
          ? (data?.craftStyles ?? [])
          : (data?.addonSections ?? []);
    const counts = new Map<string, { label: string; total: number; covered: number }>();
    for (const o of order) {
      counts.set(o.key, { label: o.label, total: 0, covered: 0 });
    }
    for (const t of currentSectionList) {
      const existing = counts.get(t.groupKey) ?? { label: t.groupLabel, total: 0, covered: 0 };
      existing.total += 1;
      if ((linesByTarget.get(keyOf(t.kind, t.id))?.length ?? 0) > 0) existing.covered += 1;
      counts.set(t.groupKey, existing);
    }
    return [...counts.entries()]
      .filter(([, meta]) => meta.total > 0)
      .map(([key, meta]) => ({ key, ...meta }));
  }, [data, section, currentSectionList, linesByTarget]);

  // Keep selected sub-session valid whenever switching top sections
  useEffect(() => {
    if (subFilter === 'all') return;
    if (subTabs.length > 0 && !subTabs.some(s => s.key === subFilter)) {
      setSubFilter(subTabs[0].key);
    }
  }, [section, subTabs, subFilter]);

  const activeSubKey = subFilter || subTabs[0]?.key || 'all';
  const activeSubLabel =
    activeSubKey === 'all'
      ? section === 'main'
        ? 'All Main Dishes'
        : section === 'craft'
          ? 'All Craft Bases'
          : 'All Craft Ingredients'
      : subTabs.find(s => s.key === activeSubKey)?.label ?? activeSubKey;

  const globalStats = useMemo(() => {
    let covered = 0;
    let missing = 0;
    let low = 0;
    for (const t of allTargets) {
      const lines = (linesByTarget.get(keyOf(t.kind, t.id)) ?? []).filter(l => !l.archived);
      if (lines.length === 0) {
        missing += 1;
      } else {
        covered += 1;
        const cap = computeCapacityFromQty(
          lines.map(l => ({ supplyId: l.inventoryItemId, quantity: l.quantity })),
          supplyMap
        );
        if (cap && cap.count <= 5) low += 1;
      }
    }
    return {
      total: allTargets.length,
      covered,
      missing,
      low,
      pct: allTargets.length > 0 ? Math.round((covered / allTargets.length) * 100) : 0
    };
  }, [allTargets, linesByTarget, supplyMap]);

  const sectionCovered = (sec: RecipeSection) =>
    sectionTargets[sec].filter(t => (linesByTarget.get(keyOf(t.kind, t.id))?.length ?? 0) > 0).length;

  const visibleTargets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return currentSectionList.filter(t => {
      if (activeSubKey !== 'all' && t.groupKey !== activeSubKey) return false;
      const lines = (linesByTarget.get(keyOf(t.kind, t.id)) ?? []).filter(l => !l.archived);
      if (statusFilter === 'missing' && lines.length > 0) return false;
      if (statusFilter === 'low') {
        if (lines.length === 0) return false;
        const cap = computeCapacityFromQty(
          lines.map(l => ({ supplyId: l.inventoryItemId, quantity: l.quantity })),
          supplyMap
        );
        if (!cap || cap.count > 5) return false;
      }
      if (q && !t.title.toLowerCase().includes(q) && !t.subtitle.toLowerCase().includes(q) && !t.groupLabel.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [currentSectionList, activeSubKey, statusFilter, search, linesByTarget, supplyMap]);

  const editingTarget = useMemo(
    () => (editingKey ? allTargets.find(t => keyOf(t.kind, t.id) === editingKey) ?? null : null),
    [editingKey, allTargets]
  );

  const copyGroups = useMemo(() => {
    if (!editingTarget) return { sameGroup: [] as Target[], other: [] as Target[] };
    const candidates = allTargets.filter(
      t =>
        t.section === editingTarget.section &&
        keyOf(t.kind, t.id) !== editingKey &&
        (linesByTarget.get(keyOf(t.kind, t.id))?.some(l => !l.archived) ?? false)
    );
    return {
      sameGroup: candidates.filter(t => t.groupKey === editingTarget.groupKey),
      other: candidates.filter(t => t.groupKey !== editingTarget.groupKey)
    };
  }, [allTargets, editingTarget, editingKey, linesByTarget]);

  const draftPreview = useMemo(() => {
    if (!editingTarget) return { costMinor: 0, marginPct: null as number | null, cap: null as { count: number; limiting: string } | null };
    const entries: { supplyId: string; quantity: number }[] = [];
    for (const row of draft) {
      if (row.archivedName) continue;
      const supply = supplyMap.get(row.supplyId);
      const amount = Number(row.amount);
      if (!supply || !Number.isFinite(amount) || amount <= 0) continue;
      entries.push({ supplyId: row.supplyId, quantity: toSupplyUnit(amount, row.unit, supply.unit) });
    }
    const costMinor = computeCostMinor(entries, supplyMap);
    const marginPct =
      editingTarget.priceMinor > 0 ? Math.round(((editingTarget.priceMinor - costMinor) / editingTarget.priceMinor) * 1000) / 10 : null;
    const cap = computeCapacityFromQty(entries, supplyMap);
    return { costMinor, marginPct, cap };
  }, [draft, supplyMap, editingTarget]);

  function draftFromLines(lines: RecipeLine[]): DraftLine[] {
    return lines.map(line => {
      if (line.archived) {
        return { key: line.id, supplyId: line.inventoryItemId, amount: '', unit: line.unit, archivedName: line.supplyName };
      }
      const shown = fromSupplyUnit(line.quantity, line.unit);
      return { key: line.id, supplyId: line.inventoryItemId, amount: shown.amount, unit: shown.unit };
    });
  }

  function toggleEdit(t: Target) {
    const k = keyOf(t.kind, t.id);
    if (editingKey === k) {
      setEditingKey(null);
      setConfirmClear(false);
      return;
    }
    setEditingKey(k);
    setDraft(draftFromLines(linesByTarget.get(k) ?? []));
    setCopyFrom('');
    setConfirmClear(false);
    setError('');
    setNotice('');
  }

  function applyCopy(value: string) {
    setCopyFrom(value);
    if (!value) return;
    const source = allTargets.find(t => keyOf(t.kind, t.id) === value);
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
      {
        key: `new-${Date.now()}-${rows.length}`,
        supplyId: firstFree.id,
        amount: '',
        unit: defaultUnitForSupply(firstFree.unit)
      }
    ]);
  }

  function changeSupply(key: string, supplyId: string) {
    const supply = supplyMap.get(supplyId);
    updateRow(key, { supplyId, unit: supply ? defaultUnitForSupply(supply.unit) : '' });
  }

  async function save(clearAll = false) {
    if (!editingTarget) return;
    const lines: { inventoryItemId: string; quantity: number }[] = [];
    if (!clearAll) {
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
    }
    setBusy(true);
    setError('');
    try {
      await apiFetch<void>(`/api/recipes/${editingTarget.kind}/${editingTarget.id}`, {
        method: 'PUT',
        token,
        body: { lines }
      });
      setNotice(
        lines.length
          ? `Saved recipe for "${editingTarget.title}" (${lines.length} supply line${lines.length === 1 ? '' : 's'}).`
          : `Cleared the recipe for "${editingTarget.title}".`
      );
      setEditingKey(null);
      setConfirmClear(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the recipe.');
    } finally {
      setBusy(false);
    }
  }

  function switchSection(next: RecipeSection) {
    setSection(next);
    setSubFilter('');
    setEditingKey(null);
    setConfirmClear(false);
    setSearch('');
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

      {/* Summary KPI strip */}
      <div className="summary-strip" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
        <article
          className="stat-card"
          style={{ cursor: 'pointer' }}
          onClick={() => setStatusFilter('all')}
        >
          <p className="eyebrow">LINKED RECIPES</p>
          <strong>
            {globalStats.covered} / {globalStats.total}
          </strong>
          <span className="muted small">{globalStats.pct}% connected to stock</span>
        </article>
        <article
          className="stat-card"
          style={{ cursor: 'pointer', outline: statusFilter === 'missing' ? '1px solid #d4af63' : undefined }}
          onClick={() => setStatusFilter(prev => (prev === 'missing' ? 'all' : 'missing'))}
        >
          <p className="eyebrow">MISSING RECIPES</p>
          <strong>{globalStats.missing}</strong>
          <span className="muted small">{statusFilter === 'missing' ? 'Filtering missing' : 'Click to show missing'}</span>
        </article>
        <article
          className="stat-card"
          style={{ cursor: 'pointer', outline: statusFilter === 'low' ? '1px solid #d4af63' : undefined }}
          onClick={() => setStatusFilter(prev => (prev === 'low' ? 'all' : 'low'))}
        >
          <p className="eyebrow">LOW STOCK (≤ 5)</p>
          <strong>{globalStats.low}</strong>
          <span className="muted small">{statusFilter === 'low' ? 'Filtering low stock' : 'Click to check alerts'}</span>
        </article>
      </div>

      {/* Top 3 independent sessions */}
      <div className="catalog-filters" role="tablist" aria-label="Recipe sections" style={{ marginBottom: 0 }}>
        <button type="button" aria-pressed={section === 'main'} onClick={() => switchSection('main')}>
          1. Main Menu Dishes ({sectionCovered('main')}/{sectionTargets.main.length})
        </button>
        <button type="button" aria-pressed={section === 'craft'} onClick={() => switchSection('craft')}>
          2. Craft Bases ({sectionCovered('craft')}/{sectionTargets.craft.length})
        </button>
        <button type="button" aria-pressed={section === 'addon'} onClick={() => switchSection('addon')}>
          3. Craft Ingredients ({sectionCovered('addon')}/{sectionTargets.addon.length})
        </button>
      </div>

      <article className="panel-card">
        <div className="catalog-head">
          <div>
            <p className="eyebrow">
              {section === 'main'
                ? 'SESSION 1 · MAIN MENU RECIPES'
                : section === 'craft'
                  ? 'SESSION 2 · CRAFT BASE RECIPES'
                  : 'SESSION 3 · CRAFT INGREDIENT RECIPES'}
            </p>
            <h2>{activeSubLabel}</h2>
            <p className="muted small" style={{ marginTop: 2 }}>
              Ingredients are automatically deducted from storage when the kitchen starts an order.
            </p>
          </div>
          <div className="form-inline" style={{ flexWrap: 'wrap', gap: 8 }}>
            <input
              type="search"
              placeholder={`Search in ${activeSubLabel}...`}
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
            <button type="button" className="ghost-btn" onClick={() => void load()}>
              Refresh stock
            </button>
          </div>
        </div>

        {/* Sub-session tabs (Categories / Craft Styles / Builder Steps) */}
        <div className="catalog-filters" role="tablist" aria-label="Recipe sub-sessions" style={{ marginTop: 10 }}>
          {subTabs.map(st => (
            <button
              key={st.key}
              type="button"
              aria-pressed={activeSubKey === st.key}
              onClick={() => {
                setSubFilter(st.key);
                setEditingKey(null);
                setConfirmClear(false);
              }}
            >
              {st.label} ({st.covered}/{st.total})
            </button>
          ))}
          <button
            type="button"
            aria-pressed={activeSubKey === 'all'}
            onClick={() => {
              setSubFilter('all');
              setEditingKey(null);
              setConfirmClear(false);
            }}
          >
            All ({currentSectionList.length})
          </button>
        </div>

        {/* Status pills */}
        <div className="catalog-filters" role="group" aria-label="Filter by recipe status" style={{ marginBottom: 14 }}>
          <button type="button" aria-pressed={statusFilter === 'all'} onClick={() => setStatusFilter('all')}>
            All
          </button>
          <button type="button" aria-pressed={statusFilter === 'missing'} onClick={() => setStatusFilter('missing')}>
            Missing recipe only
          </button>
          <button type="button" aria-pressed={statusFilter === 'low'} onClick={() => setStatusFilter('low')}>
            Low stock (≤ 5)
          </button>
        </div>

        {visibleTargets.length === 0 ? (
          <div style={{ padding: '18px 8px', textAlign: 'center' }}>
            <p className="muted small" style={{ marginBottom: 10 }}>
              No items match your current filter in {activeSubLabel}.
            </p>
            <button
              type="button"
              className="ghost-btn"
              onClick={() => {
                setSearch('');
                setStatusFilter('all');
              }}
            >
              Clear filters
            </button>
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{section === 'addon' ? 'Ingredient' : 'Item'}</th>
                  <th>Ingredients Used</th>
                  <th>Cost &amp; Margin</th>
                  <th>{section === 'addon' ? 'Servings Left' : 'Portions Left'}</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {visibleTargets.map(t => {
                  const rowKey = keyOf(t.kind, t.id);
                  const lines = linesByTarget.get(rowKey) ?? [];
                  const activeLines = lines.filter(l => !l.archived);
                  const entries = activeLines.map(l => ({ supplyId: l.inventoryItemId, quantity: l.quantity }));
                  const cap = computeCapacityFromQty(entries, supplyMap);
                  const costMinor = computeCostMinor(entries, supplyMap);
                  const marginPct =
                    t.priceMinor > 0 && activeLines.length > 0
                      ? Math.round(((t.priceMinor - costMinor) / t.priceMinor) * 1000) / 10
                      : null;
                  const isEditing = editingKey === rowKey;

                  return (
                    <Fragment key={rowKey}>
                      <tr style={isEditing ? { background: 'rgba(212, 175, 99, 0.08)' } : undefined}>
                        <td>
                          <strong>{t.title}</strong>
                          <div className="muted small">
                            {t.subtitle}
                            {activeSubKey === 'all' ? ` · ${t.groupLabel}` : ''}
                          </div>
                        </td>
                        <td>
                          {lines.length === 0 ? (
                            <span className="badge yellow">No recipe</span>
                          ) : (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                              {lines.map(l => (
                                <span
                                  key={l.id}
                                  className="small"
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 4,
                                    padding: '2px 8px',
                                    borderRadius: 999,
                                    background: l.archived ? 'rgba(204, 68, 68, 0.16)' : 'rgba(255,255,255,0.06)',
                                    border: l.archived ? '1px solid rgba(204, 68, 68, 0.4)' : '1px solid rgba(255,255,255,0.12)'
                                  }}
                                >
                                  <span>{l.supplyName}</span>
                                  <strong>{formatQuantity(l)}</strong>
                                  {l.archived && <span>(archived)</span>}
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          {activeLines.length === 0 ? (
                            <span className="muted small">—</span>
                          ) : (
                            <div>
                              <strong>{money(costMinor)}</strong>
                              {t.priceMinor > 0 && (
                                <div className="muted small">
                                  Sell {money(t.priceMinor)}
                                  {marginPct !== null ? ` · ${marginPct}%` : ''}
                                </div>
                              )}
                            </div>
                          )}
                        </td>
                        <td>
                          {cap ? (
                            <>
                              <span className={`badge ${cap.count <= 0 ? 'red' : cap.count <= 5 ? 'yellow' : 'green'}`}>
                                {cap.count}
                              </span>
                              <div className="muted small">{cap.limiting}</div>
                            </>
                          ) : (
                            <span className="muted small">—</span>
                          )}
                        </td>
                        <td>
                          <button
                            type="button"
                            className={isEditing ? '' : 'ghost-btn'}
                            onClick={() => toggleEdit(t)}
                          >
                            {isEditing ? 'Close' : lines.length ? 'Edit' : '+ Add recipe'}
                          </button>
                        </td>
                      </tr>

                      {isEditing && (
                        <tr>
                          <td colSpan={5} style={{ background: 'rgba(212, 175, 99, 0.05)', padding: 16 }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
                              <div>
                                <p className="eyebrow" style={{ marginBottom: 2 }}>
                                  EDITING RECIPE · {t.title.toUpperCase()} ({t.perLabel.toUpperCase()})
                                </p>
                                <div className="small muted">
                                  Est. cost: <strong>{money(draftPreview.costMinor)}</strong>
                                  {t.priceMinor > 0 && draftPreview.marginPct !== null && (
                                    <>
                                      {' '}
                                      · Sell: <strong>{money(t.priceMinor)}</strong> · Margin:{' '}
                                      <strong style={{ color: draftPreview.marginPct < 30 ? '#f08b8b' : '#8ed6a4' }}>
                                        {draftPreview.marginPct}%
                                      </strong>
                                    </>
                                  )}
                                  {draftPreview.cap && (
                                    <>
                                      {' '}
                                      · Can make: <strong>{draftPreview.cap.count}</strong> ({draftPreview.cap.limiting})
                                    </>
                                  )}
                                </div>
                              </div>

                              {(copyGroups.sameGroup.length > 0 || copyGroups.other.length > 0) && (
                                <label className="small" style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                                  <span>Copy from:</span>
                                  <select value={copyFrom} onChange={e => applyCopy(e.target.value)}>
                                    <option value="">Choose recipe...</option>
                                    {copyGroups.sameGroup.length > 0 && (
                                      <optgroup label={`Same section (${t.groupLabel})`}>
                                        {copyGroups.sameGroup.map(opt => (
                                          <option key={keyOf(opt.kind, opt.id)} value={keyOf(opt.kind, opt.id)}>
                                            {opt.title} ({opt.subtitle})
                                          </option>
                                        ))}
                                      </optgroup>
                                    )}
                                    {copyGroups.other.length > 0 && (
                                      <optgroup label="Other recipes">
                                        {copyGroups.other.map(opt => (
                                          <option key={keyOf(opt.kind, opt.id)} value={keyOf(opt.kind, opt.id)}>
                                            {opt.title} ({opt.groupLabel})
                                          </option>
                                        ))}
                                      </optgroup>
                                    )}
                                  </select>
                                </label>
                              )}
                            </div>

                            {draft.length === 0 ? (
                              <p className="muted small" style={{ margin: '10px 0' }}>
                                No supplies linked yet. Click <strong>+ Add supply</strong> below to start.
                              </p>
                            ) : (
                              <div className="table-wrap">
                                <table>
                                  <thead>
                                    <tr>
                                      <th>Raw Supply</th>
                                      <th>Amount {t.perLabel}</th>
                                      <th>In Storage</th>
                                      <th>Line Cost</th>
                                      <th></th>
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
                                            <td className="muted small">Removed on save</td>
                                            <td />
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
                                      const presets = presetAmountsForUnit(row.unit);
                                      const amtNum = Number(row.amount);
                                      const lineCostMinor =
                                        supply && Number.isFinite(amtNum) && amtNum > 0
                                          ? Math.round(toSupplyUnit(amtNum, row.unit, supply.unit) * (supply.unit_cost_minor ?? 0))
                                          : 0;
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
                                            <div className="inline-actions" style={{ flexWrap: 'wrap', gap: 6 }}>
                                              <input
                                                type="number"
                                                step="any"
                                                min="0"
                                                style={{ width: 88 }}
                                                value={row.amount}
                                                placeholder={row.unit === 'g' ? '150' : row.unit === 'ml' ? '50' : '1'}
                                                onChange={e => updateRow(row.key, { amount: e.target.value })}
                                              />
                                              <select value={row.unit} onChange={e => updateRow(row.key, { unit: e.target.value })}>
                                                {unitChoices(supply?.unit ?? row.unit).map(u => (
                                                  <option key={u} value={u}>
                                                    {u}
                                                  </option>
                                                ))}
                                              </select>
                                              {presets.map(p => (
                                                <button
                                                  key={p}
                                                  type="button"
                                                  className="ghost-btn"
                                                  style={{ padding: '3px 7px', fontSize: '0.75rem' }}
                                                  onClick={() => updateRow(row.key, { amount: p })}
                                                >
                                                  {p}
                                                  {row.unit === 'g' || row.unit === 'ml' ? row.unit : ''}
                                                </button>
                                              ))}
                                            </div>
                                          </td>
                                          <td style={{ whiteSpace: 'nowrap' }}>
                                            {supply ? `${supply.storage_quantity} ${supply.unit}` : '—'}
                                          </td>
                                          <td style={{ whiteSpace: 'nowrap' }}>{money(lineCostMinor)}</td>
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

                            <div className="inline-actions" style={{ marginTop: 12, flexWrap: 'wrap', gap: 8 }}>
                              <button type="button" className="ghost-btn" onClick={addRow} disabled={busy}>
                                + Add supply
                              </button>
                              <button type="button" disabled={busy} onClick={() => void save(false)}>
                                {busy ? 'Saving...' : 'Save recipe'}
                              </button>
                              {lines.length > 0 &&
                                (confirmClear ? (
                                  <>
                                    <button type="button" className="danger-btn" disabled={busy} onClick={() => void save(true)}>
                                      Confirm clear
                                    </button>
                                    <button type="button" className="ghost-btn" disabled={busy} onClick={() => setConfirmClear(false)}>
                                      Keep
                                    </button>
                                  </>
                                ) : (
                                  <button type="button" className="ghost-btn" disabled={busy} onClick={() => setConfirmClear(true)}>
                                    Clear recipe
                                  </button>
                                ))}
                              <button
                                type="button"
                                className="ghost-btn"
                                disabled={busy}
                                onClick={() => {
                                  setEditingKey(null);
                                  setConfirmClear(false);
                                }}
                              >
                                Cancel
                              </button>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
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
