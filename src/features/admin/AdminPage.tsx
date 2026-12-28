import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent, ReactNode } from 'react';
import QRCode from 'qrcode';
import { io } from 'socket.io-client';
import { apiFetch } from '../../shared/api';
import { backgroundStyle, formatDateTime, money, resolveItemImage } from '../../shared/format';
import { DIETARY_LABELS } from '../../shared/i18n';
import type {
  AddonSection,
  AdminOverview,
  AdminStaffAccount,
  Category,
  CategoryConfig,
  CraftBaseType,
  DietaryTag,
  MealRole,
  MenuAddon,
  MenuImages,
  MenuVariant,
  StaffRole,
  StaffDepartment,
  PayType,
  StaffUser,
  TaxonomyKind
} from '../../shared/types';
import { SocketStatusPill } from '../staff/SocketStatusPill';
import { StaffLayout } from '../staff/StaffLayout';

const ALL_DIETARY_TAGS: DietaryTag[] = ['vegetarian', 'vegan', 'gluten_free', 'spicy', 'halal', 'contains_nuts', 'contains_dairy'];
import type { AdminTab } from '../../main';

function TableQrCard({
  label,
  qrSlug,
  currentQrToken,
  qrRotatedAt,
  active,
  onToggle,
  onRotate
}: {
  label: string;
  qrSlug: string;
  currentQrToken: string;
  qrRotatedAt: string;
  active: boolean;
  onToggle: () => void;
  onRotate: () => void;
}) {
  const [svg, setSvg] = useState('');
  const url = `${window.location.origin}/table/${currentQrToken}`;

  useEffect(() => {
    let mounted = true;
    QRCode.toString(url, { type: 'svg', margin: 1, width: 170 })
      .then(output => {
        if (mounted) setSvg(output);
      })
      .catch(() => {
        if (mounted) setSvg('');
      });
    return () => {
      mounted = false;
    };
  }, [url]);

  return (
    <article className="qr-card">
      <div className="ticket-head">
        <div>
          <p className="eyebrow">{active ? 'ACTIVE TABLE' : 'DISABLED'}</p>
          <h3>{label}</h3>
        </div>
        <button type="button" className="ghost-btn" onClick={onToggle}>
          {active ? 'Disable' : 'Enable'}
        </button>
      </div>
      <div className="qr-svg-wrap" dangerouslySetInnerHTML={{ __html: svg }} />
      <p className="muted small">
        Current QR: <code>{currentQrToken}</code>
        <br />
        Updated {formatDateTime(qrRotatedAt)}
      </p>
      <div className="inline-actions">
        <a href={`/table/${encodeURIComponent(currentQrToken)}`} target="_blank" rel="noreferrer">
          Open customer link
        </a>
        <a href={`/ipad/${encodeURIComponent(qrSlug)}`} target="_blank" rel="noreferrer">
          Table iPad
        </a>
        <button type="button" className="ghost-btn" onClick={onRotate}>
          Rotate QR
        </button>
      </div>
    </article>
  );
}

const DEFAULT_MENU_CATEGORIES: CategoryConfig[] = [
  { id: -1, kind: 'menu_category', key: 'Pizza', label: 'Pizza', slug: 'pizza', blurb: 'Wood-fired sourdough pizzas', default_role: 'main', default_category: 'Pizza', sort_order: 1, active: true },
  { id: -2, kind: 'menu_category', key: 'Sandwiches', label: 'Sandwiches', slug: 'sandwiches', blurb: 'Artisan toasted sandwiches', default_role: 'main', default_category: 'Sandwiches', sort_order: 2, active: true },
  { id: -3, kind: 'menu_category', key: 'Burgers', label: 'Burgers', slug: 'burgers', blurb: 'Dry-aged gourmet burgers', default_role: 'main', default_category: 'Burgers', sort_order: 3, active: true },
  { id: -4, kind: 'menu_category', key: 'Grills & Plates', label: 'Grills & Plates', slug: 'grills-plates', blurb: 'Charcoal grills & Anatolian mains', default_role: 'main', default_category: 'Grills & Plates', sort_order: 4, active: true },
  { id: -5, kind: 'menu_category', key: 'Pasta & Risotto', label: 'Pasta & Risotto', slug: 'pasta-risotto', blurb: 'Handmade pasta & truffle risotto', default_role: 'main', default_category: 'Pasta & Risotto', sort_order: 5, active: true },
  { id: -6, kind: 'menu_category', key: 'Appetizers', label: 'Appetizers', slug: 'appetizers', blurb: 'Aegean mezze & cold starters', default_role: 'extra', default_category: 'Appetizers', sort_order: 6, active: true },
  { id: -7, kind: 'menu_category', key: 'Salads', label: 'Salads', slug: 'salads', blurb: 'Seasonal Aegean & chef salads', default_role: 'side', default_category: 'Salads', sort_order: 7, active: true },
  { id: -8, kind: 'menu_category', key: 'Sides', label: 'Sides', slug: 'sides', blurb: 'Signature accompaniments', default_role: 'side', default_category: 'Sides', sort_order: 8, active: true },
  { id: -9, kind: 'menu_category', key: 'Patisserie', label: 'Patisserie', slug: 'patisserie', blurb: 'Istanbul sweets & fine desserts', default_role: 'extra', default_category: 'Patisserie', sort_order: 9, active: true },
  { id: -10, kind: 'menu_category', key: 'Drinks', label: 'Drinks', slug: 'drinks', blurb: 'Soft drinks & artisan mocktails', default_role: 'drink', default_category: 'Drinks', sort_order: 10, active: true }
];

const SECTION_ORDER: { role: MealRole; label: string }[] = [
  { role: 'main', label: 'Main Dishes' },
  { role: 'extra', label: 'Appetizers & Extras' },
  { role: 'side', label: 'Sides' },
  { role: 'drink', label: 'Drinks' }
];

const DEFAULT_CRAFT_STYLE_ITEMS: CategoryConfig[] = [
  { id: -11, kind: 'craft_base', key: 'wrap-sandwich', label: 'Wrap & Sandwich', slug: 'wrap-sandwich', blurb: '', default_role: 'main', default_category: 'Sandwiches', sort_order: 1, active: true },
  { id: -12, kind: 'craft_base', key: 'burger', label: 'Burger', slug: 'burger', blurb: '', default_role: 'main', default_category: 'Burgers', sort_order: 2, active: true },
  { id: -13, kind: 'craft_base', key: 'shawarma', label: 'Shawarma', slug: 'shawarma', blurb: '', default_role: 'main', default_category: 'Sandwiches', sort_order: 3, active: true },
  { id: -14, kind: 'craft_base', key: 'noodles-pasta', label: 'Noodles & Pasta', slug: 'noodles-pasta', blurb: '', default_role: 'main', default_category: 'Pasta & Risotto', sort_order: 4, active: true },
  { id: -15, kind: 'craft_base', key: 'pizza', label: 'Pizza', slug: 'pizza', blurb: '', default_role: 'main', default_category: 'Pizza', sort_order: 5, active: true },
  { id: -16, kind: 'craft_base', key: 'plate', label: 'Plate', slug: 'plate', blurb: '', default_role: 'main', default_category: 'Grills & Plates', sort_order: 6, active: true },
  { id: -17, kind: 'craft_base', key: 'bowl', label: 'Grain Bowl', slug: 'bowl', blurb: '', default_role: 'main', default_category: 'Grills & Plates', sort_order: 7, active: true },
  { id: -18, kind: 'craft_base', key: 'pide-flatbread', label: 'Pide & Flatbread', slug: 'pide-flatbread', blurb: '', default_role: 'main', default_category: 'Pizza', sort_order: 8, active: true },
  { id: -19, kind: 'craft_base', key: 'salad-bowl', label: 'Salad Bowl', slug: 'salad-bowl', blurb: '', default_role: 'side', default_category: 'Salads', sort_order: 9, active: true },
  { id: -20, kind: 'craft_base', key: 'panino', label: 'Panino & Toast', slug: 'panino', blurb: '', default_role: 'main', default_category: 'Sandwiches', sort_order: 10, active: true }
];

const DEFAULT_ADDON_SECTION_ITEMS: CategoryConfig[] = [
  { id: -21, kind: 'addon_section', key: 'protein', label: 'Proteins', slug: 'protein', blurb: '', default_role: 'main', default_category: 'Sandwiches', sort_order: 1, active: true },
  { id: -22, kind: 'addon_section', key: 'cheese', label: 'Cheeses', slug: 'cheese', blurb: '', default_role: 'main', default_category: 'Sandwiches', sort_order: 2, active: true },
  { id: -23, kind: 'addon_section', key: 'veggie', label: 'Veggies & Toppings', slug: 'veggie', blurb: '', default_role: 'main', default_category: 'Sandwiches', sort_order: 3, active: true },
  { id: -24, kind: 'addon_section', key: 'sauce', label: 'Sauces & Glazes', slug: 'sauce', blurb: '', default_role: 'main', default_category: 'Sandwiches', sort_order: 4, active: true },
  { id: -25, kind: 'addon_section', key: 'extra', label: 'More Extras', slug: 'extra', blurb: '', default_role: 'main', default_category: 'Sandwiches', sort_order: 5, active: true }
];

async function compressImageFile(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a valid image file (JPG, PNG, or WebP).');
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read the selected image.'));
      el.src = objectUrl;
    });
    const maxDim = 960;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Browser canvas unavailable.');
    ctx.drawImage(img, 0, 0, width, height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    if (dataUrl.length > 750_000) {
      throw new Error('Image is still too large after compression. Please pick a smaller image.');
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function PhotoField({
  value,
  fallbackUrl,
  showFallbackPreview = false,
  onChange,
  onError
}: {
  value: string;
  fallbackUrl?: string;
  showFallbackPreview?: boolean;
  onChange: (nextUrl: string) => void;
  onError: (msg: string) => void;
}) {
  const preview = value.trim() || (showFallbackPreview ? fallbackUrl || '/hero-craft.jpg' : '');

  async function handleFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const encoded = await compressImageFile(file);
      onChange(encoded);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Image upload failed.');
    }
  }

  return (
    <div className="photo-field">
      {preview && <div className="admin-thumb admin-thumb-lg" style={backgroundStyle(preview)} />}
      <div className="photo-field-controls">
        <label className="upload-chip-btn">
          {value ? 'Change photo' : 'Upload photo'}
          <input type="file" accept="image/*" onChange={e => void handleFile(e)} />
        </label>
        {value && (
          <button type="button" className="ghost-btn" onClick={() => onChange('')}>
            Clear
          </button>
        )}
      </div>
    </div>
  );
}

function validatePasscodeClient(passcode: string, username = ''): string | null {
  if (passcode.length < 6 || passcode.length > 64) {
    return 'Passcode must be between 6 and 64 characters.';
  }
  if (/\s/.test(passcode)) {
    return 'Passcode cannot contain spaces.';
  }
  if (!/[a-zA-Z]/.test(passcode) || !/\d/.test(passcode)) {
    return 'Passcode must include at least one letter and one number.';
  }
  if (/(.)\1{3,}/.test(passcode)) {
    return 'Passcode cannot repeat the same character 4 or more times in a row.';
  }
  if (username && passcode.toLowerCase() === username.trim().toLowerCase()) {
    return 'Passcode cannot be the same as the username.';
  }
  return null;
}

