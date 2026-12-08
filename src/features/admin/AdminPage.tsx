import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import QRCode from 'qrcode';
import { io } from 'socket.io-client';
import { apiFetch } from '../../shared/api';
import { money } from '../../shared/format';
import type { AdminOverview, Category, MealRole, MenuVariant, StaffRole, StaffUser } from '../../shared/types';
import { StaffLayout } from '../staff/StaffLayout';

function TableQrCard({
  label,
  qrSlug,
  currentQrToken,
  active,
  onToggle,
  onRotate
}: {
  label: string;
  qrSlug: string;
  currentQrToken: string;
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

function AdminConsole({ token, currentUser }: { token: string; currentUser: StaffUser }) {
  const [tab, setTab] = useState<'menu' | 'tables' | 'staff'>('menu');
  const [data, setData] = useState<AdminOverview | null>(null);
  const [editing, setEditing] = useState<MenuVariant | null>(null);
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

  // New table form
  const [tableLabel, setTableLabel] = useState('');
  const [tableSlug, setTableSlug] = useState('');

  // New staff form
  const [staffName, setStaffName] = useState('');
  const [staffUser, setStaffUser] = useState('');
  const [staffRole, setStaffRole] = useState<StaffRole>('kitchen');
  const [staffPasscode, setStaffPasscode] = useState('');
  const [resetTarget, setResetTarget] = useState<{ id: string; username: string; role: StaffRole; active: boolean } | null>(null);
  const [resetPasscode, setResetPasscode] = useState('');

  const loadOverview = useCallback(async () => {
    setError('');
    try {
      const overview = await apiFetch<AdminOverview>('/api/admin/overview', { token });
      setData(overview);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load admin overview.');
    }
  }, [token]);

  useEffect(() => {
    void loadOverview();
    const socket = io();
    socket.on('connect', () => {
      socket.emit('subscribe:staff', { token, role: 'admin' }, (ack: { ok: boolean; error?: string }) => {
        if (!ack?.ok) setError(ack?.error ?? 'Socket authorization failed.');
      });
      void loadOverview();
    });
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
          stock: Number(newStock)
        }
      });
      setNotice(`Added "${newName.trim()}" (${newSize.trim()}) to menu.`);
      setNewName('');
      setNewDesc('');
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
          name: editing.name,
          description: editing.description,
          size: editing.size,
          price: editing.price,
          calories: editing.calories,
          proteinG: editing.protein_g,
          fiberG: editing.fiber_g,
          minutes: editing.minutes,
          capacity: editing.capacity,
          active: editing.active ?? true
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
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiFetch<void>('/api/admin/staff', {
        method: 'POST',
        token,
        body: { name: cleanName, username: cleanUser, role: staffRole, passcode: staffPasscode }
      });
      setNotice(`Created ${staffRole} account @${cleanUser} for ${cleanName}.`);
      setStaffName('');
      setStaffUser('');
      setStaffPasscode('');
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
        <button type="button" aria-pressed={tab === 'menu'} onClick={() => setTab('menu')}>
          Menu, Nutrition & Prep
        </button>
        <button type="button" aria-pressed={tab === 'tables'} onClick={() => setTab('tables')}>
          Table QR Codes
        </button>
        <button type="button" aria-pressed={tab === 'staff'} onClick={() => setTab('staff')}>
          Staff Accounts
        </button>
      </div>

      {!data ? (
        <article className="status-card">
          <h2>Loading admin data...</h2>
        </article>
      ) : tab === 'menu' ? (
        <div className="stack">
          <article className="panel-card">
            <p className="eyebrow">ADD MENU VARIANT</p>
            <h2>New dish or portion size</h2>
            <form className="form-grid" onSubmit={e => void createMenuItem(e)}>
              <label>
                Name
                <input value={newName} required onChange={e => setNewName(e.target.value)} placeholder="Truffle Mushroom Pizza" />
              </label>
              <label>
                Category
                <select value={newCategory} onChange={e => setNewCategory(e.target.value as Category)}>
                  <option value="Pizza">Pizza</option>
                  <option value="Sandwiches">Sandwiches</option>
                  <option value="Appetizers">Appetizers</option>
                  <option value="Sides">Sides</option>
                  <option value="Drinks">Drinks</option>
                </select>
              </label>
              <label>
                Meal slot
                <select value={newMealRole} onChange={e => setNewMealRole(e.target.value as MealRole)}>
                  <option value="main">Main</option>
                  <option value="side">Side</option>
                  <option value="drink">Drink</option>
                  <option value="extra">Appetizer / Extra</option>
                </select>
              </label>
              <label>
                Size
                <input value={newSize} required onChange={e => setNewSize(e.target.value)} />
              </label>
              <label>
                Price (TRY)
                <input type="number" step="0.01" min="0" value={newPriceTry} required onChange={e => setNewPriceTry(e.target.value)} />
              </label>
              <label>
                Calories (kcal)
                <input type="number" min="0" value={newCal} required onChange={e => setNewCal(e.target.value)} />
              </label>
              <label>
                Protein (g)
                <input type="number" min="0" value={newProt} required onChange={e => setNewProt(e.target.value)} />
              </label>
              <label>
                Fiber (g)
                <input type="number" min="0" value={newFiber} required onChange={e => setNewFiber(e.target.value)} />
              </label>
              <label>
                Prep minutes
                <input type="number" min="1" value={newMinutes} required onChange={e => setNewMinutes(e.target.value)} />
              </label>
              <label>
                Batch capacity
                <input type="number" min="1" value={newCapacity} required onChange={e => setNewCapacity(e.target.value)} />
              </label>
              <label>
                Initial kitchen stock
                <input type="number" min="0" value={newStock} required onChange={e => setNewStock(e.target.value)} />
              </label>
              <label className="span-2">
                Description
                <input value={newDesc} onChange={e => setNewDesc(e.target.value)} placeholder="Short menu description" />
              </label>
              <button type="submit" disabled={busy}>
                Add menu variant
              </button>
            </form>
          </article>

          {editing && (
            <article className="panel-card alert-panel">
              <p className="eyebrow">EDITING VARIANT #{editing.id}</p>
              <h2>
                {editing.name} ({editing.size})
              </h2>
              <form className="form-grid" onSubmit={e => void saveMenuEdit(e)}>
                <label>
                  Name
                  <input value={editing.name} required onChange={e => setEditing({ ...editing, name: e.target.value })} />
                </label>
                <label>
                  Category
                  <select value={editing.category} onChange={e => setEditing({ ...editing, category: e.target.value as Category })}>
                    <option value="Pizza">Pizza</option>
                    <option value="Sandwiches">Sandwiches</option>
                    <option value="Appetizers">Appetizers</option>
                    <option value="Sides">Sides</option>
                    <option value="Drinks">Drinks</option>
                  </select>
                </label>
                <label>
                  Size
                  <input value={editing.size} required onChange={e => setEditing({ ...editing, size: e.target.value })} />
                </label>
                <label>
                  Price (minor kuruş)
                  <input
                    type="number"
                    min="0"
                    value={editing.price}
                    required
                    onChange={e => setEditing({ ...editing, price: Number(e.target.value) })}
                  />
                </label>
                <label>
                  Calories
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
                  Prep min
                  <input
                    type="number"
                    min="1"
                    value={editing.minutes}
                    required
                    onChange={e => setEditing({ ...editing, minutes: Number(e.target.value) })}
                  />
                </label>
                <label>
                  Batch cap
                  <input
                    type="number"
                    min="1"
                    value={editing.capacity}
                    required
                    onChange={e => setEditing({ ...editing, capacity: Number(e.target.value) })}
                  />
                </label>
                <label>
                  Active
                  <select
                    value={String(editing.active ?? true)}
                    onChange={e => setEditing({ ...editing, active: e.target.value === 'true' })}
                  >
                    <option value="true">Active</option>
                    <option value="false">Hidden</option>
                  </select>
                </label>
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

          <article className="panel-card">
            <p className="eyebrow">MENU CATALOG</p>
            <h2>All variants ({data.menu.length})</h2>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Category</th>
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
                  {data.menu.map(item => (
                    <tr key={item.id}>
                      <td>#{item.id}</td>
                      <td>{item.category}</td>
                      <td>{item.name}</td>
                      <td>{item.size}</td>
                      <td>{money(item.price)}</td>
                      <td>
                        {item.calories} kcal · {item.protein_g}g P · {item.fiber_g}g F
                      </td>
                      <td>
                        {item.minutes} min / {item.capacity} batch
                      </td>
                      <td>{item.active ? 'Active' : 'Hidden'}</td>
                      <td>
                        <button type="button" className="ghost-btn" onClick={() => setEditing({ ...item })}>
                          Edit
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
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
            <p className="muted small">
              Restrictions: username 3–30 chars (<code>a-z</code>, <code>0-9</code>, <code>. _ -</code>); passcode 6–64 chars with letters &amp; numbers, no spaces, and cannot match the username.
            </p>
            <form className="form-grid" onSubmit={e => void createStaff(e)}>
              <label>
                Full name
                <input
                  value={staffName}
                  minLength={2}
                  maxLength={60}
                  required
                  placeholder="Mahmoud Dib"
                  onChange={e => setStaffName(e.target.value)}
                />
              </label>
              <label>
                Username
                <input
                  value={staffUser}
                  minLength={3}
                  maxLength={30}
                  pattern="[a-z0-9][a-z0-9._-]{2,29}"
                  title="3-30 lowercase characters: letters, numbers, ., _, or -"
                  required
                  placeholder="mahmoud111"
                  onChange={e => setStaffUser(e.target.value.toLowerCase())}
                />
              </label>
              <label>
                Role
                <select value={staffRole} onChange={e => setStaffRole(e.target.value as StaffRole)}>
                  <option value="kitchen">kitchen</option>
                  <option value="cashier">cashier</option>
                  <option value="admin">admin</option>
                  <option value="administration">administration</option>
                </select>
              </label>
              <label>
                Passcode
                <input
                  type="password"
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
              <form className="form-inline" onSubmit={e => void submitResetPasscode(e)}>
                <input
                  type="password"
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
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </article>
        </div>
      )}
    </>
  );
}

export function AdminPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  return (
    <StaffLayout
      requiredRole="admin"
      title="Menu, QR & Staff Admin"
      subtitle="Manage menu items, pricing, nutrition profiles, batch prep times, scannable table QR codes, and staff accounts."
      onNavigate={onNavigate}
    >
      {({ token, user }) => <AdminConsole token={token} currentUser={user} />}
    </StaffLayout>
  );
}