function TaxonomyManager({
  kind,
  eyebrow,
  title,
  items,
  archivedItems,
  menuCategoryKeys = [],
  busy,
  getCount,
  countLabel = 'items',
  renderQuickActions,
  onCreate,
  onUpdate,
  onMove,
  onDelete,
  onRestore
}: {
  kind: TaxonomyKind;
  eyebrow: string;
  title: string;
  items: CategoryConfig[];
  archivedItems: CategoryConfig[];
  menuCategoryKeys?: string[];
  busy: boolean;
  getCount?: (row: CategoryConfig) => number;
  countLabel?: string;
  renderQuickActions?: (row: CategoryConfig) => ReactNode;
  onCreate: (payload: { kind: TaxonomyKind; label: string; blurb: string; defaultRole: MealRole; defaultCategory: string }) => Promise<CategoryConfig | null>;
  onUpdate: (id: number, payload: { label: string; blurb: string; defaultRole: MealRole; defaultCategory: string; active: boolean }) => Promise<boolean>;
  onMove: (id: number, label: string, direction: 'up' | 'down') => Promise<void>;
  onDelete: (id: number, label: string) => Promise<void>;
  onRestore: (id: number, label: string) => Promise<void>;
}) {
  const [newLabel, setNewLabel] = useState('');
  const [newBlurb, setNewBlurb] = useState('');
  const [newRole, setNewRole] = useState<MealRole>('main');
  const [newDefaultCat, setNewDefaultCat] = useState<string>(menuCategoryKeys[0] ?? 'Sandwiches');
  const [editingRow, setEditingRow] = useState<CategoryConfig | null>(null);
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const [showArchived, setShowArchived] = useState(false);

  useEffect(() => {
    if (menuCategoryKeys.length > 0 && !menuCategoryKeys.includes(newDefaultCat)) {
      setNewDefaultCat(menuCategoryKeys[0]);
    }
  }, [menuCategoryKeys, newDefaultCat]);

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    const ok = await onCreate({
      kind,
      label: newLabel,
      blurb: newBlurb,
      defaultRole: newRole,
      defaultCategory: newDefaultCat
    });
    if (ok) {
      setNewLabel('');
      setNewBlurb('');
    }
  }

  async function handleSaveEdit(e: FormEvent) {
    e.preventDefault();
    if (!editingRow) return;
    const ok = await onUpdate(editingRow.id, {
      label: editingRow.label,
      blurb: editingRow.blurb,
      defaultRole: editingRow.default_role,
      defaultCategory: editingRow.default_category,
      active: editingRow.active
    });
    if (ok) setEditingRow(null);
  }

  const addPlaceholder =
    kind === 'menu_category'
      ? 'Desserts, Bowls, Breakfast...'
      : kind === 'craft_base'
        ? 'Salad Bowl, Tacos, Calzone...'
        : 'Breads, Crunch, Spices...';

  return (
    <article className="panel-card">
      <div className="catalog-head">
        <div>
          <p className="eyebrow">{eyebrow}</p>
          <h2>
            {title} ({items.length})
          </h2>
        </div>
        {archivedItems.length > 0 && (
          <button type="button" className="ghost-btn" onClick={() => setShowArchived(prev => !prev)}>
            {showArchived ? 'Hide archived' : `Show archived (${archivedItems.length})`}
          </button>
        )}
      </div>

      <form className="form-inline" style={{ marginBottom: 14, flexWrap: 'wrap' }} onSubmit={e => void handleAdd(e)}>
        <input
          value={newLabel}
          minLength={2}
          maxLength={40}
          required
          placeholder={addPlaceholder}
          onChange={e => setNewLabel(e.target.value)}
        />
        {(kind === 'menu_category' || kind === 'craft_base') && (
          <input
            value={newBlurb}
            maxLength={60}
            placeholder="Short description (optional)"
            onChange={e => setNewBlurb(e.target.value)}
          />
        )}
        {kind === 'menu_category' && (
          <select aria-label="Default menu section" value={newRole} onChange={e => setNewRole(e.target.value as MealRole)}>
            {SECTION_ORDER.map(sec => (
              <option key={sec.role} value={sec.role}>
                {sec.label}
              </option>
            ))}
          </select>
        )}
        <button type="submit" disabled={busy}>
          + Add
        </button>
      </form>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Name</th>
              {kind === 'menu_category' && (
                <>
                  <th>Description</th>
                  <th>Default Section</th>
                </>
              )}
              {kind === 'craft_base' && <th>Description</th>}
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {items.map((row, idx) => {
              const isEditing = editingRow?.id === row.id;
              const rowCount = getCount ? getCount(row) : null;
              return (
                <tr key={row.id}>
                  <td>
                    {isEditing ? (
                      <input
                        value={editingRow.label}
                        minLength={2}
                        maxLength={40}
                        required
                        onChange={e => setEditingRow({ ...editingRow, label: e.target.value })}
                      />
                    ) : (
                      <>
                        <strong>{row.label}</strong>
                        {rowCount !== null && (
                          <div className="muted small">
                            {rowCount} {rowCount === 1 ? countLabel.replace(/s$/, '') : countLabel}
                          </div>
                        )}
                      </>
                    )}
                  </td>
                  {kind === 'menu_category' && (
                    <>
                      <td>
                        {isEditing ? (
                          <input
                            value={editingRow.blurb}
                            maxLength={60}
                            onChange={e => setEditingRow({ ...editingRow, blurb: e.target.value })}
                          />
                        ) : (
                          row.blurb || '—'
                        )}
                      </td>
                      <td>
                        {isEditing ? (
                          <select
                            value={editingRow.default_role}
                            onChange={e => setEditingRow({ ...editingRow, default_role: e.target.value as MealRole })}
                          >
                            {SECTION_ORDER.map(sec => (
                              <option key={sec.role} value={sec.role}>
                                {sec.label}
                              </option>
                            ))}
                          </select>
                        ) : (
                          SECTION_ORDER.find(s => s.role === row.default_role)?.label ?? row.default_role
                        )}
                      </td>
                    </>
                  )}
                  {kind === 'craft_base' && (
                    <td>
                      {isEditing ? (
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          <input
                            value={editingRow.blurb}
                            maxLength={60}
                            placeholder="Short description"
                            onChange={e => setEditingRow({ ...editingRow, blurb: e.target.value })}
                          />
                          <select
                            aria-label="Kitchen group"
                            value={editingRow.default_category}
                            onChange={e => setEditingRow({ ...editingRow, default_category: e.target.value })}
                          >
                            {menuCategoryKeys.map(cat => (
                              <option key={cat} value={cat}>
                                {cat}
                              </option>
                            ))}
                          </select>
                        </div>
                      ) : (
                        row.blurb || '—'
                      )}
                    </td>
                  )}
                  <td>
                    <div className="inline-actions">
                      {isEditing ? (
                        <>
                          <button type="button" disabled={busy} onClick={e => void handleSaveEdit(e)}>
                            Save
                          </button>
                          <button type="button" className="ghost-btn" disabled={busy} onClick={() => setEditingRow(null)}>
                            Cancel
                          </button>
                        </>
                      ) : (
                        <>
                          {renderQuickActions && renderQuickActions(row)}
                          <button
                            type="button"
                            className="ghost-btn"
                            disabled={idx === 0 || busy}
                            onClick={() => void onMove(row.id, row.label, 'up')}
                          >
                            Up
                          </button>
                          <button
                            type="button"
                            className="ghost-btn"
                            disabled={idx === items.length - 1 || busy}
                            onClick={() => void onMove(row.id, row.label, 'down')}
                          >
                            Down
                          </button>
                          <button type="button" className="ghost-btn" disabled={busy} onClick={() => setEditingRow({ ...row })}>
                            Edit
                          </button>
                          {confirmId === row.id ? (
                            <>
                              <button
                                type="button"
                                className="danger-btn"
                                disabled={busy}
                                onClick={() => {
                                  setConfirmId(null);
                                  void onDelete(row.id, row.label);
                                }}
                              >
                                Confirm delete
                              </button>
                              <button type="button" className="ghost-btn" disabled={busy} onClick={() => setConfirmId(null)}>
                                Cancel
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              className="danger-btn"
                              disabled={items.length <= 1 || busy}
                              onClick={() => setConfirmId(row.id)}
                            >
                              Delete
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {showArchived && archivedItems.length > 0 && (
        <div className="table-wrap" style={{ marginTop: 12 }}>
          <table>
            <thead>
              <tr>
                <th>Archived</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {archivedItems.map(row => (
                <tr key={row.id}>
                  <td>{row.label}</td>
                  <td>
                    <button type="button" className="ghost-btn" disabled={busy} onClick={() => void onRestore(row.id, row.label)}>
                      Restore
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </article>
  );
}

function AdminConsole({
  token,
  currentUser,
  initialTab = 'menu',
  onNavigate
}: {
  token: string;
  currentUser: StaffUser;
  initialTab?: AdminTab;
  onNavigate: (path: string) => void;
}) {
  const [tab, setTab] = useState<AdminTab>(initialTab);
  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  function openAdminPage(next: AdminTab) {
    setTab(next);
    setEditing(null);
    const routeMap: Record<AdminTab, string> = {
      menu: '/admin/main-menu',
      craft: '/admin/craft-menu',
      showcase: '/admin/top-dishes',
      tables: '/admin/tables',
      staff: '/admin/staff'
    };
    onNavigate(routeMap[next]);
  }
  const [data, setData] = useState<AdminOverview | null>(null);
  const [editing, setEditing] = useState<(MenuVariant & { imageUrl?: string; priceTry?: string }) | null>(null);
  const editMenuRef = useRef<HTMLElement | null>(null);
  const editAddonRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (editing) {
      editMenuRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [editing?.id]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  // New menu variant form
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState<Category>('Pizza');
  const [newMealRole, setNewMealRole] = useState<MealRole>('main');
  const [newSize, setNewSize] = useState('Regular');
  const [newDesc, setNewDesc] = useState('');
  const [newPriceTry, setNewPriceTry] = useState('180');
  const [newCal, setNewCal] = useState('520');
  const [newProt, setNewProt] = useState('24');
  const [newFiber, setNewFiber] = useState('4');
  const [newMinutes, setNewMinutes] = useState('8');
  const [newCapacity, setNewCapacity] = useState('2');
  const [newStock, setNewStock] = useState('30');
  const [newImageUrl, setNewImageUrl] = useState('');
  const [newDietaryTags, setNewDietaryTags] = useState<DietaryTag[]>([]);
  const [catalogDietary, setCatalogDietary] = useState<'all' | DietaryTag>('all');
  const [newNameTr, setNewNameTr] = useState('');
  const [newDescTr, setNewDescTr] = useState('');
  const [socketConnected, setSocketConnected] = useState(false);

  // Main menu category sessions & Craft section tabs (independent-but-connected workflows)
  const [menuSectionTab, setMenuSectionTab] = useState<'categories' | 'catalog'>('catalog');
  const [showAddDishForm, setShowAddDishForm] = useState(false);
  const [showMainAdvanced, setShowMainAdvanced] = useState(false);
  const [craftSectionTab, setCraftSectionTab] = useState<'styles' | 'bases' | 'steps' | 'ingredients'>('styles');
  const [craftStyleFilter, setCraftStyleFilter] = useState<string>('all');
  const [showCraftAdvanced, setShowCraftAdvanced] = useState(false);
  const [showAddonAdvanced, setShowAddonAdvanced] = useState(false);
  const [craftStyle, setCraftStyle] = useState<CraftBaseType>('wrap-sandwich');
  const [craftName, setCraftName] = useState('');
  const [craftSize, setCraftSize] = useState('Regular');
  const [craftDesc, setCraftDesc] = useState('');
  const [craftPriceTry, setCraftPriceTry] = useState('185');
  const [craftCal, setCraftCal] = useState('520');
  const [craftProt, setCraftProt] = useState('28');
  const [craftFiber, setCraftFiber] = useState('4');
  const [craftMinutes, setCraftMinutes] = useState('8');
  const [craftCapacity, setCraftCapacity] = useState('5');
  const [craftStock, setCraftStock] = useState('30');
  const [craftImageUrl, setCraftImageUrl] = useState('');

  const [addonName, setAddonName] = useState('');
  const [addonSection, setAddonSection] = useState<AddonSection>('protein');
  const [addonPriceTry, setAddonPriceTry] = useState('45');
  const [addonCal, setAddonCal] = useState('160');
  const [addonProt, setAddonProt] = useState('24');
  const [addonFiber, setAddonFiber] = useState('0');
  const [addonMinutes, setAddonMinutes] = useState('0');
  const [addonBaseFilter, setAddonBaseFilter] = useState<CraftBaseType | 'all'>('wrap-sandwich');
  const [addonStepFilter, setAddonStepFilter] = useState<AddonSection | 'all'>('all');
  const [addonCraftBases, setAddonCraftBases] = useState<CraftBaseType[]>(['wrap-sandwich']);
  const [editingAddon, setEditingAddon] = useState<(MenuAddon & { priceTry?: string }) | null>(null);

  useEffect(() => {
    if (editingAddon) {
      editAddonRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [editingAddon?.id]);
  const [confirmDeleteMenuId, setConfirmDeleteMenuId] = useState<number | null>(null);
  const [confirmDeleteAddonId, setConfirmDeleteAddonId] = useState<number | null>(null);
  const [showArchivedMenu, setShowArchivedMenu] = useState(false);
  const [showArchivedCraft, setShowArchivedCraft] = useState(false);
  const [showArchivedAddons, setShowArchivedAddons] = useState(false);

  // Top Dishes & Pictures draft state
  const [topKeysDraft, setTopKeysDraft] = useState<string[]>([]);
  const [topDishFilterCat, setTopDishFilterCat] = useState<'all' | Category>('all');
  const [topDishSearch, setTopDishSearch] = useState('');
  const [imagesDraft, setImagesDraft] = useState<MenuImages>({ categories: {}, items: {} });

  // New table form
  const [tableLabel, setTableLabel] = useState('');
  const [tableSlug, setTableSlug] = useState('');

  // Menu catalog filters & bulk pricing
  const [catalogCategory, setCatalogCategory] = useState<'all' | Category>('Pizza');
  const [catalogSection, setCatalogSection] = useState<'all' | MealRole>('all');
  const [menuSearch, setMenuSearch] = useState('');
  const [craftSearch, setCraftSearch] = useState('');
  const [showBulkMain, setShowBulkMain] = useState(false);
  const [showBulkCraft, setShowBulkCraft] = useState(false);
  const [bulkTarget, setBulkTarget] = useState<string>('all');
  const [bulkMode, setBulkMode] = useState<'percent' | 'fixed_minor'>('percent');
  const [bulkValue, setBulkValue] = useState('10');

  // New staff form
  const [staffName, setStaffName] = useState('');
  const [staffUser, setStaffUser] = useState('');
  const [staffRole, setStaffRole] = useState<StaffRole>('kitchen');
  const [staffPasscode, setStaffPasscode] = useState('');
  const [staffFormUnlocked, setStaffFormUnlocked] = useState(false);
  const [staffDept, setStaffDept] = useState<StaffDepartment>('kitchen');
  const [staffJobTitle, setStaffJobTitle] = useState('Kitchen Staff');
  const [staffPayType, setStaffPayType] = useState<PayType>('hourly');
  const [staffRateTry, setStaffRateTry] = useState('0');
  const [staffBonusTry, setStaffBonusTry] = useState('0');
  const [resetTarget, setResetTarget] = useState<{ id: string; username: string; role: StaffRole; active: boolean } | null>(null);
  const [resetPasscode, setResetPasscode] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);

  const loadOverview = useCallback(async () => {
    setError('');
    try {
      const overview = await apiFetch<AdminOverview>('/api/admin/overview', { token });
      setData(overview);
      setTopKeysDraft(overview.topDishKeys ?? []);
      setImagesDraft(overview.images ?? { categories: {}, items: {} });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load admin overview.');
    }
  }, [token]);

  useEffect(() => {
    void loadOverview();
    const socket = io();
    socket.on('connect', () => {
      setSocketConnected(true);
      socket.emit('subscribe:staff', { token, role: 'admin' }, (ack: { ok: boolean; error?: string }) => {
        if (!ack?.ok) setError(ack?.error ?? 'Socket authorization failed.');
      });
      void loadOverview();
    });
    socket.on('disconnect', () => setSocketConnected(false));
    socket.on('admin:changed', () => {
      void loadOverview();
    });
    return () => {
      socket.disconnect();
    };
  }, [token, loadOverview]);

  async function createMenuItem(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiFetch<void>('/api/admin/menu', {
        method: 'POST',
        token,
        body: {
          category: newCategory,
          mealRole: newMealRole,
          name: newName,
          description: newDesc,
          size: newSize,
          price: Math.round(Number(newPriceTry) * 100),
          calories: Number(newCal),
          proteinG: Number(newProt),
          fiberG: Number(newFiber),
          minutes: Number(newMinutes),
          capacity: Number(newCapacity),
          stock: Number(newStock),
          imageUrl: newImageUrl.trim() || undefined,
          dietaryTags: newDietaryTags,
          nameTr: newNameTr.trim(),
          descriptionTr: newDescTr.trim()
        }
      });
      setNotice(`Added "${newName.trim()}" (${newSize.trim()}) to menu.`);
      setNewName('');
      setNewDesc('');
      setNewImageUrl('');
      setNewDietaryTags([]);
      setNewNameTr('');
      setNewDescTr('');
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add menu item.');
    } finally {
      setBusy(false);
    }
  }

  async function saveMenuEdit(e: FormEvent) {
    e.preventDefault();
    if (!editing) return;
    const priceNum = Number(editing.priceTry ?? (editing.price / 100).toFixed(2));
    if (!Number.isFinite(priceNum) || priceNum < 0) {
      setError('Enter a valid non-negative price in TRY.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiFetch<void>(`/api/admin/menu/${editing.id}`, {
        method: 'PATCH',
        token,
        body: {
          category: editing.category,
          mealRole: editing.meal_role,
          craftBase: editing.craft_base ?? undefined,
          name: editing.name,
          description: editing.description,
          size: editing.size,
          price: Math.round(priceNum * 100),
          calories: Math.round(Number(editing.calories)),
          proteinG: Math.round(Number(editing.protein_g)),
          fiberG: Math.round(Number(editing.fiber_g)),
          minutes: Math.round(Number(editing.minutes)),
          capacity: Math.round(Number(editing.capacity)),
          active: editing.active ?? true,
          imageUrl: editing.imageUrl !== undefined ? editing.imageUrl.trim() : undefined,
          dietaryTags: editing.dietary_tags ?? [],
          nameTr: editing.name_tr ?? '',
          descriptionTr: editing.description_tr ?? ''
        }
      });
      setNotice(`Saved changes to "${editing.name}" (${editing.size}).`);
      setEditing(null);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update menu item.');
    } finally {
      setBusy(false);
    }
  }

  async function createCraftBase(e: FormEvent) {
    e.preventDefault();
    const styleMeta = craftStyleItems.find(s => s.key === craftStyle) ?? craftStyleItems[0];
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiFetch<void>('/api/admin/menu', {
        method: 'POST',
        token,
        body: {
          category: styleMeta?.default_category ?? categoryOrder[0] ?? 'Sandwiches',
          mealRole: 'main',
          craftBase: craftStyle,
          name: craftName,
          description: craftDesc,
          size: craftSize,
          price: Math.round(Number(craftPriceTry) * 100),
          calories: Number(craftCal),
          proteinG: Number(craftProt),
          fiberG: Number(craftFiber),
          minutes: Number(craftMinutes),
          capacity: Number(craftCapacity),
          stock: Number(craftStock),
          imageUrl: craftImageUrl.trim() || undefined
        }
      });
      setNotice(`Added Craft base "${craftName.trim()}" (${styleMeta?.label ?? craftStyle}).`);
      setCraftName('');
      setCraftDesc('');
      setCraftImageUrl('');
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add Craft base.');
    } finally {
      setBusy(false);
    }
  }

  async function createAddon(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiFetch<void>('/api/admin/addons', {
        method: 'POST',
        token,
        body: {
          name: addonName,
          section: addonSection,
          price: Math.round(Number(addonPriceTry) * 100),
          calories: Number(addonCal),
          proteinG: Number(addonProt),
          fiberG: Number(addonFiber),
          minutes: Number(addonMinutes),
          craftBases: addonCraftBases
        }
      });
      setNotice(`Added Craft ingredient "${addonName.trim()}".`);
      setAddonName('');
      setAddonMinutes('0');
      setAddonCraftBases(addonBaseFilter === 'all' ? [] : [addonBaseFilter]);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add Craft ingredient.');
    } finally {
      setBusy(false);
    }
  }

  async function saveAddonEdit(e: FormEvent) {
    e.preventDefault();
    if (!editingAddon) return;
    const priceNum = Number(editingAddon.priceTry ?? (editingAddon.price / 100).toFixed(2));
    if (!Number.isFinite(priceNum) || priceNum < 0) {
      setError('Enter a valid non-negative price in TRY.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiFetch<void>(`/api/admin/addons/${editingAddon.id}`, {
        method: 'PATCH',
        token,
        body: {
          name: editingAddon.name,
          section: editingAddon.section ?? 'extra',
          price: Math.round(priceNum * 100),
          calories: Math.round(Number(editingAddon.calories)),
          proteinG: Math.round(Number(editingAddon.protein_g)),
          fiberG: Math.round(Number(editingAddon.fiber_g)),
          minutes: Math.round(Number(editingAddon.minutes ?? 0)),
          craftBases: editingAddon.craft_bases ?? [],
          active: editingAddon.active ?? true
        }
      });
      setNotice(`Updated Craft ingredient "${editingAddon.name}".`);
      setEditingAddon(null);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update Craft ingredient.');
    } finally {
      setBusy(false);
    }
  }

  async function applyBulkPrice(scope: 'main' | 'craft', e: FormEvent) {
    e.preventDefault();
    const rawNum = Number(bulkValue);
    if (!Number.isFinite(rawNum) || rawNum === 0) {
      setError('Enter a non-zero price adjustment value.');
      return;
    }
    const payloadValue = bulkMode === 'percent' ? rawNum : Math.round(rawNum * 100);
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await apiFetch<{ updatedCount: number }>('/api/admin/menu/bulk-price', {
        method: 'POST',
        token,
        body: {
          scope,
          category: scope === 'main' ? bulkTarget : undefined,
          craftBase: scope === 'craft' ? bulkTarget : undefined,
          mode: bulkMode,
          value: payloadValue
        }
      });
      const label = bulkMode === 'percent' ? `${rawNum > 0 ? '+' : ''}${rawNum}%` : `${rawNum > 0 ? '+' : ''}${rawNum.toFixed(2)} TRY`;
      setNotice(`Adjusted prices (${label}) on ${result.updatedCount} ${scope === 'main' ? 'main menu' : 'craft base'} item${result.updatedCount === 1 ? '' : 's'}.`);
      setShowBulkMain(false);
      setShowBulkCraft(false);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bulk price update failed.');
    } finally {
      setBusy(false);
    }
  }

  async function moveMenuItem(id: number, name: string, direction: 'up' | 'down') {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiFetch<void>(`/api/admin/menu/${id}/move`, { method: 'POST', token, body: { direction } });
      setNotice(`Moved "${name}" ${direction}.`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Move failed.');
    } finally {
      setBusy(false);
    }
  }

  async function softDeleteMenuItem(id: number, name: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiFetch<void>(`/api/admin/menu/${id}`, { method: 'DELETE', token });
      setConfirmDeleteMenuId(null);
      setNotice(`Deleted "${name}" (kept in database).`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete item.');
    } finally {
      setBusy(false);
    }
  }

  async function toggleVariantStock(id: number, name: string, inStock: boolean) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiFetch<void>(`/api/staff/availability/variant/${id}`, {
        method: 'PATCH',
        token,
        body: { inStock, stock: inStock ? 20 : 0 }
      });
      setNotice(inStock ? `Restocked "${name}" (20 portions).` : `Marked "${name}" as Out of Stock.`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update stock status.');
    } finally {
      setBusy(false);
    }
  }

  async function toggleAddonStock(id: number, name: string, active: boolean) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiFetch<void>(`/api/staff/availability/addon/${id}`, {
        method: 'PATCH',
        token,
        body: { active }
      });
      setNotice(active ? `"${name}" is back in stock.` : `Marked "${name}" as Out of Stock.`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update ingredient status.');
    } finally {
      setBusy(false);
    }
  }

  async function restoreMenuItem(id: number, name: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiFetch<void>(`/api/admin/menu/${id}/restore`, { method: 'POST', token });
      setNotice(`Restored "${name}".`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not restore item.');
    } finally {
      setBusy(false);
    }
  }

  async function moveAddon(id: number, name: string, direction: 'up' | 'down') {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiFetch<void>(`/api/admin/addons/${id}/move`, { method: 'POST', token, body: { direction } });
      setNotice(`Moved "${name}" ${direction}.`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Move failed.');
    } finally {
      setBusy(false);
    }
  }

  async function softDeleteAddon(id: number, name: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiFetch<void>(`/api/admin/addons/${id}`, { method: 'DELETE', token });
      setConfirmDeleteAddonId(null);
      setNotice(`Deleted "${name}" (kept in database).`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete ingredient.');
    } finally {
      setBusy(false);
    }
  }

  async function restoreAddon(id: number, name: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiFetch<void>(`/api/admin/addons/${id}/restore`, { method: 'POST', token });
      setNotice(`Restored "${name}".`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not restore ingredient.');
    } finally {
      setBusy(false);
    }
  }

  async function createCategory(payload: {
    kind: TaxonomyKind;
    label: string;
    blurb: string;
    defaultRole: MealRole;
    defaultCategory: string;
  }): Promise<CategoryConfig | null> {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const created = await apiFetch<CategoryConfig>('/api/admin/categories', { method: 'POST', token, body: payload });
      setNotice(`Added "${payload.label.trim()}".`);
      await loadOverview();
      return created;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add category.');
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function updateCategory(
    id: number,
    payload: { label: string; blurb: string; defaultRole: MealRole; defaultCategory: string; active: boolean }
  ): Promise<boolean> {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiFetch<void>(`/api/admin/categories/${id}`, { method: 'PATCH', token, body: payload });
      setNotice(`Updated "${payload.label.trim()}".`);
      await loadOverview();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update category.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function moveCategory(id: number, label: string, direction: 'up' | 'down') {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiFetch<void>(`/api/admin/categories/${id}/move`, { method: 'POST', token, body: { direction } });
      setNotice(`Moved "${label}" ${direction}.`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Move failed.');
    } finally {
      setBusy(false);
    }
  }

  async function softDeleteCategory(id: number, label: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiFetch<void>(`/api/admin/categories/${id}`, { method: 'DELETE', token });
      setNotice(`Removed "${label}" (kept in database).`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove category.');
    } finally {
      setBusy(false);
    }
  }

  async function restoreCategory(id: number, label: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiFetch<void>(`/api/admin/categories/${id}/restore`, { method: 'POST', token });
      setNotice(`Restored "${label}".`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not restore category.');
    } finally {
      setBusy(false);
    }
  }

  async function saveTopDishes(nextKeys = topKeysDraft, msg?: string) {
    if (nextKeys.length < 1) {
      setError('Select at least 1 Top Dish for the customer dashboard.');
      return;
    }
    setTopKeysDraft(nextKeys);
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiFetch<{ topDishKeys: string[] }>('/api/admin/top-dishes', {
        method: 'PUT',
        token,
        body: { itemKeys: nextKeys }
      });
      setNotice(msg ?? `Updated ${nextKeys.length} Top Dishes on Customer Home.`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save Top Dishes.');
    } finally {
      setBusy(false);
    }
  }

  async function syncTopOrderedDishes() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await apiFetch<{ topDishKeys: string[] }>('/api/admin/top-dishes/sync-ordered', {
        method: 'POST',
        token
      });
      setTopKeysDraft(res.topDishKeys);
      setNotice(`Synced Top Dishes by customer orders (${res.topDishKeys.length} dishes).`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not sync Top Ordered dishes.');
    } finally {
      setBusy(false);
    }
  }

  async function saveAllImages() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiFetch<{ images: MenuImages }>('/api/admin/images', {
        method: 'PUT',
        token,
        body: {
          hero: imagesDraft.hero ?? '',
          defaultItem: imagesDraft.defaultItem ?? '',
          categories: imagesDraft.categories ?? {}
        }
      });
      setNotice('Saved storefront banners & category cover pictures.');
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save pictures.');
    } finally {
      setBusy(false);
    }
  }

  async function createTable(e: FormEvent) {
    e.preventDefault();
    const cleanLabel = tableLabel.trim();
    const cleanSlug = tableSlug.trim().toLowerCase();
    if (cleanLabel.length < 2 || cleanLabel.length > 40) {
      setError('Table label must be 2-40 characters.');
      return;
    }
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(cleanSlug) || cleanSlug.length < 3 || cleanSlug.length > 30) {
      setError('QR slug must be 3-30 lowercase letters, numbers, or hyphens (e.g. table-04).');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiFetch<void>('/api/admin/tables', {
        method: 'POST',
        token,
        body: { label: cleanLabel, qrSlug: cleanSlug }
      });
      setNotice(`Created ${cleanLabel} (${cleanSlug}).`);
      setTableLabel('');
      setTableSlug('');
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create table.');
    } finally {
      setBusy(false);
    }
  }

  async function createStaff(e: FormEvent) {
    e.preventDefault();
    const cleanName = staffName.trim().replace(/\s+/g, ' ');
    const cleanUser = staffUser.trim().toLowerCase();
    if (cleanName.length < 2 || cleanName.length > 60) {
      setError('Full name must be between 2 and 60 characters.');
      return;
    }
    if (!/^[a-z0-9][a-z0-9._-]{2,29}$/.test(cleanUser)) {
      setError('Username must be 3-30 chars, start with a letter or digit, and use only a-z, 0-9, ., _, or -.');
      return;
    }
    const passcodeErr = validatePasscodeClient(staffPasscode, cleanUser);
    if (passcodeErr) {
      setError(passcodeErr);
      return;
    }
    const normName = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();
    const existingPool = [
      ...(data?.staff ?? []).map(s => ({ ...s, archived: false })),
      ...(data?.archivedStaff ?? []).map(s => ({ ...s, archived: true }))
    ];
    const dupAcc = existingPool.find(
      s => s.username.toLowerCase() === cleanUser || normName(s.name) === normName(cleanName)
    );
    if (dupAcc) {
      const sameUser = dupAcc.username.toLowerCase() === cleanUser;
      const sameName = normName(dupAcc.name) === normName(cleanName);
      const hint = dupAcc.archived ? ' (in archived accounts — restore it instead)' : '';
      if (sameUser && sameName) {
        setError(`A staff account with the same full name and username already exists${hint}.`);
      } else if (sameUser) {
        setError(`Username "${cleanUser}" is already used${hint}.`);
      } else {
        setError(`A staff account named "${cleanName}" already exists${hint}.`);
      }
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const rateNum = Number(staffRateTry);
      const bonusNum = Number(staffBonusTry);
      const rateMinor = Number.isFinite(rateNum) && rateNum >= 0 ? Math.round(rateNum * 100) : 0;
      const bonusMinor = Number.isFinite(bonusNum) && bonusNum >= 0 ? Math.round(bonusNum * 100) : 0;
      await apiFetch<void>('/api/admin/staff', {
        method: 'POST',
        token,
        body: {
          name: cleanName,
          username: cleanUser,
          role: staffRole,
          passcode: staffPasscode,
          department: staffDept,
          jobTitle: staffJobTitle.trim(),
          payType: staffPayType,
          monthlySalaryMinor: staffPayType === 'monthly' ? rateMinor : 0,
          hourlyRateMinor: staffPayType === 'hourly' ? rateMinor : 0,
          bonusMinor
        }
      });
      setNotice(`Created ${staffRole} account @${cleanUser} for ${cleanName}.`);
      setStaffName('');
      setStaffUser('');
      setStaffPasscode('');
      setStaffFormUnlocked(false);
      setStaffRateTry('0');
      setStaffBonusTry('0');
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create staff account.');
    } finally {
      setBusy(false);
    }
  }

  async function submitResetPasscode(e: FormEvent) {
    e.preventDefault();
    if (!resetTarget) return;
    const passcodeErr = validatePasscodeClient(resetPasscode, resetTarget.username);
    if (passcodeErr) {
      setError(passcodeErr);
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiFetch<void>(`/api/admin/staff/${resetTarget.id}`, {
        method: 'PATCH',
        token,
        body: { role: resetTarget.role, active: resetTarget.active, passcode: resetPasscode }
      });
      setNotice(`Updated passcode for @${resetTarget.username}.`);
      setResetTarget(null);
      setResetPasscode('');
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update passcode.');
    } finally {
      setBusy(false);
    }
  }

  async function softDeleteStaff(id: string, username: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiFetch<void>(`/api/admin/staff/${id}`, {
        method: 'DELETE',
        token
      });
      setConfirmDeleteId(null);
      setNotice(`Deleted @${username} from active accounts (record remains preserved in database).`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete staff account.');
    } finally {
      setBusy(false);
    }
  }

  async function restoreStaff(id: string, username: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiFetch<void>(`/api/admin/staff/${id}/restore`, {
        method: 'POST',
        token
      });
      setNotice(`Restored @${username} back to active accounts.`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not restore staff account.');
    } finally {
      setBusy(false);
    }
  }

  const regularMenu = useMemo(() => (data?.menu ?? []).filter(m => !m.craft_base), [data]);
  const matchesCraftStyle = useCallback((style: CraftBaseType, m: MenuVariant) => m.craft_base === style, []);
  const craftBases = useMemo(() => (data?.menu ?? []).filter(m => Boolean(m.craft_base)), [data]);
  const menuCategoryItems = useMemo(() => {
    const dynamic = (data?.categories ?? []).filter(c => c.kind === 'menu_category');
    return dynamic.length > 0 ? dynamic : DEFAULT_MENU_CATEGORIES;
  }, [data?.categories]);
  const categoryOrder = useMemo(() => menuCategoryItems.map(c => c.key), [menuCategoryItems]);

  useEffect(() => {
    if (catalogCategory !== 'all' && categoryOrder.length > 0 && !categoryOrder.includes(catalogCategory)) {
      setCatalogCategory(categoryOrder[0]);
    }
  }, [catalogCategory, categoryOrder]);
  const defaultSlotForCategory = useMemo(
    () => Object.fromEntries(menuCategoryItems.map(c => [c.key, c.default_role])) as Record<string, MealRole>,
    [menuCategoryItems]
  );
  const craftStyleItems = useMemo(() => {
    const dynamic = (data?.categories ?? []).filter(c => c.kind === 'craft_base');
    return dynamic.length > 0 ? dynamic : DEFAULT_CRAFT_STYLE_ITEMS;
  }, [data?.categories]);
  const addonSectionItems = useMemo(() => {
    const dynamic = (data?.categories ?? []).filter(c => c.kind === 'addon_section');
    return dynamic.length > 0 ? dynamic : DEFAULT_ADDON_SECTION_ITEMS;
  }, [data?.categories]);

  useEffect(() => {
    if (categoryOrder.length > 0 && !categoryOrder.includes(newCategory)) {
      setNewCategory(categoryOrder[0]);
      setNewMealRole(defaultSlotForCategory[categoryOrder[0]] ?? 'main');
    }
    if (craftStyleItems.length > 0 && !craftStyleItems.some(s => s.key === craftStyle)) {
      setCraftStyle(craftStyleItems[0].key);
    }
    if (addonSectionItems.length > 0 && !addonSectionItems.some(s => s.key === addonSection)) {
      setAddonSection(addonSectionItems[0].key);
    }
    if (addonBaseFilter !== 'all' && craftStyleItems.length > 0 && !craftStyleItems.some(s => s.key === addonBaseFilter)) {
      setAddonBaseFilter(craftStyleItems[0].key);
      setAddonCraftBases([craftStyleItems[0].key]);
    }
  }, [categoryOrder, defaultSlotForCategory, newCategory, craftStyleItems, craftStyle, addonSectionItems, addonSection, addonBaseFilter]);
  const dishCatalogGroups = useMemo(() => {
    const map = new Map<string, { itemKey: string; name: string; category: Category; craftBase?: CraftBaseType | null; variants: MenuVariant[] }>();
    for (const v of data?.menu ?? []) {
      const existing = map.get(v.item_key);
      if (existing) {
        existing.variants.push(v);
      } else {
        map.set(v.item_key, {
          itemKey: v.item_key,
          name: v.name,
          category: v.category,
          craftBase: v.craft_base,
          variants: [v]
        });
      }
    }
    return [...map.values()];
  }, [data]);

  return (
    <>
      {error && (
        <div className="error-banner" role="alert">
          <span>{error}</span>
          <button type="button" className="retry-btn" onClick={() => void loadOverview()}>
            Retry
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

      <div className="subnav" role="tablist">
        <button type="button" aria-pressed={tab === 'menu'} onClick={() => openAdminPage('menu')}>
          Main Menu
        </button>
        <button type="button" aria-pressed={tab === 'craft'} onClick={() => openAdminPage('craft')}>
          Craft Menu
        </button>
        <button type="button" aria-pressed={tab === 'showcase'} onClick={() => openAdminPage('showcase')}>
          Top Dishes & Pictures
        </button>
        <button type="button" aria-pressed={tab === 'tables'} onClick={() => openAdminPage('tables')}>
          Table QR Codes
        </button>
        <button type="button" aria-pressed={tab === 'staff'} onClick={() => openAdminPage('staff')}>
          Staff Accounts
        </button>
        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center' }}>
          <SocketStatusPill connected={socketConnected} />
        </div>
      </div>

      {data && (
        <div className="kpi-row" style={{ marginBottom: 16 }}>
          <article className="kpi-card">
            <p className="eyebrow">MAIN DISHES</p>
            <strong>{regularMenu.length}</strong>
          </article>
          <article className="kpi-card">
            <p className="eyebrow">CRAFT BASES</p>
            <strong>{craftBases.length}</strong>
          </article>
          <article className="kpi-card">
            <p className="eyebrow">OUT OF STOCK</p>
            <strong style={data.menu.some(m => m.stock <= 0) ? { color: '#ff8a80' } : undefined}>
              {data.menu.filter(m => m.stock <= 0).length}
            </strong>
          </article>
          <article className="kpi-card">
            <p className="eyebrow">ACTIVE TABLES</p>
            <strong>{data.tables.filter(t => t.active).length}</strong>
          </article>
          <article className="kpi-card">
            <p className="eyebrow">ACTIVE STAFF</p>
            <strong>{data.staff.filter(s => s.active).length}</strong>
          </article>
        </div>
      )}

      {!data ? (
        <article className="status-card">
          <h2>Loading admin data...</h2>
        </article>
      ) : tab === 'menu' ? (
        <div className="stack">
          <div className="catalog-filters" role="tablist" aria-label="Main menu category sessions" style={{ marginBottom: 0 }}>
            <button
              type="button"
              aria-pressed={menuSectionTab === 'categories'}
              onClick={() => {
                setMenuSectionTab('categories');
                setShowAddDishForm(false);
                setEditing(null);
              }}
            >
              Manage Categories ({menuCategoryItems.length})
            </button>
            {menuCategoryItems.map(cat => {
              const count = regularMenu.filter(m => m.category === cat.key).length;
              const isSelected = menuSectionTab === 'catalog' && catalogCategory === cat.key;
              return (
                <button
                  key={cat.key}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  aria-pressed={isSelected}
                  onClick={() => {
                    setMenuSectionTab('catalog');
                    setCatalogCategory(cat.key);
                    setCatalogSection('all');
                    setCatalogDietary('all');
                    setMenuSearch('');
                    setNewCategory(cat.key as Category);
                    setNewMealRole(cat.default_role);
                    setShowAddDishForm(false);
                    setShowBulkMain(false);
                    setEditing(null);
                  }}
                >
                  {cat.label} ({count})
                </button>
              );
            })}
            <button
              type="button"
              aria-pressed={menuSectionTab === 'catalog' && catalogCategory === 'all'}
              onClick={() => {
                setMenuSectionTab('catalog');
                setCatalogCategory('all');
                setCatalogSection('all');
                setCatalogDietary('all');
                setShowAddDishForm(false);
                setShowBulkMain(false);
                setEditing(null);
              }}
            >
              All Dishes ({regularMenu.length})
            </button>
          </div>

          {menuSectionTab === 'categories' && (
            <TaxonomyManager
              kind="menu_category"
              eyebrow="MAIN MENU CATEGORIES"
              title="Categories"
              items={menuCategoryItems}
              archivedItems={(data.archivedCategories ?? []).filter(c => c.kind === 'menu_category')}
              busy={busy}
              getCount={row => regularMenu.filter(m => m.category === row.key).length}
              countLabel="dishes"
              renderQuickActions={row => (
                <>
                  <button
                    type="button"
                    className="ghost-btn"
                    onClick={() => {
                      setCatalogCategory(row.key);
                      setCatalogSection('all');
                      setCatalogDietary('all');
                      setMenuSearch('');
                      setNewCategory(row.key as Category);
                      setNewMealRole(row.default_role);
                      setShowAddDishForm(false);
                      setMenuSectionTab('catalog');
                    }}
                  >
                    Open section →
                  </button>
                  <button
                    type="button"
                    className="ghost-btn"
                    onClick={() => {
                      setCatalogCategory(row.key);
                      setCatalogSection('all');
                      setNewCategory(row.key as Category);
                      setNewMealRole(row.default_role);
                      setShowAddDishForm(true);
                      setMenuSectionTab('catalog');
                    }}
                  >
                    + Add dish
                  </button>
                </>
              )}
              onCreate={createCategory}
              onUpdate={updateCategory}
              onMove={moveCategory}
              onDelete={softDeleteCategory}
              onRestore={restoreCategory}
            />
          )}

          {menuSectionTab === 'catalog' && showAddDishForm && (
          <article className="panel-card">
            <div className="catalog-head">
              <div>
                <p className="eyebrow">
                  {catalogCategory === 'all' ? 'MAIN MENU' : `${catalogCategory.toUpperCase()} SECTION`}
                </p>
                <h2>
                  Add New Dish{catalogCategory !== 'all' ? ` to ${catalogCategory}` : ''}
                </h2>
              </div>
              <button
                type="button"
                className="ghost-btn"
                onClick={() => setShowAddDishForm(false)}
              >
                Close
              </button>
            </div>
            <form className="form-sections" onSubmit={e => void createMenuItem(e)}>
              <div className="form-section">
                <div className="form-grid">
                  <label>
                    Category
                    <select
                      value={newCategory}
                      onChange={e => {
                        const nextCat = e.target.value;
                        const item = menuCategoryItems.find(i => i.key === nextCat);
                        setNewCategory(nextCat as Category);
                        setNewMealRole(item?.default_role ?? defaultSlotForCategory[nextCat] ?? 'main');
                      }}
                    >
                      {menuCategoryItems.map(item => (
                        <option key={item.key} value={item.key}>
                          {item.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Dish name
                    <input
                      value={newName}
                      minLength={2}
                      maxLength={80}
                      required
                      onChange={e => setNewName(e.target.value)}
                      placeholder="Truffle Mushroom Pizza"
                    />
                  </label>
                  <label>
                    Portion / Size
                    <input
                      value={newSize}
                      maxLength={30}
                      required
                      onChange={e => setNewSize(e.target.value)}
                      placeholder="Regular / Medium / Large"
                    />
                  </label>
                  <label>
                    Price (TRY)
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      max="100000"
                      value={newPriceTry}
                      required
                      onChange={e => setNewPriceTry(e.target.value)}
                    />
                  </label>
                  <label className="span-2">
                    Short description
                    <input
                      value={newDesc}
                      maxLength={240}
                      onChange={e => setNewDesc(e.target.value)}
                      placeholder="Short menu description shown to guests"
                    />
                  </label>
                  <label className="span-2">
                    Dish photo (optional)
                    <PhotoField
                      value={newImageUrl}
                      fallbackUrl={imagesDraft.categories?.[newCategory] ?? imagesDraft.defaultItem}
                      onChange={setNewImageUrl}
                      onError={setError}
                    />
                  </label>
                </div>
              </div>

              <div>
                <button
                  type="button"
                  className="ghost-btn"
                  aria-expanded={showMainAdvanced}
                  onClick={() => setShowMainAdvanced(prev => !prev)}
                >
                  {showMainAdvanced
                    ? 'Hide optional details'
                    : 'Optional: Nutrition, Dietary tags, Turkish text & Prep settings'}
                </button>
              </div>

              {showMainAdvanced && (
                <>
                  <div className="form-section">
                    <div className="form-section-head">
                      <div>
                        <h3>Section, Nutrition &amp; Turkish Localization</h3>
                      </div>
                    </div>
                    <div className="form-grid">
                      <label>
                        Menu section
                        <select value={newMealRole} onChange={e => setNewMealRole(e.target.value as MealRole)}>
                          <option value="main">Main Dishes</option>
                          <option value="extra">Appetizers &amp; Extras</option>
                          <option value="side">Sides</option>
                          <option value="drink">Drinks</option>
                        </select>
                      </label>
                      <label>
                        Calories (kcal)
                        <input type="number" min="0" max="10000" value={newCal} required onChange={e => setNewCal(e.target.value)} />
                      </label>
                      <label>
                        Protein (g)
                        <input type="number" min="0" max="500" value={newProt} required onChange={e => setNewProt(e.target.value)} />
                      </label>
                      <label>
                        Fiber (g)
                        <input type="number" min="0" max="200" value={newFiber} required onChange={e => setNewFiber(e.target.value)} />
                      </label>
                      <label>
                        Turkish name (TR, optional)
                        <input maxLength={80} placeholder="e.g. Trüflü Mantarlı Pizza" value={newNameTr} onChange={e => setNewNameTr(e.target.value)} />
                      </label>
                      <label className="span-2">
                        Turkish description (TR, optional)
                        <input maxLength={240} placeholder="Türkçe kısa açıklama..." value={newDescTr} onChange={e => setNewDescTr(e.target.value)} />
                      </label>
                    </div>
                    <div style={{ marginTop: 10 }}>
                      <p className="muted small" style={{ marginBottom: 6 }}>Dietary &amp; Allergen tags</p>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                        {ALL_DIETARY_TAGS.map(tag => {
                          const checked = newDietaryTags.includes(tag);
                          return (
                            <label key={tag} className="check-pill">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setNewDietaryTags(prev =>
                                    checked ? prev.filter(t => t !== tag) : [...prev, tag]
                                  )
                                }
                              />
                              <span>{DIETARY_LABELS[tag].en}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  <div className="form-section">
                    <div className="form-section-head">
                      <div>
                        <h3>Kitchen Prep &amp; Opening Stock</h3>
                      </div>
                    </div>
                    <div className="form-grid">
                      <label>
                        Duration time (minutes)
                        <input type="number" min="1" max="180" value={newMinutes} required onChange={e => setNewMinutes(e.target.value)} />
                      </label>
                      <label>
                        Batch capacity
                        <input type="number" min="1" max="100" value={newCapacity} required onChange={e => setNewCapacity(e.target.value)} />
                      </label>
                      <label>
                        Initial kitchen stock
                        <input type="number" min="0" max="10000" value={newStock} required onChange={e => setNewStock(e.target.value)} />
                      </label>
                    </div>
                  </div>
                </>
              )}

              <div className="form-footer" style={{ justifyContent: 'flex-end' }}>
                <button type="submit" disabled={busy}>
                  Add dish
                </button>
              </div>
            </form>
          </article>
          )}

          {menuSectionTab === 'catalog' && editing && (
            <article ref={editMenuRef} className="panel-card alert-panel">
              <p className="eyebrow">EDITING VARIANT #{editing.id}</p>
              <h2>
                {editing.name} ({editing.size})
              </h2>
              <form className="form-sections" onSubmit={e => void saveMenuEdit(e)}>
                <div className="form-section">
                  <div className="form-section-head">
                    <span className="form-section-step">1</span>
                    <div>
                      <h3>Dish, Category &amp; Price</h3>
                    </div>
                  </div>
                  <div className="form-grid">
                    <label>
                      Dish name
                      <input value={editing.name} minLength={2} maxLength={80} required onChange={e => setEditing({ ...editing, name: e.target.value })} />
                    </label>
                    <label>
                      Category
                      <select value={editing.category} onChange={e => setEditing({ ...editing, category: e.target.value as Category })}>
                        {categoryOrder.map(cat => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Menu section
                      <select value={editing.meal_role} onChange={e => setEditing({ ...editing, meal_role: e.target.value as MealRole })}>
                        <option value="main">Main Dishes</option>
                        <option value="extra">Appetizers &amp; Extras</option>
                        <option value="side">Sides</option>
                        <option value="drink">Drinks</option>
                      </select>
                    </label>
                    <label>
                      Portion / Size
                      <input value={editing.size} maxLength={30} required onChange={e => setEditing({ ...editing, size: e.target.value })} />
                    </label>
                    <label>
                      Price (TRY)
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max="100000"
                        value={editing.priceTry ?? (editing.price / 100).toFixed(2)}
                        required
                        onChange={e => {
                          const val = e.target.value;
                          const num = Number(val);
                          setEditing({
                            ...editing,
                            priceTry: val,
                            price: Number.isFinite(num) && num >= 0 ? Math.round(num * 100) : editing.price
                          });
                        }}
                      />
                    </label>
                    <label>
                      Visibility
                      <select
                        value={String(editing.active ?? true)}
                        onChange={e => setEditing({ ...editing, active: e.target.value === 'true' })}
                      >
                        <option value="true">Active on menu</option>
                        <option value="false">Hidden</option>
                      </select>
                    </label>
                    <label className="span-2">
                      Short description
                      <input
                        value={editing.description ?? ''}
                        maxLength={240}
                        placeholder="Short menu description shown to guests"
                        onChange={e => setEditing({ ...editing, description: e.target.value })}
                      />
                    </label>
                    <label className="span-2">
                      Dish photo
                      <PhotoField
                        value={editing.imageUrl ?? ''}
                        onChange={url => setEditing({ ...editing, imageUrl: url })}
                        onError={setError}
                      />
                    </label>
                  </div>
                </div>

                <div className="form-section">
                  <div className="form-section-head">
                    <span className="form-section-step">2</span>
                    <div>
                      <h3>Nutrition Profile</h3>
                    </div>
                  </div>
                  <div className="form-grid">
                    <label>
                      Calories (kcal)
                      <input
                        type="number"
                        min="0"
                        value={editing.calories}
                        required
                        onChange={e => setEditing({ ...editing, calories: Number(e.target.value) })}
                      />
                    </label>
                    <label>
                      Protein (g)
                      <input
                        type="number"
                        min="0"
                        value={editing.protein_g}
                        required
                        onChange={e => setEditing({ ...editing, protein_g: Number(e.target.value) })}
                      />
                    </label>
                    <label>
                      Fiber (g)
                      <input
                        type="number"
                        min="0"
                        value={editing.fiber_g}
                        required
                        onChange={e => setEditing({ ...editing, fiber_g: Number(e.target.value) })}
                      />
                    </label>
                    <label>
                      Turkish name (TR)
                      <input
                        maxLength={80}
                        placeholder="Türkçe ürün adı..."
                        value={editing.name_tr ?? ''}
                        onChange={e => setEditing({ ...editing, name_tr: e.target.value })}
                      />
                    </label>
                    <label className="span-2">
                      Turkish description (TR)
                      <input
                        maxLength={240}
                        placeholder="Türkçe açıklama..."
                        value={editing.description_tr ?? ''}
                        onChange={e => setEditing({ ...editing, description_tr: e.target.value })}
                      />
                    </label>
                  </div>
                  <div style={{ marginTop: 10 }}>
                    <p className="muted small" style={{ marginBottom: 6 }}>Dietary &amp; Allergen tags</p>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      {ALL_DIETARY_TAGS.map(tag => {
                        const cur = editing.dietary_tags ?? [];
                        const checked = cur.includes(tag);
                        return (
                          <label key={tag} className="check-pill">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setEditing({
                                  ...editing,
                                  dietary_tags: checked ? cur.filter(t => t !== tag) : [...cur, tag]
                                })
                              }
                            />
                            <span>{DIETARY_LABELS[tag].en}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="form-section">
                  <div className="form-section-head">
                    <span className="form-section-step">3</span>
                    <div>
                      <h3>Kitchen Prep Settings</h3>
                    </div>
                  </div>
                  <div className="form-grid">
                    <label>
                      Duration time (minutes)
                      <input
                        type="number"
                        min="1"
                        max="180"
                        value={editing.minutes}
                        required
                        onChange={e => setEditing({ ...editing, minutes: Number(e.target.value) })}
                      />
                    </label>
                    <label>
                      Batch capacity
                      <input
                        type="number"
                        min="1"
                        max="100"
                        value={editing.capacity}
                        required
                        onChange={e => setEditing({ ...editing, capacity: Number(e.target.value) })}
                      />
                    </label>
                  </div>
                </div>

                <div className="inline-actions">
                  <button type="submit" disabled={busy}>
                    Save changes
                  </button>
                  <button type="button" className="ghost-btn" onClick={() => setEditing(null)}>
                    Cancel
                  </button>
                </div>
              </form>
            </article>
          )}

          {menuSectionTab === 'catalog' && (
          <>
          {(() => {
            const activeCategoryObj = catalogCategory === 'all' ? null : menuCategoryItems.find(c => c.key === catalogCategory) ?? null;
            const sessionDishes = catalogCategory === 'all' ? regularMenu : regularMenu.filter(m => m.category === catalogCategory);
            const activeCatList = categoryOrder.filter(cat => catalogCategory === 'all' || catalogCategory === cat);
            const q = menuSearch.trim().toLowerCase();
            const renderedCats = activeCatList
              .map(cat => ({
                cat,
                catItems: regularMenu.filter(
                  m =>
                    m.category === cat &&
                    (catalogSection === 'all' || m.meal_role === catalogSection) &&
                    (catalogDietary === 'all' || (m.dietary_tags ?? []).includes(catalogDietary)) &&
                    (!q ||
                      m.name.toLowerCase().includes(q) ||
                      m.size.toLowerCase().includes(q) ||
                      m.category.toLowerCase().includes(q) ||
                      String(m.id).includes(q))
                )
              }))
              .filter(entry => entry.catItems.length > 0);
            return (
          <article className="panel-card">
            <div className="catalog-head">
              <div>
                <p className="eyebrow">
                  {activeCategoryObj ? `CATEGORY SESSION · ${activeCategoryObj.label.toUpperCase()}` : 'ALL MAIN MENU CATEGORIES'}
                </p>
                <h2>
                  {activeCategoryObj ? `${activeCategoryObj.label} (${sessionDishes.length})` : `All Dishes (${regularMenu.length})`}
                </h2>
                {activeCategoryObj?.blurb && <p className="muted small" style={{ marginTop: 2 }}>{activeCategoryObj.blurb}</p>}
              </div>
              <div className="form-inline" style={{ flexWrap: 'wrap', gap: 8 }}>
                <input
                  type="search"
                  placeholder={activeCategoryObj ? `Search ${activeCategoryObj.label}...` : 'Search dish, size, #id...'}
                  value={menuSearch}
                  onChange={e => setMenuSearch(e.target.value)}
                />
                {catalogCategory === 'all' && (
                  <label className="small">
                    Section:{' '}
                    <select value={catalogSection} onChange={e => setCatalogSection(e.target.value as 'all' | MealRole)}>
                      <option value="all">All sections</option>
                      {SECTION_ORDER.map(sec => (
                        <option key={sec.role} value={sec.role}>
                          {sec.label}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (activeCategoryObj) {
                      setNewCategory(activeCategoryObj.key as Category);
                      setNewMealRole(activeCategoryObj.default_role);
                    }
                    setShowAddDishForm(prev => !prev);
                  }}
                >
                  {showAddDishForm
                    ? 'Hide Add Form'
                    : activeCategoryObj
                      ? `+ Add ${activeCategoryObj.label} dish`
                      : '+ Add Dish'}
                </button>
                <button
                  type="button"
                  className="ghost-btn"
                  onClick={() => {
                    setBulkTarget(catalogCategory);
                    setShowBulkMain(prev => !prev);
                  }}
                >
                  {showBulkMain ? 'Close Bulk Price' : 'Bulk Price Adjust'}
                </button>
              </div>
            </div>

            {showBulkMain && (
              <form className="form-inline alert-panel" style={{ marginBottom: 14, padding: 12, borderRadius: 12, flexWrap: 'wrap', gap: 10 }} onSubmit={e => void applyBulkPrice('main', e)}>
                <strong className="small">Bulk Adjust Main Menu Prices:</strong>
                <select value={bulkTarget} onChange={e => setBulkTarget(e.target.value)}>
                  <option value="all">All Categories</option>
                  {categoryOrder.map(cat => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
                <select value={bulkMode} onChange={e => setBulkMode(e.target.value as 'percent' | 'fixed_minor')}>
                  <option value="percent">Percent (%)</option>
                  <option value="fixed_minor">Fixed TRY</option>
                </select>
                <input
                  type="number"
                  step="any"
                  style={{ width: 96 }}
                  value={bulkValue}
                  onChange={e => setBulkValue(e.target.value)}
                  placeholder="e.g. 10 or -5"
                  required
                />
                <button type="submit" disabled={busy}>
                  Apply
                </button>
                <button type="button" className="ghost-btn" onClick={() => setShowBulkMain(false)}>
                  Cancel
                </button>
              </form>
            )}

            <div className="catalog-filters" role="group" aria-label="Filter menu variants by dietary tag" style={{ marginTop: 4 }}>
              <button type="button" aria-pressed={catalogDietary === 'all'} onClick={() => setCatalogDietary('all')}>
                All Dietary ({sessionDishes.length})
              </button>
              {ALL_DIETARY_TAGS.map(tag => {
                const count = sessionDishes.filter(m => (m.dietary_tags ?? []).includes(tag)).length;
                return (
                  <button key={tag} type="button" aria-pressed={catalogDietary === tag} onClick={() => setCatalogDietary(prev => (prev === tag ? 'all' : tag))}>
                    {DIETARY_LABELS[tag]?.en ?? tag} ({count})
                  </button>
                );
              })}
            </div>

            <div className="catalog-category-list">
              {renderedCats.length === 0 ? (
                <div style={{ padding: '18px 8px', textAlign: 'center' }}>
                  <p className="muted" style={{ marginBottom: 10 }}>
                    {sessionDishes.length === 0 && activeCategoryObj
                      ? `No dishes in ${activeCategoryObj.label} yet.`
                      : 'No dishes match your current filter.'}
                  </p>
                  {sessionDishes.length === 0 && activeCategoryObj ? (
                    <button
                      type="button"
                      onClick={() => {
                        setNewCategory(activeCategoryObj.key as Category);
                        setNewMealRole(activeCategoryObj.default_role);
                        setShowAddDishForm(true);
                      }}
                    >
                      + Add first {activeCategoryObj.label} dish
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="ghost-btn"
                      onClick={() => {
                        setCatalogDietary('all');
                        setMenuSearch('');
                        setCatalogSection('all');
                      }}
                    >
                      Clear filters
                    </button>
                  )}
                </div>
              ) : renderedCats.map(({ cat, catItems }) => {
                const sectionsPresent = SECTION_ORDER.map(sec => ({
                  ...sec,
                  items: catItems.filter(m => m.meal_role === sec.role)
                })).filter(sec => sec.items.length > 0);

                return (
                  <section key={cat} className="catalog-category-block">
                    <header className="catalog-category-head">
                      <h3>{cat}</h3>
                      <div className="inline-actions" style={{ gap: 8 }}>
                        <span className="muted small">{catItems.length} variant{catItems.length === 1 ? '' : 's'}</span>
                        <button
                          type="button"
                          className="ghost-btn"
                          style={{ padding: '4px 10px', fontSize: '0.8rem' }}
                          onClick={() => {
                            setNewCategory(cat as Category);
                            setNewMealRole(defaultSlotForCategory[cat] ?? 'main');
                            setShowAddDishForm(true);
                          }}
                        >
                          + Add
                        </button>
                      </div>
                    </header>

                    {sectionsPresent.map(sec => (
                      <div key={sec.role} className="catalog-section-block">
                        <div className="catalog-section-head">
                          <span className="catalog-section-tag">{sec.label}</span>
                          <span className="muted small">{sec.items.length} item{sec.items.length === 1 ? '' : 's'}</span>
                        </div>
                        <div className="table-wrap">
                          <table>
                            <thead>
                              <tr>
                                <th>ID</th>
                                <th>Item</th>
                                <th>Size</th>
                                <th>Price</th>
                                <th>Nutrition</th>
                                <th>Prep / Cap</th>
                                <th>Status</th>
                                <th></th>
                              </tr>
                            </thead>
                            <tbody>
                              {sec.items.map((item, idx) => (
                                <tr key={item.id}>
                                  <td>#{item.id}</td>
                                  <td>
                                    <div className="admin-item-cell">
                                      <span
                                        className="admin-thumb"
                                        style={backgroundStyle(resolveItemImage(data.images ?? {}, item))}
                                      />
                                      <div>
                                        <span>{item.name}</span>
                                        {(item.dietary_tags?.length ?? 0) > 0 && (
                                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 4 }}>
                                            {(item.dietary_tags ?? []).map(tag => (
                                              <span
                                                key={tag}
                                                className="badge"
                                                style={{
                                                  fontSize: 10.5,
                                                  padding: '2px 7px',
                                                  background: 'rgba(212, 175, 99, 0.16)',
                                                  border: '1px solid rgba(212, 175, 99, 0.42)',
                                                  color: '#f3d9a4'
                                                }}
                                              >
                                                {DIETARY_LABELS[tag]?.en ?? tag}
                                              </span>
                                            ))}
                                          </div>
                                        )}
                                      </div>
                                    </div>
                                  </td>
                                  <td>{item.size}</td>
                                  <td>{money(item.price)}</td>
                                  <td>
                                    {item.calories} kcal · {item.protein_g}g P · {item.fiber_g}g F
                                  </td>
                                  <td>
                                    {item.minutes} min / {item.capacity} batch
                                  </td>
                                  <td>
                                    {item.stock <= 0 ? (
                                      <span className="badge red">Out of Stock</span>
                                    ) : item.active ? (
                                      <span className="badge green">{item.stock} left</span>
                                    ) : (
                                      'Hidden'
                                    )}
                                  </td>
                                  <td>
                                    <div className="inline-actions">
                                      <button
                                        type="button"
                                        className={item.stock > 0 ? 'ghost-btn' : ''}
                                        disabled={busy}
                                        onClick={() => void toggleVariantStock(item.id, `${item.name} (${item.size})`, item.stock <= 0)}
                                      >
                                        {item.stock > 0 ? 'Out of Stock' : 'Restock'}
                                      </button>
                                      <button
                                        type="button"
                                        className="ghost-btn"
                                        disabled={idx === 0 || busy}
                                        onClick={() => void moveMenuItem(item.id, item.name, 'up')}
                                      >
                                        Move Up
                                      </button>
                                      <button
                                        type="button"
                                        className="ghost-btn"
                                        disabled={idx === sec.items.length - 1 || busy}
                                        onClick={() => void moveMenuItem(item.id, item.name, 'down')}
                                      >
                                        Move Down
                                      </button>
                                      <button
                                        type="button"
                                        className="ghost-btn"
                                        disabled={busy}
                                        onClick={() =>
                                          setEditing({
                                            ...item,
                                            imageUrl:
                                              data.images?.items?.[item.item_key]
                                              ?? data.images?.items?.[String(item.id)]
                                              ?? '',
                                            priceTry: (item.price / 100).toFixed(2)
                                          })
                                        }
                                      >
                                        Edit
                                      </button>
                                      {confirmDeleteMenuId === item.id ? (
                                        <>
                                          <button
                                            type="button"
                                            className="danger-btn"
                                            disabled={busy}
                                            onClick={() => void softDeleteMenuItem(item.id, item.name)}
                                          >
                                            Confirm delete
                                          </button>
                                          <button
                                            type="button"
                                            className="ghost-btn"
                                            disabled={busy}
                                            onClick={() => setConfirmDeleteMenuId(null)}
                                          >
                                            Cancel
                                          </button>
                                        </>
                                      ) : (
                                        <button
                                          type="button"
                                          className="danger-btn"
                                          disabled={busy}
                                          onClick={() => setConfirmDeleteMenuId(item.id)}
                                        >
                                          Delete
                                        </button>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    ))}
                  </section>
                );
              })}
            </div>
          </article>
            );
          })()}

          {(data.archivedMenu?.filter(m => !m.craft_base).length ?? 0) > 0 && (
            <article className="panel-card">
              <div className="catalog-head">
                <div>
                  <p className="eyebrow">DELETED MAIN MENU ITEMS (KEPT IN DATABASE)</p>
                  <h2>Archived Main Menu ({data.archivedMenu?.filter(m => !m.craft_base).length ?? 0})</h2>
                </div>
                <button type="button" className="ghost-btn" onClick={() => setShowArchivedMenu(prev => !prev)}>
                  {showArchivedMenu ? 'Hide archived' : 'Show archived'}
                </button>
              </div>
              {showArchivedMenu && (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Item</th>
                        <th>Category</th>
                        <th>Size</th>
                        <th>Deleted At</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(data.archivedMenu ?? [])
                        .filter(m => !m.craft_base)
                        .map(item => (
                          <tr key={item.id}>
                            <td>{item.name}</td>
                            <td>{item.category}</td>
                            <td>{item.size}</td>
                            <td style={{ whiteSpace: 'nowrap' }}>{formatDateTime(item.deleted_at)}</td>
                            <td>
                              <button type="button" className="ghost-btn" disabled={busy} onClick={() => void restoreMenuItem(item.id, item.name)}>
                                Restore
                              </button>
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              )}
            </article>
          )}
          </>
          )}
        </div>
      ) : tab === 'craft' ? (
        <div className="stack">
          <div className="catalog-filters" role="tablist" aria-label="Craft menu sections" style={{ marginBottom: 0 }}>
            <button
              type="button"
              aria-pressed={craftSectionTab === 'styles'}
              onClick={() => setCraftSectionTab('styles')}
            >
              1. Craft Styles ({craftStyleItems.length})
            </button>
            <button
              type="button"
              aria-pressed={craftSectionTab === 'bases'}
              onClick={() => setCraftSectionTab('bases')}
            >
              2. Craft Bases ({craftBases.length})
            </button>
            <button
              type="button"
              aria-pressed={craftSectionTab === 'steps'}
              onClick={() => setCraftSectionTab('steps')}
            >
              3. Builder Steps ({addonSectionItems.length})
            </button>
            <button
              type="button"
              aria-pressed={craftSectionTab === 'ingredients'}
              onClick={() => setCraftSectionTab('ingredients')}
            >
              4. Ingredients ({data.addons?.length ?? 0})
            </button>
          </div>

          {craftSectionTab === 'styles' && (
            <TaxonomyManager
              kind="craft_base"
              eyebrow="CRAFT MENU · SECTION 1"
              title="Craft Styles"
              items={craftStyleItems}
              archivedItems={(data.archivedCategories ?? []).filter(c => c.kind === 'craft_base')}
              menuCategoryKeys={categoryOrder}
              busy={busy}
              getCount={row => craftBases.filter(m => matchesCraftStyle(row.key, m)).length}
              countLabel="bases"
              renderQuickActions={row => (
                <>
                  <button
                    type="button"
                    className="ghost-btn"
                    onClick={() => {
                      setCraftStyle(row.key as CraftBaseType);
                      setCraftStyleFilter(row.key);
                      setCraftSectionTab('bases');
                    }}
                  >
                    + Add base
                  </button>
                  <button
                    type="button"
                    className="ghost-btn"
                    onClick={() => {
                      setCraftStyleFilter(row.key);
                      setCraftStyle(row.key as CraftBaseType);
                      setCraftSectionTab('bases');
                    }}
                  >
                    View bases
                  </button>
                  <button
                    type="button"
                    className="ghost-btn"
                    onClick={() => {
                      setAddonBaseFilter(row.key as CraftBaseType);
                      setAddonCraftBases([row.key as CraftBaseType]);
                      setCraftSectionTab('ingredients');
                    }}
                  >
                    Ingredients
                  </button>
                </>
              )}
              onCreate={createCategory}
              onUpdate={updateCategory}
              onMove={moveCategory}
              onDelete={softDeleteCategory}
              onRestore={restoreCategory}
            />
          )}

          {craftSectionTab === 'bases' && (
            <>
              <article className="panel-card">
                <p className="eyebrow">FILTER &amp; QUICK-SELECT CRAFT STYLE</p>
                <div className="catalog-filters" style={{ marginBottom: 0 }}>
                  <button
                    type="button"
                    aria-pressed={craftStyleFilter === 'all'}
                    onClick={() => setCraftStyleFilter('all')}
                  >
                    All Styles ({craftBases.length})
                  </button>
                  {craftStyleItems.map(st => {
                    const cnt = craftBases.filter(m => matchesCraftStyle(st.key, m)).length;
                    return (
                      <button
                        key={st.key}
                        type="button"
                        aria-pressed={craftStyleFilter === st.key}
                        onClick={() => {
                          setCraftStyleFilter(st.key);
                          setCraftStyle(st.key as CraftBaseType);
                        }}
                      >
                        {st.label} ({cnt})
                      </button>
                    );
                  })}
                </div>
              </article>

              {editing && (
            <article ref={editMenuRef} className="panel-card alert-panel">
              <p className="eyebrow">EDITING CRAFT BASE #{editing.id}</p>
              <h2>
                {editing.name} ({editing.size})
              </h2>
              <form className="form-sections" onSubmit={e => void saveMenuEdit(e)}>
                <div className="form-section">
                  <div className="form-section-head">
                    <span className="form-section-step">1</span>
                    <div>
                      <h3>Craft Base, Style &amp; Price</h3>
                    </div>
                  </div>
                  <div className="form-grid">
                    <label>
                      Base name
                      <input value={editing.name} minLength={2} maxLength={80} required onChange={e => setEditing({ ...editing, name: e.target.value })} />
                    </label>
                    <label>
                      Craft style
                      <select
                        value={editing.craft_base ?? (editing.category === 'Pizza' ? 'pizza' : 'wrap-sandwich')}
                        onChange={e => {
                          const nextStyle = e.target.value as CraftBaseType;
                          const styleMeta = craftStyleItems.find(s => s.key === nextStyle);
                          setEditing({
                            ...editing,
                            craft_base: nextStyle,
                            category: styleMeta?.default_category ?? editing.category
                          });
                        }}
                      >
                        {craftStyleItems.map(opt => (
                          <option key={opt.key} value={opt.key}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Portion / Size
                      <input value={editing.size} maxLength={30} required onChange={e => setEditing({ ...editing, size: e.target.value })} />
                    </label>
                    <label>
                      Price (TRY)
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max="100000"
                        value={editing.priceTry ?? (editing.price / 100).toFixed(2)}
                        required
                        onChange={e => {
                          const val = e.target.value;
                          const num = Number(val);
                          setEditing({
                            ...editing,
                            priceTry: val,
                            price: Number.isFinite(num) && num >= 0 ? Math.round(num * 100) : editing.price
                          });
                        }}
                      />
                    </label>
                    <label>
                      Visibility
                      <select
                        value={String(editing.active ?? true)}
                        onChange={e => setEditing({ ...editing, active: e.target.value === 'true' })}
                      >
                        <option value="true">Active in Craft</option>
                        <option value="false">Hidden</option>
                      </select>
                    </label>
                    <label className="span-2">
                      Description
                      <input
                        value={editing.description ?? ''}
                        maxLength={240}
                        placeholder="Base description shown inside Craft Your Meal"
                        onChange={e => setEditing({ ...editing, description: e.target.value })}
                      />
                    </label>
                    <label className="span-2">
                      Base photo
                      <PhotoField
                        value={editing.imageUrl ?? ''}
                        onChange={url => setEditing({ ...editing, imageUrl: url })}
                        onError={setError}
                      />
                    </label>
                  </div>
                </div>

                <div className="form-section">
                  <div className="form-section-head">
                    <span className="form-section-step">2</span>
                    <div>
                      <h3>Nutrition &amp; Prep</h3>
                    </div>
                  </div>
                  <div className="form-grid">
                    <label>
                      Calories (kcal)
                      <input type="number" min="0" value={editing.calories} required onChange={e => setEditing({ ...editing, calories: Number(e.target.value) })} />
                    </label>
                    <label>
                      Protein (g)
                      <input type="number" min="0" value={editing.protein_g} required onChange={e => setEditing({ ...editing, protein_g: Number(e.target.value) })} />
                    </label>
                    <label>
                      Fiber (g)
                      <input type="number" min="0" value={editing.fiber_g} required onChange={e => setEditing({ ...editing, fiber_g: Number(e.target.value) })} />
                    </label>
                    <label>
                      Duration time (minutes)
                      <input type="number" min="1" max="180" value={editing.minutes} required onChange={e => setEditing({ ...editing, minutes: Number(e.target.value) })} />
                    </label>
                    <label>
                      Batch capacity
                      <input type="number" min="1" max="100" value={editing.capacity} required onChange={e => setEditing({ ...editing, capacity: Number(e.target.value) })} />
                    </label>
                    <label>
                      Turkish name (TR, optional)
                      <input
                        maxLength={80}
                        placeholder="Türkçe taban adı..."
                        value={editing.name_tr ?? ''}
                        onChange={e => setEditing({ ...editing, name_tr: e.target.value })}
                      />
                    </label>
                    <label className="span-2">
                      Turkish description (TR, optional)
                      <input
                        maxLength={240}
                        placeholder="Türkçe açıklama..."
                        value={editing.description_tr ?? ''}
                        onChange={e => setEditing({ ...editing, description_tr: e.target.value })}
                      />
                    </label>
                  </div>
                </div>

                <div className="inline-actions">
                  <button type="submit" disabled={busy}>
                    Save Craft base
                  </button>
                  <button type="button" className="ghost-btn" onClick={() => setEditing(null)}>
                    Cancel
                  </button>
                </div>
              </form>
            </article>
          )}

          <article className="panel-card">
            <p className="eyebrow">CRAFT MENU · SECTION 2</p>
            <h2>
              Add Craft Base
              {craftStyleFilter !== 'all'
                ? ` — ${craftStyleItems.find(s => s.key === craftStyleFilter)?.label ?? craftStyleFilter}`
                : ''}
            </h2>
            <form className="form-sections" onSubmit={e => void createCraftBase(e)}>
              <div className="form-section">
                <div className="form-grid">
                  <label>
                    Craft style
                    <select
                      value={craftStyle}
                      onChange={e => {
                        const next = e.target.value;
                        setCraftStyle(next as CraftBaseType);
                        if (craftStyleFilter !== 'all') setCraftStyleFilter(next);
                      }}
                    >
                      {craftStyleItems.map(item => (
                        <option key={item.key} value={item.key}>
                          {item.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Base name
                    <input
                      value={craftName}
                      minLength={2}
                      maxLength={80}
                      required
                      onChange={e => setCraftName(e.target.value)}
                      placeholder="Sourdough Smash Burger"
                    />
                  </label>
                  <label>
                    Portion / Size
                    <input value={craftSize} maxLength={30} required onChange={e => setCraftSize(e.target.value)} />
                  </label>
                  <label>
                    Base price (TRY)
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      max="100000"
                      value={craftPriceTry}
                      required
                      onChange={e => setCraftPriceTry(e.target.value)}
                    />
                  </label>
                  <label className="span-2">
                    Description
                    <input
                      value={craftDesc}
                      maxLength={240}
                      onChange={e => setCraftDesc(e.target.value)}
                      placeholder="Base description shown inside Craft Your Meal"
                    />
                  </label>
                  <label className="span-2">
                    Base photo (optional)
                    <PhotoField
                      value={craftImageUrl}
                      fallbackUrl={imagesDraft.categories?.[craftStyleItems.find(s => s.key === craftStyle)?.default_category ?? 'Sandwiches']}
                      onChange={setCraftImageUrl}
                      onError={setError}
                    />
                  </label>
                </div>
              </div>

              <div>
                <button
                  type="button"
                  className="ghost-btn"
                  aria-expanded={showCraftAdvanced}
                  onClick={() => setShowCraftAdvanced(prev => !prev)}
                >
                  {showCraftAdvanced ? 'Hide optional details' : 'Optional: Nutrition, Prep time & Stock'}
                </button>
              </div>

              {showCraftAdvanced && (
                <div className="form-section">
                  <div className="form-section-head">
                    <div>
                      <h3>Base Nutrition &amp; Prep</h3>
                    </div>
                  </div>
                  <div className="form-grid">
                    <label>
                      Calories (kcal)
                      <input type="number" min="0" max="10000" value={craftCal} required onChange={e => setCraftCal(e.target.value)} />
                    </label>
                    <label>
                      Protein (g)
                      <input type="number" min="0" max="500" value={craftProt} required onChange={e => setCraftProt(e.target.value)} />
                    </label>
                    <label>
                      Fiber (g)
                      <input type="number" min="0" max="200" value={craftFiber} required onChange={e => setCraftFiber(e.target.value)} />
                    </label>
                    <label>
                      Duration time (minutes)
                      <input type="number" min="1" max="180" value={craftMinutes} required onChange={e => setCraftMinutes(e.target.value)} />
                    </label>
                    <label>
                      Batch capacity
                      <input type="number" min="1" max="100" value={craftCapacity} required onChange={e => setCraftCapacity(e.target.value)} />
                    </label>
                    <label>
                      Initial stock
                      <input type="number" min="0" max="10000" value={craftStock} required onChange={e => setCraftStock(e.target.value)} />
                    </label>
                  </div>
                </div>
              )}

              <div className="form-footer" style={{ justifyContent: 'flex-end' }}>
                <button type="submit" disabled={busy}>
                  Add Craft base
                </button>
              </div>
            </form>
          </article>

          <article className="panel-card">
            <div className="catalog-head">
              <div>
                <p className="eyebrow">CRAFT BASES BY STYLE</p>
                <h2>Existing Craft Meal Bases ({craftBases.length})</h2>
              </div>
              <div className="form-inline" style={{ flexWrap: 'wrap', gap: 8 }}>
                <input
                  type="search"
                  placeholder="Search craft base..."
                  value={craftSearch}
                  onChange={e => setCraftSearch(e.target.value)}
                />
                <button
                  type="button"
                  className="ghost-btn"
                  onClick={() => {
                    setBulkTarget('all');
                    setShowBulkCraft(prev => !prev);
                  }}
                >
                  {showBulkCraft ? 'Close Bulk Price' : 'Bulk Price Adjust'}
                </button>
              </div>
            </div>
            {showBulkCraft && (
              <form className="form-inline alert-panel" style={{ marginBottom: 14, padding: 12, borderRadius: 12, flexWrap: 'wrap', gap: 10 }} onSubmit={e => void applyBulkPrice('craft', e)}>
                <strong className="small">Bulk Adjust Craft Base Prices:</strong>
                <select value={bulkTarget} onChange={e => setBulkTarget(e.target.value)}>
                  <option value="all">All Craft Styles</option>
                  {craftStyleItems.map(s => (
                    <option key={s.key} value={s.key}>
                      {s.label}
                    </option>
                  ))}
                </select>
                <select value={bulkMode} onChange={e => setBulkMode(e.target.value as 'percent' | 'fixed_minor')}>
                  <option value="percent">Percent (%)</option>
                  <option value="fixed_minor">Fixed TRY</option>
                </select>
                <input
                  type="number"
                  step="any"
                  style={{ width: 96 }}
                  value={bulkValue}
                  onChange={e => setBulkValue(e.target.value)}
                  placeholder="e.g. 10 or -5"
                  required
                />
                <button type="submit" disabled={busy}>
                  Apply
                </button>
                <button type="button" className="ghost-btn" onClick={() => setShowBulkCraft(false)}>
                  Cancel
                </button>
              </form>
            )}
            <div className="catalog-category-list">
              {(() => {
                const visibleStyles = craftStyleItems.filter(s => craftStyleFilter === 'all' || s.key === craftStyleFilter);
                const rendered = visibleStyles.map(styleOpt => {
                  const q = craftSearch.trim().toLowerCase();
                  const items = craftBases.filter(
                    m =>
                      matchesCraftStyle(styleOpt.key, m) &&
                      (!q ||
                        m.name.toLowerCase().includes(q) ||
                        m.size.toLowerCase().includes(q) ||
                        styleOpt.label.toLowerCase().includes(q))
                  );
                  if (items.length === 0) return null;
                  return { styleOpt, items };
                }).filter((x): x is { styleOpt: CategoryConfig; items: MenuVariant[] } => Boolean(x));

                if (rendered.length === 0) {
                  return (
                    <p className="muted" style={{ padding: '12px 4px' }}>
                      No bases added to this style yet — add one in the form above!
                    </p>
                  );
                }
                return rendered.map(({ styleOpt, items }) => {
                  return (
                  <section key={styleOpt.key} className="catalog-category-block">
                    <header className="catalog-category-head">
                      <h3>{styleOpt.label}</h3>
                      <span className="muted small">{items.length} option{items.length === 1 ? '' : 's'}</span>
                    </header>
                    <div className="catalog-section-block">
                      <div className="table-wrap">
                        <table>
                          <thead>
                            <tr>
                              <th>Base</th>
                              <th>Size</th>
                              <th>Price</th>
                              <th>Nutrition</th>
                              <th>Duration / Cap</th>
                              <th>Status</th>
                              <th>Action</th>
                            </tr>
                          </thead>
                          <tbody>
                            {items.map((item, idx) => (
                              <tr key={item.id}>
                                <td>
                                  <div className="admin-item-cell">
                                    <span className="admin-thumb" style={backgroundStyle(resolveItemImage(data.images ?? {}, item))} />
                                    <span>{item.name}</span>
                                  </div>
                                </td>
                                <td>{item.size}</td>
                                <td>{money(item.price)}</td>
                                <td>
                                  {item.calories} kcal · {item.protein_g}g P · {item.fiber_g}g F
                                </td>
                                <td>
                                  {item.minutes} min / {item.capacity} batch
                                </td>
                                <td>
                                  {item.stock <= 0 ? (
                                    <span className="badge red">Out of Stock</span>
                                  ) : item.active ? (
                                    <span className="badge green">{item.stock} left</span>
                                  ) : (
                                    'Hidden'
                                  )}
                                </td>
                                <td>
                                  <div className="inline-actions">
                                    <button
                                      type="button"
                                      className={item.stock > 0 ? 'ghost-btn' : ''}
                                      disabled={busy}
                                      onClick={() => void toggleVariantStock(item.id, `${item.name} (${item.size})`, item.stock <= 0)}
                                    >
                                      {item.stock > 0 ? 'Out of Stock' : 'Restock'}
                                    </button>
                                    <button
                                      type="button"
                                      className="ghost-btn"
                                      disabled={idx === 0 || busy}
                                      onClick={() => void moveMenuItem(item.id, item.name, 'up')}
                                    >
                                      Move Up
                                    </button>
                                    <button
                                      type="button"
                                      className="ghost-btn"
                                      disabled={idx === items.length - 1 || busy}
                                      onClick={() => void moveMenuItem(item.id, item.name, 'down')}
                                    >
                                      Move Down
                                    </button>
                                    <button
                                      type="button"
                                      className="ghost-btn"
                                      disabled={busy}
                                      onClick={() =>
                                        setEditing({
                                          ...item,
                                          craft_base: item.craft_base ?? styleOpt.key,
                                          imageUrl:
                                            data.images?.items?.[item.item_key]
                                            ?? data.images?.items?.[String(item.id)]
                                            ?? '',
                                          priceTry: (item.price / 100).toFixed(2)
                                        })
                                      }
                                    >
                                      Edit
                                    </button>
                                    <button
                                      type="button"
                                      className="ghost-btn"
                                      disabled={busy}
                                      onClick={() => {
                                        void apiFetch<void>(`/api/admin/menu/${item.id}`, {
                                          method: 'PATCH',
                                          token,
                                          body: {
                                            category: item.category,
                                            mealRole: item.meal_role,
                                            craftBase: item.craft_base ?? (item.category === 'Pizza' ? 'pizza' : undefined),
                                            name: item.name,
                                            description: item.description,
                                            size: item.size,
                                            price: item.price,
                                            calories: item.calories,
                                            proteinG: item.protein_g,
                                            fiberG: item.fiber_g,
                                            minutes: item.minutes,
                                            capacity: item.capacity,
                                            active: !(item.active ?? true)
                                          }
                                        })
                                          .then(() => {
                                            setNotice(`${item.active ? 'Hidden' : 'Enabled'} "${item.name}" (${item.size}).`);
                                            return loadOverview();
                                          })
                                          .catch(err => setError(err instanceof Error ? err.message : 'Update failed.'));
                                      }}
                                    >
                                      {item.active ? 'Hide' : 'Show'}
                                    </button>
                                    {confirmDeleteMenuId === item.id ? (
                                      <>
                                        <button
                                          type="button"
                                          className="danger-btn"
                                          disabled={busy}
                                          onClick={() => void softDeleteMenuItem(item.id, item.name)}
                                        >
                                          Confirm delete
                                        </button>
                                        <button
                                          type="button"
                                          className="ghost-btn"
                                          disabled={busy}
                                          onClick={() => setConfirmDeleteMenuId(null)}
                                        >
                                          Cancel
                                        </button>
                                      </>
                                    ) : (
                                      <button
                                        type="button"
                                        className="danger-btn"
                                        disabled={busy}
                                        onClick={() => setConfirmDeleteMenuId(item.id)}
                                      >
                                        Delete
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </section>
                );
                });
              })()}
            </div>
          </article>

          {(data.archivedMenu?.filter(m => Boolean(m.craft_base)).length ?? 0) > 0 && (
            <article className="panel-card">
              <div className="catalog-head">
                <div>
                  <p className="eyebrow">DELETED CRAFT BASES (KEPT IN DATABASE)</p>
                  <h2>Archived Craft Bases ({data.archivedMenu?.filter(m => Boolean(m.craft_base)).length ?? 0})</h2>
                </div>
                <button type="button" className="ghost-btn" onClick={() => setShowArchivedCraft(prev => !prev)}>
                  {showArchivedCraft ? 'Hide archived' : 'Show archived'}
                </button>
              </div>
              {showArchivedCraft && (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Base</th>
                        <th>Style</th>
                        <th>Size</th>
                        <th>Deleted At</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(data.archivedMenu ?? [])
                        .filter(m => Boolean(m.craft_base))
                        .map(item => (
                          <tr key={item.id}>
                            <td>{item.name}</td>
                            <td>{craftStyleItems.find(s => s.key === item.craft_base)?.label ?? item.craft_base}</td>
                            <td>{item.size}</td>
                            <td style={{ whiteSpace: 'nowrap' }}>{formatDateTime(item.deleted_at)}</td>
                            <td>
                              <button type="button" className="ghost-btn" disabled={busy} onClick={() => void restoreMenuItem(item.id, item.name)}>
                                Restore
                              </button>
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              )}
            </article>
          )}
            </>
          )}

          {craftSectionTab === 'steps' && (
            <TaxonomyManager
              kind="addon_section"
              eyebrow="CRAFT MENU · SECTION 3"
              title="Builder Steps (Step 2, Step 3, ...)"
              items={addonSectionItems}
              archivedItems={(data.archivedCategories ?? []).filter(c => c.kind === 'addon_section')}
              busy={busy}
              getCount={row => (data.addons ?? []).filter(a => (a.section ?? 'extra') === row.key).length}
              countLabel="ingredients"
              renderQuickActions={row => (
                <button
                  type="button"
                  className="ghost-btn"
                  onClick={() => {
                    setAddonSection(row.key as AddonSection);
                    setAddonStepFilter(row.key as AddonSection);
                    setCraftSectionTab('ingredients');
                  }}
                >
                  + Add ingredient
                </button>
              )}
              onCreate={createCategory}
              onUpdate={updateCategory}
              onMove={moveCategory}
              onDelete={softDeleteCategory}
              onRestore={restoreCategory}
            />
          )}

          {craftSectionTab === 'ingredients' && (
            <>
              <article className="panel-card">
                <p className="eyebrow">CRAFT MENU · SECTION 4</p>
                <h2>Select Craft Style &amp; Builder Step</h2>
                <div className="catalog-filters" style={{ marginBottom: 12 }}>
                  {craftStyleItems.map(opt => {
                    const count = (data.addons ?? []).filter(
                      a => !a.craft_bases || a.craft_bases.length === 0 || a.craft_bases.includes(opt.key)
                    ).length;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        aria-pressed={addonBaseFilter === opt.key}
                        onClick={() => {
                          setAddonBaseFilter(opt.key);
                          setAddonCraftBases([opt.key]);
                        }}
                      >
                        {opt.label} ({count})
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    aria-pressed={addonBaseFilter === 'all'}
                    onClick={() => {
                      setAddonBaseFilter('all');
                      setAddonCraftBases([]);
                    }}
                  >
                    All Bases ({data.addons?.length ?? 0})
                  </button>
                </div>

                <div className="catalog-filters" style={{ marginBottom: 0 }}>
                  <button
                    type="button"
                    aria-pressed={addonStepFilter === 'all'}
                    onClick={() => setAddonStepFilter('all')}
                  >
                    All Steps (Steps 2–{addonSectionItems.length + 1})
                  </button>
                  {addonSectionItems.map((sec, idx) => {
                    const count = (data.addons ?? []).filter(
                      a =>
                        (a.section ?? 'extra') === sec.key &&
                        (addonBaseFilter === 'all' ||
                          !a.craft_bases ||
                          a.craft_bases.length === 0 ||
                          a.craft_bases.includes(addonBaseFilter))
                    ).length;
                    return (
                      <button
                        key={sec.key}
                        type="button"
                        aria-pressed={addonStepFilter === sec.key}
                        onClick={() => {
                          setAddonStepFilter(sec.key);
                          setAddonSection(sec.key as AddonSection);
                        }}
                      >
                        Step {idx + 2} · {sec.label} ({count})
                      </button>
                    );
                  })}
                </div>
              </article>

              {(() => {
                const selectedStepIdx = addonSectionItems.findIndex(s => s.key === addonSection);
                const selectedStepNum = selectedStepIdx >= 0 ? selectedStepIdx + 2 : 2;
                const selectedStepLabel = addonSectionItems[selectedStepIdx]?.label ?? addonSection;
                return (
              <article className="panel-card">
            <p className="eyebrow">
              CRAFT BUILDER · STEP {selectedStepNum} ({selectedStepLabel.toUpperCase()})
            </p>
            <h2>
              Add to Step {selectedStepNum} · {selectedStepLabel}
              {addonBaseFilter !== 'all'
                ? ` — ${craftStyleItems.find(s => s.key === addonBaseFilter)?.label ?? addonBaseFilter}`
                : ''}
            </h2>
            <form className="form-grid" onSubmit={e => void createAddon(e)}>
              <label>
                Ingredient name
                <input
                  value={addonName}
                  minLength={2}
                  maxLength={60}
                  required
                  placeholder="Halloumi Strips"
                  onChange={e => setAddonName(e.target.value)}
                />
              </label>
              <label>
                Craft builder step
                <select
                  value={addonSection}
                  onChange={e => setAddonSection(e.target.value as AddonSection)}
                >
                  {addonSectionItems.map((item, idx) => (
                    <option key={item.key} value={item.key}>
                      Step {idx + 2} · {item.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Price per serving (TRY)
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max="10000"
                  value={addonPriceTry}
                  required
                  onChange={e => setAddonPriceTry(e.target.value)}
                />
              </label>
              <div className="span-2">
                <div className="small" style={{ fontWeight: 700, marginBottom: 6 }}>
                  Applies to Craft Style(s)
                </div>
                <div className="catalog-filters" style={{ marginBottom: 0 }}>
                  <button
                    type="button"
                    aria-pressed={addonCraftBases.length === 0}
                    onClick={() => setAddonCraftBases([])}
                  >
                    All Craft Styles
                  </button>
                  {craftStyleItems.map(opt => {
                    const checked = addonCraftBases.includes(opt.key);
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        aria-pressed={checked}
                        onClick={() =>
                          setAddonCraftBases(prev =>
                            prev.includes(opt.key) ? prev.filter(x => x !== opt.key) : [...prev, opt.key]
                          )
                        }
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="span-2">
                <button
                  type="button"
                  className="ghost-btn"
                  aria-expanded={showAddonAdvanced}
                  onClick={() => setShowAddonAdvanced(prev => !prev)}
                >
                  {showAddonAdvanced ? 'Hide nutrition & prep time' : 'Optional: Nutrition & Prep time'}
                </button>
              </div>
              {showAddonAdvanced && (
                <>
                  <label>
                    Calories (kcal)
                    <input type="number" min="0" max="5000" value={addonCal} required onChange={e => setAddonCal(e.target.value)} />
                  </label>
                  <label>
                    Protein (g)
                    <input type="number" min="0" max="300" value={addonProt} required onChange={e => setAddonProt(e.target.value)} />
                  </label>
                  <label>
                    Fiber (g)
                    <input type="number" min="0" max="100" value={addonFiber} required onChange={e => setAddonFiber(e.target.value)} />
                  </label>
                  <label>
                    Duration time (min)
                    <input type="number" min="0" max="60" value={addonMinutes} required onChange={e => setAddonMinutes(e.target.value)} />
                  </label>
                </>
              )}
              <button type="submit" disabled={busy}>
                Add Craft ingredient
              </button>
            </form>
          </article>
                );
              })()}

          {editingAddon && (
            <article ref={editAddonRef} className="panel-card alert-panel">
              <p className="eyebrow">
                EDITING CRAFT INGREDIENT #{editingAddon.id} ·{' '}
                {(() => {
                  const sIdx = addonSectionItems.findIndex(s => s.key === (editingAddon.section ?? 'extra'));
                  const sLabel = addonSectionItems[sIdx]?.label ?? editingAddon.section ?? 'extra';
                  return `STEP ${sIdx >= 0 ? sIdx + 2 : 2} (${sLabel.toUpperCase()})`;
                })()}
              </p>
              <h2>{editingAddon.name}</h2>
              <form className="form-grid" onSubmit={e => void saveAddonEdit(e)}>
                <label>
                  Name
                  <input
                    value={editingAddon.name}
                    minLength={2}
                    maxLength={60}
                    required
                    onChange={e => setEditingAddon({ ...editingAddon, name: e.target.value })}
                  />
                </label>
                <label>
                  Craft builder step
                  <select
                    value={editingAddon.section ?? 'extra'}
                    onChange={e => setEditingAddon({ ...editingAddon, section: e.target.value as AddonSection })}
                  >
                    {addonSectionItems.map((opt, idx) => (
                      <option key={opt.key} value={opt.key}>
                        Step {idx + 2} · {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Price (TRY)
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max="100000"
                    value={editingAddon.priceTry ?? (editingAddon.price / 100).toFixed(2)}
                    required
                    onChange={e => {
                      const val = e.target.value;
                      const num = Number(val);
                      setEditingAddon({
                        ...editingAddon,
                        priceTry: val,
                        price: Number.isFinite(num) && num >= 0 ? Math.round(num * 100) : editingAddon.price
                      });
                    }}
                  />
                </label>
                <label>
                  Calories (kcal)
                  <input
                    type="number"
                    min="0"
                    value={editingAddon.calories}
                    required
                    onChange={e => setEditingAddon({ ...editingAddon, calories: Number(e.target.value) })}
                  />
                </label>
                <label>
                  Protein (g)
                  <input
                    type="number"
                    min="0"
                    value={editingAddon.protein_g}
                    required
                    onChange={e => setEditingAddon({ ...editingAddon, protein_g: Number(e.target.value) })}
                  />
                </label>
                <label>
                  Fiber (g)
                  <input
                    type="number"
                    min="0"
                    value={editingAddon.fiber_g}
                    required
                    onChange={e => setEditingAddon({ ...editingAddon, fiber_g: Number(e.target.value) })}
                  />
                </label>
                <label>
                  Duration time (min)
                  <input
                    type="number"
                    min="0"
                    max="60"
                    value={editingAddon.minutes ?? 0}
                    required
                    onChange={e => setEditingAddon({ ...editingAddon, minutes: Number(e.target.value) })}
                  />
                </label>
                <label>
                  Visibility
                  <select
                    value={String(editingAddon.active ?? true)}
                    onChange={e => setEditingAddon({ ...editingAddon, active: e.target.value === 'true' })}
                  >
                    <option value="true">Active</option>
                    <option value="false">Hidden</option>
                  </select>
                </label>
                <div className="span-2">
                  <div className="small" style={{ fontWeight: 700, marginBottom: 6 }}>
                    Craft Base(s)
                  </div>
                  <div className="catalog-filters" style={{ marginBottom: 0 }}>
                    <button
                      type="button"
                      aria-pressed={(editingAddon.craft_bases?.length ?? 0) === 0}
                      onClick={() => setEditingAddon({ ...editingAddon, craft_bases: [] })}
                    >
                      All Craft Bases
                    </button>
                    {craftStyleItems.map(opt => {
                      const current = editingAddon.craft_bases ?? [];
                      const checked = current.includes(opt.key);
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          aria-pressed={checked}
                          onClick={() =>
                            setEditingAddon({
                              ...editingAddon,
                              craft_bases: checked ? current.filter(x => x !== opt.key) : [...current, opt.key]
                            })
                          }
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="inline-actions">
                  <button type="submit" disabled={busy}>
                    Save ingredient
                  </button>
                  <button type="button" className="ghost-btn" onClick={() => setEditingAddon(null)}>
                    Cancel
                  </button>
                </div>
              </form>
            </article>
          )}

          <article className="panel-card">
            <p className="eyebrow">CRAFT INGREDIENTS DIRECTORY</p>
            <h2>
              Proteins &amp; Add-ons{' '}
              {addonBaseFilter !== 'all'
                ? `— ${craftStyleItems.find(s => s.key === addonBaseFilter)?.label ?? addonBaseFilter} `
                : ''}
              (
              {(data.addons ?? []).filter(
                a =>
                  addonBaseFilter === 'all' ||
                  !a.craft_bases ||
                  a.craft_bases.length === 0 ||
                  a.craft_bases.includes(addonBaseFilter)
              ).length}
              )
            </h2>
            <div className="catalog-category-list">
              {addonSectionItems.map((group, groupIdx) => {
                if (addonStepFilter !== 'all' && group.key !== addonStepFilter) return null;
                const items = (data.addons ?? []).filter(
                  a =>
                    (a.section ?? 'extra') === group.key &&
                    (addonBaseFilter === 'all' ||
                      !a.craft_bases ||
                      a.craft_bases.length === 0 ||
                      a.craft_bases.includes(addonBaseFilter))
                );
                if (items.length === 0) return null;
                return (
                  <section key={group.key} className="catalog-category-block">
                    <header className="catalog-category-head">
                      <h3>
                        Step {groupIdx + 2} · {group.label}
                      </h3>
                      <span className="muted small">{items.length} item{items.length === 1 ? '' : 's'}</span>
                    </header>
                    <div className="catalog-section-block">
                      <div className="table-wrap">
                        <table>
                          <thead>
                            <tr>
                              <th>Ingredient</th>
                              <th>Craft Base(s)</th>
                              <th>Price</th>
                              <th>Macros per serving</th>
                              <th>Duration</th>
                              <th>Status</th>
                              <th>Action</th>
                            </tr>
                          </thead>
                          <tbody>
                            {items.map((addon, idx) => {
                              const baseLabel =
                                addon.craft_bases && addon.craft_bases.length > 0
                                  ? addon.craft_bases
                                      .map(b => craftStyleItems.find(s => s.key === b)?.label ?? b)
                                      .join(', ')
                                  : 'All Craft Bases';
                              return (
                                <tr key={addon.id}>
                                  <td>{addon.name}</td>
                                  <td>{baseLabel}</td>
                                  <td>+{money(addon.price)}</td>
                                  <td>
                                    {addon.calories} kcal · {addon.protein_g}g P · {addon.fiber_g}g F
                                  </td>
                                  <td>{addon.minutes ? `+${addon.minutes} min` : '0 min'}</td>
                                  <td>
                                    {addon.active === false ? (
                                      <span className="badge red">Out of Stock</span>
                                    ) : (
                                      <span className="badge green">Available</span>
                                    )}
                                  </td>
                                  <td>
                                    <div className="inline-actions">
                                      <button
                                        type="button"
                                        className={addon.active === false ? '' : 'ghost-btn'}
                                        disabled={busy}
                                        onClick={() => void toggleAddonStock(addon.id, addon.name, addon.active === false)}
                                      >
                                        {addon.active === false ? 'Make Available' : 'Out of Stock'}
                                      </button>
                                      <button
                                        type="button"
                                        className="ghost-btn"
                                        disabled={idx === 0 || busy}
                                        onClick={() => void moveAddon(addon.id, addon.name, 'up')}
                                      >
                                        Move Up
                                      </button>
                                      <button
                                        type="button"
                                        className="ghost-btn"
                                        disabled={idx === items.length - 1 || busy}
                                        onClick={() => void moveAddon(addon.id, addon.name, 'down')}
                                      >
                                        Move Down
                                      </button>
                                      <button
                                        type="button"
                                        className="ghost-btn"
                                        disabled={busy}
                                        onClick={() =>
                                          setEditingAddon({
                                            ...addon,
                                            priceTry: (addon.price / 100).toFixed(2)
                                          })
                                        }
                                      >
                                        Edit
                                      </button>
                                      {confirmDeleteAddonId === addon.id ? (
                                        <>
                                          <button
                                            type="button"
                                            className="danger-btn"
                                            disabled={busy}
                                            onClick={() => void softDeleteAddon(addon.id, addon.name)}
                                          >
                                            Confirm delete
                                          </button>
                                          <button
                                            type="button"
                                            className="ghost-btn"
                                            disabled={busy}
                                            onClick={() => setConfirmDeleteAddonId(null)}
                                          >
                                            Cancel
                                          </button>
                                        </>
                                      ) : (
                                        <button
                                          type="button"
                                          className="danger-btn"
                                          disabled={busy}
                                          onClick={() => setConfirmDeleteAddonId(addon.id)}
                                        >
                                          Delete
                                        </button>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </section>
                );
              })}
            </div>
          </article>

          {(data.archivedAddons?.length ?? 0) > 0 && (
            <article className="panel-card">
              <div className="catalog-head">
                <div>
                  <p className="eyebrow">DELETED INGREDIENTS (KEPT IN DATABASE)</p>
                  <h2>Archived Ingredients ({data.archivedAddons?.length ?? 0})</h2>
                </div>
                <button type="button" className="ghost-btn" onClick={() => setShowArchivedAddons(prev => !prev)}>
                  {showArchivedAddons ? 'Hide archived' : 'Show archived'}
                </button>
              </div>
              {showArchivedAddons && (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Ingredient</th>
                        <th>Section</th>
                        <th>Price</th>
                        <th>Deleted At</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(data.archivedAddons ?? []).map(addon => (
                        <tr key={addon.id}>
                          <td>{addon.name}</td>
                          <td>{addonSectionItems.find(s => s.key === addon.section)?.label ?? addon.section}</td>
                          <td>+{money(addon.price)}</td>
                          <td style={{ whiteSpace: 'nowrap' }}>{formatDateTime(addon.deleted_at)}</td>
                          <td>
                            <button type="button" className="ghost-btn" disabled={busy} onClick={() => void restoreAddon(addon.id, addon.name)}>
                              Restore
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </article>
          )}
            </>
          )}
        </div>
      ) : tab === 'showcase' ? (
        <div className="stack">
          <article className="panel-card">
            <div className="catalog-head">
              <div>
                <p className="eyebrow">CUSTOMER DASHBOARD · POPULAR RIGHT NOW</p>
                <h2>Top Dishes ({topKeysDraft.length} selected)</h2>
              </div>
              <div className="inline-actions">
                {topKeysDraft.length > 10 && (
                  <button
                    type="button"
                    className="ghost-btn"
                    disabled={busy}
                    onClick={() => void saveTopDishes(topKeysDraft.slice(0, 10), 'Trimmed Top Dishes to the top 10.')}
                  >
                    Reset to Top 10
                  </button>
                )}
                <button type="button" className="ghost-btn" disabled={busy} onClick={() => void syncTopOrderedDishes()}>
                  Sync Top Ordered
                </button>
                <button type="button" disabled={busy || topKeysDraft.length === 0} onClick={() => void saveTopDishes()}>
                  Save Top Dishes
                </button>
              </div>
            </div>

            {(() => {
              const q = topDishSearch.trim().toLowerCase();
              const matchingActive = dishCatalogGroups
                .filter(d => d.variants.some(v => v.active !== false))
                .filter(d => topDishFilterCat === 'all' || d.category === topDishFilterCat)
                .filter(d => {
                  if (!q) return true;
                  return (
                    d.name.toLowerCase().includes(q)
                    || d.category.toLowerCase().includes(q)
                    || d.itemKey.toLowerCase().includes(q)
                    || d.variants.some(v => (v.name_tr ?? '').toLowerCase().includes(q))
                  );
                })
                .sort((a, b) => {
                  const diff = (data.orderCounts?.[b.itemKey] ?? 0) - (data.orderCounts?.[a.itemKey] ?? 0);
                  return diff !== 0 ? diff : b.variants[0].id - a.variants[0].id;
                });
              const availableMatches = matchingActive.filter(d => !topKeysDraft.includes(d.itemKey));
              const alreadyAddedMatches = matchingActive.filter(d => topKeysDraft.includes(d.itemKey));
              const displayedAvailable = q || topDishFilterCat !== 'all' ? availableMatches : availableMatches.slice(0, 24);
              const hiddenCount = availableMatches.length - displayedAvailable.length;

              return (
                <div className="form-section" style={{ marginBottom: 18 }}>
                  <div className="form-section-head">
                    <span className="form-section-step">+</span>
                    <div>
                      <h3>Add Dish to Top Dishes</h3>
                    </div>
                  </div>
                  <div className="form-inline" style={{ marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
                    <input
                      type="search"
                      placeholder="Search dish name or category..."
                      value={topDishSearch}
                      onChange={e => setTopDishSearch(e.target.value)}
                    />
                    <select
                      aria-label="Filter available top dishes by category"
                      value={topDishFilterCat}
                      onChange={e => setTopDishFilterCat(e.target.value as 'all' | Category)}
                    >
                      <option value="all">All Categories</option>
                      {categoryOrder.map(cat => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                    {(q || topDishFilterCat !== 'all') && (
                      <button
                        type="button"
                        className="ghost-btn"
                        onClick={() => {
                          setTopDishSearch('');
                          setTopDishFilterCat('all');
                        }}
                      >
                        Clear filter
                      </button>
                    )}
                  </div>

                  {displayedAvailable.length > 0 ? (
                    <>
                      <div className="catalog-filters" style={{ marginBottom: hiddenCount > 0 ? 8 : 0 }}>
                        {displayedAvailable.map(d => {
                          const sold = data.orderCounts?.[d.itemKey] ?? 0;
                          return (
                            <button
                              key={d.itemKey}
                              type="button"
                              disabled={busy}
                              onClick={() => {
                                const next = [d.itemKey, ...topKeysDraft];
                                void saveTopDishes(next, `Added "${d.name}" to Top Dishes.`);
                              }}
                            >
                              + {d.name} ({d.category}){sold > 0 ? ` · ${sold} sold` : ''}
                            </button>
                          );
                        })}
                      </div>
                      {hiddenCount > 0 && (
                        <p className="muted small">
                          Showing {displayedAvailable.length} of {availableMatches.length} available dishes — search or pick a category to narrow down.
                        </p>
                      )}
                    </>
                  ) : alreadyAddedMatches.length > 0 ? (
                    <p className="muted small">
                      {q
                        ? `All matching dishes for "${topDishSearch.trim()}" are already in Top Dishes below.`
                        : 'All dishes in this category are already in Top Dishes below.'}
                    </p>
                  ) : (
                    <p className="muted small">
                      No dishes match <strong>&ldquo;{topDishSearch.trim()}&rdquo;</strong>.
                    </p>
                  )}

                  {q && alreadyAddedMatches.length > 0 && (
                    <div style={{ marginTop: 10 }}>
                      <p className="muted small" style={{ marginBottom: 6 }}>
                        Already in Top Dishes ({alreadyAddedMatches.length}):
                      </p>
                      <div className="catalog-filters" style={{ marginBottom: 0 }}>
                        {alreadyAddedMatches.map(d => (
                          <button
                            key={d.itemKey}
                            type="button"
                            className="ghost-btn"
                            disabled={topKeysDraft.length <= 1 || busy}
                            onClick={() => {
                              const next = topKeysDraft.filter(k => k !== d.itemKey);
                              void saveTopDishes(next, `Removed "${d.name}" from Top Dishes.`);
                            }}
                          >
                            ✓ {d.name} ({d.category}) · Remove
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}

            <div className="top-dish-list">
              {topKeysDraft.map((key, idx) => {
                const dish = dishCatalogGroups.find(d => d.itemKey === key);
                if (!dish) return null;
                const sample = dish.variants[0];
                const sold = data.orderCounts?.[dish.itemKey] ?? 0;
                return (
                  <div key={key} className="top-dish-row">
                    <div className="admin-item-cell">
                      <span className="top-dish-rank">{idx + 1}</span>
                      <span className="admin-thumb" style={backgroundStyle(resolveItemImage(imagesDraft, sample))} />
                      <div>
                        <strong>{dish.name}</strong>
                        <div className="muted small">
                          {dish.category} · {money(sample.price)}
                          {sold > 0 ? ` · ${sold} sold` : ''}
                        </div>
                      </div>
                    </div>
                    <div className="inline-actions">
                      <button
                        type="button"
                        className="ghost-btn"
                        disabled={idx === 0 || busy}
                        onClick={() => {
                          const next = [...topKeysDraft];
                          [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                          void saveTopDishes(next, `Moved "${dish.name}" up to #${idx}.`);
                        }}
                      >
                        Move Up
                      </button>
                      <button
                        type="button"
                        className="ghost-btn"
                        disabled={idx === topKeysDraft.length - 1 || busy}
                        onClick={() => {
                          const next = [...topKeysDraft];
                          [next[idx], next[idx + 1]] = [next[idx + 1], next[idx]];
                          void saveTopDishes(next, `Moved "${dish.name}" down to #${idx + 2}.`);
                        }}
                      >
                        Move Down
                      </button>
                      <button
                        type="button"
                        className="danger-btn"
                        disabled={topKeysDraft.length <= 1 || busy}
                        onClick={() => {
                          const next = topKeysDraft.filter(k => k !== key);
                          void saveTopDishes(next, `Removed "${dish.name}" from Top Dishes.`);
                        }}
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </article>

          <article className="panel-card">
            <div className="catalog-head">
              <div>
                <p className="eyebrow">CUSTOMER STOREFRONT &amp; DISH PHOTOS</p>
                <h2>Pictures Manager</h2>
              </div>
              <button type="button" disabled={busy} onClick={() => void saveAllImages()}>
                Save All Pictures
              </button>
            </div>

            <div className="picture-grid">
              <div className="picture-card">
                <h4>Home Hero Banner &amp; Backdrop</h4>
                <PhotoField
                  value={imagesDraft.hero ?? ''}
                  fallbackUrl="/hero-craft.jpg"
                  showFallbackPreview
                  onChange={url => setImagesDraft(prev => ({ ...prev, hero: url }))}
                  onError={setError}
                />
              </div>
              <div className="picture-card">
                <h4>Default Fallback Photo</h4>
                <PhotoField
                  value={imagesDraft.defaultItem ?? ''}
                  fallbackUrl="/hero-craft.jpg"
                  showFallbackPreview
                  onChange={url => setImagesDraft(prev => ({ ...prev, defaultItem: url }))}
                  onError={setError}
                />
              </div>
              {categoryOrder.map(cat => (
                <div key={cat} className="picture-card">
                  <h4>Category Cover: {cat}</h4>
                  <PhotoField
                    value={imagesDraft.categories?.[cat] ?? ''}
                    fallbackUrl="/hero-craft.jpg"
                    showFallbackPreview
                    onChange={url =>
                      setImagesDraft(prev => ({
                        ...prev,
                        categories: { ...(prev.categories ?? {}), [cat]: url }
                      }))
                    }
                    onError={setError}
                  />
                </div>
              ))}
            </div>

            <p className="muted small" style={{ marginTop: 14 }}>
              Individual dish &amp; craft base photos are edited directly inside <strong>Main Menu</strong> and <strong>Craft Menu</strong>.
            </p>

            <div className="form-footer" style={{ marginTop: 16 }}>
              <button type="button" disabled={busy} onClick={() => void saveAllImages()}>
                Save All Pictures
              </button>
            </div>
          </article>
        </div>
      ) : tab === 'tables' ? (
        <div className="stack">
          <article className="panel-card">
            <p className="eyebrow">ADD DINING TABLE</p>
            <h2>Create table & QR code</h2>
            <form className="form-inline" onSubmit={e => void createTable(e)}>
              <input
                placeholder="Label (e.g. Table 04)"
                value={tableLabel}
                minLength={2}
                maxLength={40}
                required
                onChange={e => setTableLabel(e.target.value)}
              />
              <input
                placeholder="QR slug (e.g. table-04)"
                value={tableSlug}
                minLength={3}
                maxLength={30}
                pattern="[a-z0-9]+(-[a-z0-9]+)*"
                title="Lowercase letters, numbers, and hyphens only (e.g. table-04)"
                required
                onChange={e => setTableSlug(e.target.value.toLowerCase())}
              />
              <button type="submit" disabled={busy}>
                Create table
              </button>
            </form>
          </article>

          <div className="staff-grid">
            {data.tables.map(table => (
              <TableQrCard
                key={table.id}
                label={table.label}
                qrSlug={table.qr_slug}
                currentQrToken={table.current_qr_token}
                qrRotatedAt={table.qr_rotated_at}
                active={table.active}
                onToggle={() => {
                  void apiFetch<void>(`/api/admin/tables/${table.id}`, {
                    method: 'PATCH',
                    token,
                    body: { label: table.label, active: !table.active }
                  })
                    .then(loadOverview)
                    .catch(err => setError(err instanceof Error ? err.message : 'Update failed.'));
                }}
                onRotate={() => {
                  void apiFetch<{ currentQrToken: string }>(`/api/admin/tables/${table.id}/rotate-qr`, {
                    method: 'POST',
                    token
                  })
                    .then(loadOverview)
                    .catch(err => setError(err instanceof Error ? err.message : 'QR rotation failed.'));
                }}
              />
            ))}
          </div>
        </div>
      ) : (
        <div className="stack">
          <article className="panel-card">
            <p className="eyebrow">ADD STAFF ACCOUNT</p>
            <h2>Create role-scoped login</h2>
            <form className="form-grid" autoComplete="off" onSubmit={e => void createStaff(e)}>
              <label>
                Full name
                <input
                  name="new-staff-fullname"
                  autoComplete="off"
                  value={staffName}
                  minLength={2}
                  maxLength={60}
                  required
                  placeholder="Enter full name"
                  onChange={e => setStaffName(e.target.value)}
                />
              </label>
              <label>
                Username
                <input
                  name="new-staff-username"
                  autoComplete="off"
                  readOnly={!staffFormUnlocked}
                  onFocus={() => setStaffFormUnlocked(true)}
                  onPointerDown={() => setStaffFormUnlocked(true)}
                  value={staffUser}
                  minLength={3}
                  maxLength={30}
                  pattern="[a-z0-9][a-z0-9._-]{2,29}"
                  title="3-30 lowercase characters: letters, numbers, ., _, or -"
                  required
                  placeholder="e.g. chef.ali"
                  onChange={e => setStaffUser(e.target.value.toLowerCase())}
                />
              </label>
              <label>
                Role
                <select
                  value={staffRole}
                  onChange={e => {
                    const next = e.target.value as StaffRole;
                    setStaffRole(next);
                    if (next === 'kitchen') { setStaffDept('kitchen'); setStaffJobTitle('Assistant Chef'); setStaffPayType('hourly'); }
                    else if (next === 'cashier') { setStaffDept('service'); setStaffJobTitle('Cashier'); setStaffPayType('hourly'); }
                    else if (next === 'admin') { setStaffDept('management'); setStaffJobTitle('Admin Manager'); setStaffPayType('monthly'); }
                    else { setStaffDept('management'); setStaffJobTitle('Administration Director'); setStaffPayType('monthly'); }
                  }}
                >
                  <option value="kitchen">kitchen</option>
                  <option value="cashier">cashier</option>
                  <option value="admin">admin</option>
                  <option value="administration">administration</option>
                </select>
              </label>
              <label>
                Department
                <select value={staffDept} onChange={e => setStaffDept(e.target.value as StaffDepartment)}>
                  <option value="kitchen">Kitchen (Chef &amp; Assistant)</option>
                  <option value="service">Service (Waiters &amp; Cashier)</option>
                  <option value="management">Management (Admin &amp; Director)</option>
                </select>
              </label>
              <label>
                Job title
                <input
                  value={staffJobTitle}
                  maxLength={60}
                  placeholder="Head Chef, Waiter, etc."
                  onChange={e => setStaffJobTitle(e.target.value)}
                />
              </label>
              <label>
                Pay type
                <select value={staffPayType} onChange={e => setStaffPayType(e.target.value as PayType)}>
                  <option value="hourly">Hourly (QR Timer) + Bonus</option>
                  <option value="monthly">Monthly Salary + Bonus</option>
                </select>
              </label>
              <label>
                {staffPayType === 'monthly' ? 'Monthly salary (TRY)' : 'Hourly rate (TRY/hr)'}
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={staffRateTry}
                  onChange={e => setStaffRateTry(e.target.value)}
                />
              </label>
              <label>
                Bonus (TRY)
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={staffBonusTry}
                  onChange={e => setStaffBonusTry(e.target.value)}
                />
              </label>
              <label>
                Passcode
                <input
                  type="password"
                  name="new-staff-passcode"
                  autoComplete="new-password"
                  readOnly={!staffFormUnlocked}
                  onFocus={() => setStaffFormUnlocked(true)}
                  onPointerDown={() => setStaffFormUnlocked(true)}
                  minLength={6}
                  maxLength={64}
                  value={staffPasscode}
                  required
                  placeholder="Min 6 chars (letters + numbers)"
                  onChange={e => setStaffPasscode(e.target.value)}
                />
              </label>
              <button type="submit" disabled={busy}>
                Create staff account
              </button>
            </form>
          </article>

          {resetTarget && (
            <article className="panel-card alert-panel">
              <p className="eyebrow">RESET PASSCODE</p>
              <h2>New passcode for @{resetTarget.username}</h2>
              <form className="form-inline" autoComplete="off" onSubmit={e => void submitResetPasscode(e)}>
                <input
                  type="password"
                  name="reset-staff-passcode"
                  autoComplete="new-password"
                  minLength={6}
                  maxLength={64}
                  required
                  value={resetPasscode}
                  placeholder="Min 6 chars (letters + numbers)"
                  onChange={e => setResetPasscode(e.target.value)}
                />
                <button type="submit" disabled={busy}>
                  Save passcode
                </button>
                <button
                  type="button"
                  className="ghost-btn"
                  onClick={() => {
                    setResetTarget(null);
                    setResetPasscode('');
                  }}
                >
                  Cancel
                </button>
              </form>
            </article>
          )}

          <article className="panel-card">
            <p className="eyebrow">STAFF DIRECTORY</p>
            <h2>Accounts ({data.staff.length})</h2>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Username</th>
                    <th>Role</th>
                    <th>Status</th>
                    <th>Created</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {data.staff.map(acc => {
                    const isSelf = Number(acc.id) === currentUser.id;
                    return (
                      <tr key={acc.id}>
                        <td>
                          {acc.name} {isSelf && <span className="muted small">(You)</span>}
                          {(acc.job_title || acc.pay_type) && (
                            <div className="muted small" style={{ textTransform: 'capitalize' }}>
                              {acc.department ?? '—'} · {acc.job_title || acc.role} ·{' '}
                              {acc.pay_type === 'monthly'
                                ? `Monthly · ${money(acc.monthly_salary_minor ?? 0)}/mo`
                                : `Hourly QR · ${money(acc.hourly_rate_minor ?? 0)}/hr`}
                              {(acc.bonus_minor ?? 0) > 0 ? ` · Bonus ${money(acc.bonus_minor ?? 0)}` : ''}
                            </div>
                          )}
                        </td>
                        <td>
                          <code>{acc.username}</code>
                        </td>
                        <td>
                          <select
                            aria-label={`Role for ${acc.username}`}
                            value={acc.role}
                            disabled={isSelf || busy}
                            onChange={e => {
                              const nextRole = e.target.value as StaffRole;
                              setError('');
                              setNotice('');
                              void apiFetch<void>(`/api/admin/staff/${acc.id}`, {
                                method: 'PATCH',
                                token,
                                body: { role: nextRole, active: acc.active }
                              })
                                .then(() => {
                                  setNotice(`Changed @${acc.username} role to ${nextRole}.`);
                                  return loadOverview();
                                })
                                .catch(err => setError(err instanceof Error ? err.message : 'Role update failed.'));
                            }}
                          >
                            <option value="kitchen">kitchen</option>
                            <option value="cashier">cashier</option>
                            <option value="admin">admin</option>
                            <option value="administration">administration</option>
                          </select>
                        </td>
                        <td>{acc.active ? 'Active' : 'Disabled'}</td>
                        <td style={{ whiteSpace: 'nowrap' }}>{formatDateTime(acc.created_at)}</td>
                        <td>
                          <div className="inline-actions">
                            <button
                              type="button"
                              className="ghost-btn"
                              disabled={isSelf || busy}
                              title={isSelf ? 'You cannot disable your own active admin account' : undefined}
                              onClick={() => {
                                setError('');
                                setNotice('');
                                void apiFetch<void>(`/api/admin/staff/${acc.id}`, {
                                  method: 'PATCH',
                                  token,
                                  body: { role: acc.role, active: !acc.active }
                                })
                                  .then(() => {
                                    setNotice(`${acc.active ? 'Disabled' : 'Enabled'} @${acc.username}.`);
                                    return loadOverview();
                                  })
                                  .catch(err => setError(err instanceof Error ? err.message : 'Update failed.'));
                              }}
                            >
                              {acc.active ? 'Disable' : 'Enable'}
                            </button>
                            <button
                              type="button"
                              className="ghost-btn"
                              disabled={busy}
                              onClick={() => {
                                setError('');
                                setResetTarget({ id: acc.id, username: acc.username, role: acc.role, active: acc.active });
                                setResetPasscode('');
                              }}
                            >
                              Reset passcode
                            </button>
                            {confirmDeleteId === acc.id ? (
                              <>
                                <button
                                  type="button"
                                  className="danger-btn"
                                  disabled={busy}
                                  onClick={() => void softDeleteStaff(acc.id, acc.username)}
                                >
                                  Confirm delete
                                </button>
                                <button
                                  type="button"
                                  className="ghost-btn"
                                  disabled={busy}
                                  onClick={() => setConfirmDeleteId(null)}
                                >
                                  Cancel
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                className="danger-btn"
                                disabled={isSelf || busy}
                                title={
                                  isSelf
                                    ? 'You cannot delete your own active admin account'
                                    : 'Delete login access (record stays preserved in database)'
                                }
                                onClick={() => setConfirmDeleteId(acc.id)}
                              >
                                Delete
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </article>

          {(data.archivedStaff?.length ?? 0) > 0 && (
            <article className="panel-card">
              <div className="catalog-head">
                <div>
                  <p className="eyebrow">DELETED ACCOUNTS (KEPT IN DATABASE)</p>
                  <h2>Archived Staff ({data.archivedStaff?.length ?? 0})</h2>
                </div>
                <button type="button" className="ghost-btn" onClick={() => setShowArchived(prev => !prev)}>
                  {showArchived ? 'Hide archived' : 'Show archived records'}
                </button>
              </div>
              {showArchived && (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Name</th>
                        <th>Username</th>
                        <th>Role</th>
                        <th>Deleted At</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(data.archivedStaff ?? []).map(acc => (
                        <tr key={acc.id}>
                          <td>{acc.name}</td>
                          <td>
                            <code>{acc.username}</code>
                          </td>
                          <td>{acc.role}</td>
                          <td style={{ whiteSpace: 'nowrap' }}>{formatDateTime(acc.deleted_at)}</td>
                          <td>
                            <button
                              type="button"
                              className="ghost-btn"
                              disabled={busy}
                              onClick={() => void restoreStaff(acc.id, acc.username)}
                            >
                              Restore
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </article>
          )}
        </div>
      )}
    </>
  );
}

const ADMIN_PAGE_TITLES: Record<AdminTab, string> = {
  menu: 'Main Menu Admin',
  craft: 'Craft Menu Admin',
  showcase: 'Top Dishes & Pictures',
  tables: 'Table QR Codes',
  staff: 'Staff Accounts'
};

export function AdminPage({ initialTab = 'menu', onNavigate }: { initialTab?: AdminTab; onNavigate: (path: string) => void }) {
  return (
    <StaffLayout
      requiredRole="admin"
      title={ADMIN_PAGE_TITLES[initialTab]}
      subtitle=""
      onNavigate={onNavigate}
    >
      {({ token, user }) => <AdminConsole token={token} currentUser={user} initialTab={initialTab} onNavigate={onNavigate} />}
    </StaffLayout>
  );
}
