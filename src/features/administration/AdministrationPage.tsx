import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import QRCode from 'qrcode';
import { io } from 'socket.io-client';
import { apiFetch } from '../../shared/api';
import {
  downloadCsv,
  formatDate,
  formatDateTime,
  formatShiftDuration,
  matchesDateFilter,
  money,
  resolveDateFilterBounds,
  toLocalYmd
} from '../../shared/format';
import type { DateFilterPreset } from '../../shared/format';
import type {
  AdministrationOverview,
  AttendanceQrConfig,
  CategoryConfig,
  ConsumptionLogRow,
  ConsumptionRow,
  ExpenseCategory,
  ExpenseRecurrence,
  InventoryItem,
  PnlSettings,
  ReviewRow
} from '../../shared/types';
import { DateRangeFilterBar } from '../staff/DateRangeFilterBar';
import { SessionBillModal, useSessionBillModal } from '../staff/SessionBillModal';
import { SocketStatusPill } from '../staff/SocketStatusPill';
import { RecipeEditor } from '../staff/RecipeEditor';
import { StaffLayout } from '../staff/StaffLayout';
import { PayrollPanel } from './PayrollPanel';
import { TaxBillingPanel, formatBillingSummaryBadge } from './TaxBillingPanel';

const DEFAULT_UNITS = ['kg', 'g', 'liters', 'pcs', 'boxes', 'packs'];

const WASTE_CAT_LABELS: Record<string, string> = {
  spoiled: 'Spoiled / Expired',
  overcooked: 'Burned / Overcooked',
  dropped: 'Dropped / Spill',
  guest_return: 'Guest Return',
  prep_trim: 'Prep Trim',
  end_of_day: 'End-of-Day Leftover',
  other: 'Other'
};

function AdministrationConsole({ token }: { token: string }) {
  const [tab, setTab] = useState<'inventory' | 'recipes' | 'consumption' | 'pnl' | 'payroll' | 'tax' | 'attendance' | 'reviews'>('inventory');
  const [data, setData] = useState<AdministrationOverview | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [socketConnected, setSocketConnected] = useState(false);

  // Purchased supply & product type controls
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [invSearch, setInvSearch] = useState('');
  const [newTypeName, setNewTypeName] = useState('');
  const [addingTypeInline, setAddingTypeInline] = useState(false);
  const [editingType, setEditingType] = useState<CategoryConfig | null>(null);
  const [confirmRemoveTypeId, setConfirmRemoveTypeId] = useState<number | null>(null);
  const [confirmTableTypeId, setConfirmTableTypeId] = useState<number | null>(null);
  const [showArchivedTypes, setShowArchivedTypes] = useState(false);
  const [showArchivedInv, setShowArchivedInv] = useState(false);

  // New purchased supply item
  const [invName, setInvName] = useState('');
  const [invType, setInvType] = useState('Proteins & Meat');
  const [invSku, setInvSku] = useState('');
  const [invUnit, setInvUnit] = useState('kg');
  const [invQty, setInvQty] = useState('30');
  const [invReorder, setInvReorder] = useState('5');
  const [invUnitCostTry, setInvUnitCostTry] = useState('0');
  const [editingInv, setEditingInv] = useState<InventoryItem | null>(null);
  const [editingInvCostTry, setEditingInvCostTry] = useState('0');
  const [recipeRefreshTick, setRecipeRefreshTick] = useState(0);
  const [confirmDeleteInvId, setConfirmDeleteInvId] = useState<string | null>(null);

  // Movement inputs per inventory row
  const [movQty, setMovQty] = useState<Record<string, string>>({});
  const [movType, setMovType] = useState<Record<string, 'restock' | 'transfer_to_kitchen' | 'waste' | 'adjustment'>>({});
  const [movReason, setMovReason] = useState<Record<string, string>>({});

  // Attendance form
  const [attStaffId, setAttStaffId] = useState('');
  const [attStatus, setAttStatus] = useState<'present' | 'late'>('present');
  const [attNotes, setAttNotes] = useState('');

  // Reviews filter
  const [reviewFilter, setReviewFilter] = useState<'all' | ReviewRow['status']>('all');

  // Date range filters for history & audit logs
  const [movDatePreset, setMovDatePreset] = useState<DateFilterPreset>('all');
  const [movFromDate, setMovFromDate] = useState('');
  const [movToDate, setMovToDate] = useState('');

  const [historyDatePreset, setHistoryDatePreset] = useState<DateFilterPreset>('all');
  const [historySelectedDay, setHistorySelectedDay] = useState(() => toLocalYmd());
  const [historyFromDate, setHistoryFromDate] = useState('');
  const [historyToDate, setHistoryToDate] = useState('');
  const [pnlReport, setPnlReport] = useState<{
    profitAndLoss: AdministrationOverview['profitAndLoss'];
    pnlSettings?: AdministrationOverview['pnlSettings'];
    payroll?: AdministrationOverview['payroll'];
    operatingExpenses?: AdministrationOverview['operatingExpenses'];
    orderHistory: AdministrationOverview['orderHistory'];
    refunds?: AdministrationOverview['refunds'];
    voids?: AdministrationOverview['voids'];
    wasteLog?: AdministrationOverview['wasteLog'];
    wasteByCategory?: AdministrationOverview['wasteByCategory'];
    peakHours?: AdministrationOverview['peakHours'];
    dishMargins?: AdministrationOverview['dishMargins'];
    paymentBreakdown?: AdministrationOverview['paymentBreakdown'];
  } | null>(null);
  const [pnlLoading, setPnlLoading] = useState(false);
  const [extraExpensesInput, setExtraExpensesInput] = useState('');
  const [expName, setExpName] = useState('');
  const [expCategory, setExpCategory] = useState<ExpenseCategory>('rent');
  const [expAmountTry, setExpAmountTry] = useState('');
  const [expRecurrence, setExpRecurrence] = useState<ExpenseRecurrence>('monthly');
  const [expDate, setExpDate] = useState(() => toLocalYmd());
  const [expNotes, setExpNotes] = useState('');
  const [editingExpId, setEditingExpId] = useState<string | null>(null);
  const [editExpAmtTry, setEditExpAmtTry] = useState('');
  const [editExpCat, setEditExpCat] = useState<ExpenseCategory>('other');

  const [attDatePreset, setAttDatePreset] = useState<DateFilterPreset>('all');
  const [attSelectedDay, setAttSelectedDay] = useState(() => toLocalYmd());
  const [attFromDate, setAttFromDate] = useState('');
  const [attToDate, setAttToDate] = useState('');
  const [attQrSvg, setAttQrSvg] = useState('');
  const [attCutoffInput, setAttCutoffInput] = useState('');

  const [reviewDatePreset, setReviewDatePreset] = useState<DateFilterPreset>('all');
  const [reviewFromDate, setReviewFromDate] = useState('');
  const [reviewToDate, setReviewToDate] = useState('');

  // Consumption report easy date filter (backed by /api/administration/consumption)
  const [consPreset, setConsPreset] = useState<DateFilterPreset>('all');
  const [consSelectedDay, setConsSelectedDay] = useState(() => toLocalYmd());
  const [consFromDate, setConsFromDate] = useState('');
  const [consToDate, setConsToDate] = useState('');
  const [consReport, setConsReport] = useState<{
    consumption: ConsumptionRow[];
    summary: AdministrationOverview['summary'];
    consumptionLog: ConsumptionLogRow[];
  } | null>(null);
  const [consLoading, setConsLoading] = useState(false);

  const billModal = useSessionBillModal(token);

  const loadOverview = useCallback(async () => {
    setError('');
    try {
      const overview = await apiFetch<AdministrationOverview>('/api/administration/overview', { token });
      setData(overview);
      setRecipeRefreshTick(t => t + 1);
      setAttStaffId(prev => prev || (overview.staff[0]?.id ?? ''));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load administration data.');
    }
  }, [token]);

  useEffect(() => {
    void loadOverview();
    const socket = io();
    socket.on('connect', () => {
      setSocketConnected(true);
      socket.emit('subscribe:staff', { token, role: 'administration' }, (ack: { ok: boolean; error?: string }) => {
        if (!ack?.ok) setError(ack?.error ?? 'Socket authorization failed.');
      });
      void loadOverview();
    });
    socket.on('disconnect', () => setSocketConnected(false));
    socket.on('administration:changed', () => {
      void loadOverview();
    });
    return () => {
      socket.disconnect();
    };
  }, [token, loadOverview]);

  async function addInventoryItem(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiFetch<void>('/api/administration/inventory', {
        method: 'POST',
        token,
        body: {
          name: invName,
          productType: invType,
          sku: invSku,
          unit: invUnit,
          storageQuantity: Number(invQty),
          reorderLevel: Number(invReorder),
          unitCostMinor: Math.max(0, Math.round((Number(invUnitCostTry) || 0) * 100))
        }
      });
      setNotice(`Added "${invName.trim()}" (${invQty} ${invUnit}) to ${invType}.`);
      setInvName('');
      setInvSku('');
      setInvUnitCostTry('0');
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add product.');
    } finally {
      setBusy(false);
    }
  }

  async function saveInventoryEdit(e: FormEvent) {
    e.preventDefault();
    if (!editingInv) return;
    const costNum = Number(editingInvCostTry);
    if (!Number.isFinite(costNum) || costNum < 0) {
      setError('Enter a valid non-negative unit cost in TRY.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiFetch<void>(`/api/administration/inventory/${editingInv.id}`, {
        method: 'PATCH',
        token,
        body: {
          name: editingInv.name,
          productType: editingInv.product_type,
          unit: editingInv.unit,
          reorderLevel: editingInv.reorder_level,
          unitCostMinor: Math.round(costNum * 100)
        }
      });
      setNotice(`Updated "${editingInv.name}".`);
      setEditingInv(null);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update product.');
    } finally {
      setBusy(false);
    }
  }

  async function softDeleteInventory(id: string, name: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiFetch<void>(`/api/administration/inventory/${id}`, { method: 'DELETE', token });
      setConfirmDeleteInvId(null);
      setNotice(`Removed "${name}" (kept in database).`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove product.');
    } finally {
      setBusy(false);
    }
  }

  async function restoreInventory(id: string, name: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiFetch<void>(`/api/administration/inventory/${id}/restore`, { method: 'POST', token });
      setNotice(`Restored "${name}".`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not restore product.');
    } finally {
      setBusy(false);
    }
  }

  async function addProductType(labelText: string): Promise<CategoryConfig | null> {
    const clean = labelText.trim();
    if (clean.length < 2) return null;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const created = await apiFetch<CategoryConfig>('/api/administration/product-types', {
        method: 'POST',
        token,
        body: { label: clean }
      });
      setNotice(`Added product type "${created.label}".`);
      setNewTypeName('');
      setAddingTypeInline(false);
      await loadOverview();
      return created;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add product type.');
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function updateProductType(row: CategoryConfig) {
    const clean = row.label.trim();
    if (clean.length < 2) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiFetch<void>(`/api/administration/product-types/${row.id}`, {
        method: 'PATCH',
        token,
        body: { label: clean, blurb: '', defaultRole: 'main', defaultCategory: clean, active: true }
      });
      setEditingType(null);
      if (typeFilter === row.key) setTypeFilter(clean);
      setNotice(`Updated category to "${clean}".`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update category.');
    } finally {
      setBusy(false);
    }
  }

  async function moveProductType(id: number, labelText: string, direction: 'up' | 'down') {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiFetch<void>(`/api/administration/product-types/${id}/move`, {
        method: 'POST',
        token,
        body: { direction }
      });
      setNotice(`Moved "${labelText}" ${direction}.`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Move failed.');
    } finally {
      setBusy(false);
    }
  }

  async function removeProductType(id: number, labelText: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiFetch<void>(`/api/administration/product-types/${id}`, { method: 'DELETE', token });
      setConfirmRemoveTypeId(null);
      if (typeFilter === labelText) setTypeFilter('all');
      setNotice(`Removed product type "${labelText}" (kept in database).`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove product type.');
    } finally {
      setBusy(false);
    }
  }

  async function restoreProductType(id: number, labelText: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiFetch<void>(`/api/administration/product-types/${id}/restore`, { method: 'POST', token });
      setNotice(`Restored product type "${labelText}".`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not restore product type.');
    } finally {
      setBusy(false);
    }
  }

  async function submitMovement(itemId: string) {
    const qty = Number(movQty[itemId] ?? '5');
    const type = movType[itemId] ?? 'restock';
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiFetch<void>(`/api/administration/inventory/${itemId}/movement`, {
        method: 'POST',
        token,
        body: { type, quantity: qty, reason: movReason[itemId] ?? '' }
      });
      setMovReason(prev => ({ ...prev, [itemId]: '' }));
      setNotice('Updated storage stock.');
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Stock movement failed.');
    } finally {
      setBusy(false);
    }
  }

  async function clockInStaff(e: FormEvent) {
    e.preventDefault();
    if (!attStaffId) return;
    setBusy(true);
    setError('');
    try {
      await apiFetch<void>('/api/administration/attendance', {
        method: 'POST',
        token,
        body: { staffId: attStaffId, status: attStatus, notes: attNotes }
      });
      setAttNotes('');
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not log attendance.');
    } finally {
      setBusy(false);
    }
  }

  async function clockOut(attendanceId: string) {
    setBusy(true);
    setError('');
    try {
      await apiFetch<void>('/api/administration/attendance', {
        method: 'POST',
        token,
        body: { action: 'clock_out', attendanceId }
      });
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not clock out.');
    } finally {
      setBusy(false);
    }
  }

  async function updateReviewStatus(id: string, status: ReviewRow['status']) {
    setBusy(true);
    setError('');
    try {
      await apiFetch<void>(`/api/administration/reviews/${id}`, {
        method: 'PATCH',
        token,
        body: { status }
      });
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update review.');
    } finally {
      setBusy(false);
    }
  }

  const productTypes = useMemo(() => data?.productTypes ?? [], [data?.productTypes]);
  useEffect(() => {
    if (productTypes.length > 0 && !productTypes.some(pt => pt.key === invType)) {
      setInvType(productTypes[0].key);
    }
  }, [productTypes, invType]);

  const filteredInventory = useMemo(() => {
    const q = invSearch.trim().toLowerCase();
    return (data?.inventory ?? []).filter(item => {
      if (typeFilter !== 'all' && item.product_type !== typeFilter) return false;
      if (q && !item.name.toLowerCase().includes(q) && !item.product_type.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [data?.inventory, typeFilter, invSearch]);

  const filteredMovements = useMemo(
    () => (data?.movements ?? []).filter(m => matchesDateFilter(m.created_at, movDatePreset, movFromDate, movToDate)),
    [data?.movements, movDatePreset, movFromDate, movToDate]
  );

  const filteredAttendance = useMemo(
    () =>
      (data?.attendance ?? []).filter(row =>
        matchesDateFilter(row.clock_in || row.shift_date, attDatePreset, attFromDate, attToDate, Date.now(), attSelectedDay)
      ),
    [data?.attendance, attDatePreset, attFromDate, attToDate, attSelectedDay]
  );

  const filteredReviews = useMemo(
    () =>
      (data?.reviews ?? []).filter(
        r =>
          (reviewFilter === 'all' || r.status === reviewFilter) &&
          matchesDateFilter(r.created_at, reviewDatePreset, reviewFromDate, reviewToDate)
      ),
    [data?.reviews, reviewFilter, reviewDatePreset, reviewFromDate, reviewToDate]
  );

  const selectedTypeRow = productTypes.find(pt => pt.key === invType);
  const kitchenAlerts = data?.kitchenAlerts ?? [];

  const consRange = useMemo(
    () => resolveDateFilterBounds(consPreset, consSelectedDay, consFromDate, consToDate),
    [consPreset, consSelectedDay, consFromDate, consToDate]
  );

  const pnlRange = useMemo(
    () => resolveDateFilterBounds(historyDatePreset, historySelectedDay, historyFromDate, historyToDate),
    [historyDatePreset, historySelectedDay, historyFromDate, historyToDate]
  );

  useEffect(() => {
    if (tab !== 'pnl' && tab !== 'payroll') return;
    if (!pnlRange.fromIso && !pnlRange.toIso) {
      setPnlReport(null);
      setPnlLoading(false);
      return;
    }
    let cancelled = false;
    setPnlLoading(true);
    const params = new URLSearchParams();
    if (pnlRange.fromIso) params.set('from', pnlRange.fromIso);
    if (pnlRange.toIso) params.set('to', pnlRange.toIso);
    apiFetch<{
      profitAndLoss: AdministrationOverview['profitAndLoss'];
      pnlSettings?: AdministrationOverview['pnlSettings'];
      payroll?: AdministrationOverview['payroll'];
      operatingExpenses?: AdministrationOverview['operatingExpenses'];
      orderHistory: AdministrationOverview['orderHistory'];
      refunds?: AdministrationOverview['refunds'];
      voids?: AdministrationOverview['voids'];
      wasteLog?: AdministrationOverview['wasteLog'];
      wasteByCategory?: AdministrationOverview['wasteByCategory'];
      peakHours?: AdministrationOverview['peakHours'];
      dishMargins?: AdministrationOverview['dishMargins'];
      paymentBreakdown?: AdministrationOverview['paymentBreakdown'];
    }>(`/api/administration/pnl?${params.toString()}`, { token })
      .then(report => {
        if (!cancelled) setPnlReport(report);
      })
      .catch(err => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load P&L for selected date.');
      })
      .finally(() => {
        if (!cancelled) setPnlLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [tab, pnlRange.fromIso, pnlRange.toIso, token, data]);

  async function savePnlSettingPatch(patch: Partial<PnlSettings>) {
    const current: PnlSettings = data?.pnlSettings ?? {
      deductKdv: true,
      includeWaste: true,
      includePayroll: true,
      includeOperatingExpenses: true,
      prorateMonthly: true,
      includeOpenShifts: false
    };
    const next = { ...current, ...patch };
    setBusy(true);
    setError('');
    try {
      await apiFetch<PnlSettings>('/api/administration/pnl-settings', {
        method: 'PUT',
        token,
        body: next
      });
      await loadOverview();
      setNotice('Updated Profit & Loss calculation settings.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update P&L settings.');
    } finally {
      setBusy(false);
    }
  }

  async function addOperatingExpense(e: FormEvent) {
    e.preventDefault();
    const amt = Number(expAmountTry);
    if (!expName.trim() || !Number.isFinite(amt) || amt < 0) {
      setError('Enter a valid expense name and amount.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await apiFetch('/api/administration/expenses', {
        method: 'POST',
        token,
        body: {
          name: expName.trim(),
          category: expCategory,
          amountMinor: Math.round(amt * 100),
          recurrence: expRecurrence,
          expenseDate: expDate,
          includeInPnl: true,
          notes: expNotes.trim()
        }
      });
      setExpName('');
      setExpAmountTry('');
      setExpNotes('');
      await loadOverview();
      setNotice('Added operating expense to Profit & Loss.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add expense.');
    } finally {
      setBusy(false);
    }
  }

  async function patchExpense(id: string, body: Record<string, unknown>, msg: string) {
    setBusy(true);
    setError('');
    try {
      await apiFetch(`/api/administration/expenses/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        token,
        body
      });
      setEditingExpId(null);
      await loadOverview();
      setNotice(msg);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update expense.');
    } finally {
      setBusy(false);
    }
  }

  async function deleteExpense(id: string) {
    setBusy(true);
    setError('');
    try {
      await apiFetch(`/api/administration/expenses/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        token
      });
      await loadOverview();
      setNotice('Removed operating expense.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete expense.');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    const attToken = data?.attendanceQr?.token;
    if (!attToken) return;
    const url = `${window.location.origin}/attendance/${encodeURIComponent(attToken)}`;
    let active = true;
    QRCode.toString(url, { type: 'svg', margin: 1, width: 190 })
      .then(svg => {
        if (active) setAttQrSvg(svg);
      })
      .catch(() => {
        if (active) setAttQrSvg('');
      });
    return () => {
      active = false;
    };
  }, [data?.attendanceQr?.token]);

  useEffect(() => {
    if (data?.attendanceQr?.shiftStartTime && !attCutoffInput) {
      setAttCutoffInput(data.attendanceQr.shiftStartTime);
    }
  }, [data?.attendanceQr?.shiftStartTime, attCutoffInput]);

  async function rotateAttendanceQr() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiFetch<AttendanceQrConfig>('/api/administration/attendance-qr/rotate', {
        method: 'POST',
        token
      });
      setNotice('Rotated staff attendance QR code. Previous QR code is now expired.');
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not rotate attendance QR.');
    } finally {
      setBusy(false);
    }
  }

  async function saveAttendanceCutoff() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiFetch<AttendanceQrConfig>('/api/administration/attendance-qr/settings', {
        method: 'PATCH',
        token,
        body: { shiftStartTime: attCutoffInput.trim() }
      });
      setNotice(`Updated on-time shift cutoff to ${attCutoffInput.trim()}.`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update shift cutoff.');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (tab !== 'consumption') return;
    if (!consRange.fromIso && !consRange.toIso) {
      setConsReport(null);
      setConsLoading(false);
      return;
    }
    let cancelled = false;
    setConsLoading(true);
    const params = new URLSearchParams();
    if (consRange.fromIso) params.set('from', consRange.fromIso);
    if (consRange.toIso) params.set('to', consRange.toIso);
    apiFetch<{
      consumption: ConsumptionRow[];
      summary: AdministrationOverview['summary'];
      consumptionLog: ConsumptionLogRow[];
    }>(`/api/administration/consumption?${params.toString()}`, { token })
      .then(report => {
        if (!cancelled) setConsReport(report);
      })
      .catch(err => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to filter consumption report.');
      })
      .finally(() => {
        if (!cancelled) setConsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [tab, consRange.fromIso, consRange.toIso, token, data]);

  async function acknowledgeKitchenAlert(movementId?: string, alertType: 'take' | 'waste' | 'all' = 'all') {
    setBusy(true);
    setError('');
    try {
      await apiFetch<void>('/api/administration/kitchen-alerts/acknowledge', {
        method: 'POST',
        token,
        body: movementId ? { movementId } : { alertType }
      });
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to acknowledge alert.');
    } finally {
      setBusy(false);
    }
  }

  async function refundPayment(paymentId: string, reason: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiFetch<void>(`/api/staff/payments/${paymentId}/refund`, {
        method: 'POST',
        token,
        body: { reason }
      });
      setNotice(`Refunded payment #${paymentId} (${reason}).`);
      const openSessionId = billModal.bill?.sessionId;
      await loadOverview();
      if (openSessionId) {
        await billModal.openBill(openSessionId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Refund failed.');
    } finally {
      setBusy(false);
    }
  }

  async function voidOrderItem(itemId: string, type: 'void' | 'comp', reason: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiFetch<void>(`/api/staff/order-items/${itemId}/void`, {
        method: 'POST',
        token,
        body: { type, reason }
      });
      setNotice(`${type === 'comp' ? 'Comped' : 'Voided'} order item #${itemId} (${reason}).`);
      const openSessionId = billModal.bill?.sessionId;
      await loadOverview();
      if (openSessionId) {
        await billModal.openBill(openSessionId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Void/comp failed.');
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

      {(data?.wasteAlerts?.length ?? 0) > 0 && (
        <article className="panel-card alert-panel" style={{ marginBottom: 18, borderColor: 'rgba(244, 63, 94, 0.45)' }}>
          <div className="catalog-head">
            <div>
              <p className="eyebrow">KITCHEN FOOD WASTE REPORTS</p>
              <h2>Food waste reported by kitchen ({data!.wasteAlerts!.length} new)</h2>
            </div>
            <div className="inline-actions">
              <button type="button" className="ghost-btn" onClick={() => setTab('pnl')}>
                Open Waste Audit
              </button>
              <button
                type="button"
                className="ghost-btn"
                disabled={busy}
                onClick={() => void acknowledgeKitchenAlert(undefined, 'waste')}
              >
                Acknowledge all waste
              </button>
            </div>
          </div>
          <ul className="line-list" style={{ marginTop: 10 }}>
            {data!.wasteAlerts!.slice(0, 6).map(w => (
              <li key={w.id} className="line-row">
                <span>
                  <span className={`badge ${w.sourceType === 'dish' ? 'yellow' : 'red'}`} style={{ marginRight: 6 }}>
                    {w.sourceType === 'dish' ? 'Cooked Dish' : 'Raw Supply'}
                  </span>
                  <strong>
                    {w.quantity} {w.unit} of {w.itemName}
                  </strong>{' '}
                  · <span className="badge red">-{money(w.costMinor)}</span>{' '}
                  <span className="muted small">({WASTE_CAT_LABELS[w.wasteCategory] ?? w.wasteCategory})</span>
                  <div className="muted small">
                    {formatDateTime(w.createdAt)} · by {w.performedBy}
                    {w.reason ? ` — ${w.reason}` : ''}
                  </div>
                </span>
                <button type="button" className="ghost-btn" disabled={busy} onClick={() => void acknowledgeKitchenAlert(w.id)}>
                  Mark reviewed
                </button>
              </li>
            ))}
          </ul>
        </article>
      )}

      {kitchenAlerts.length > 0 && (
        <article className="panel-card alert-panel" style={{ marginBottom: 18 }}>
          <div className="catalog-head">
            <div>
              <p className="eyebrow">KITCHEN STORAGE WITHDRAWALS</p>
              <h2>Kitchen took from stock ({kitchenAlerts.length} new)</h2>
            </div>
            <button type="button" className="ghost-btn" disabled={busy} onClick={() => void acknowledgeKitchenAlert(undefined, 'take')}>
              Mark all seen
            </button>
          </div>
          <ul className="line-list" style={{ marginTop: 10 }}>
            {kitchenAlerts.map(alert => (
              <li key={alert.id} className="line-row">
                <span>
                  <strong>
                    {alert.quantity_taken} {alert.unit} of {alert.item_name}
                  </strong>{' '}
                  {alert.remaining_quantity != null && (
                    <span className="muted small">
                      · Remaining: {alert.remaining_quantity} {alert.unit}
                    </span>
                  )}{' '}
                  {alert.low_stock && <span className="badge red">Low stock</span>}
                  <div className="muted small">
                    {formatDateTime(alert.created_at)} · by {alert.performed_by}
                    {alert.reason ? ` — ${alert.reason}` : ''}
                  </div>
                </span>
                <button
                  type="button"
                  className="ghost-btn"
                  disabled={busy}
                  onClick={() => void acknowledgeKitchenAlert(alert.id)}
                >
                  Mark seen
                </button>
              </li>
            ))}
          </ul>
        </article>
      )}

      <div className="subnav" role="tablist">
        <button type="button" aria-pressed={tab === 'inventory'} onClick={() => setTab('inventory')}>
          Inventory & Stock Movements{kitchenAlerts.length > 0 ? ` (${kitchenAlerts.length} Kitchen)` : ''}
        </button>
        <button type="button" aria-pressed={tab === 'recipes'} onClick={() => setTab('recipes')}>
          Recipes
        </button>
        <button type="button" aria-pressed={tab === 'consumption'} onClick={() => setTab('consumption')}>
          Consumption Reports
        </button>
        <button type="button" aria-pressed={tab === 'pnl'} onClick={() => setTab('pnl')}>
          Order History & Profit/Loss
        </button>
        <button type="button" aria-pressed={tab === 'payroll'} onClick={() => setTab('payroll')}>
          Staff Salaries &amp; Payroll
        </button>
        <button type="button" aria-pressed={tab === 'tax'} onClick={() => setTab('tax')}>
          Tax & Billing ({formatBillingSummaryBadge(data?.billingSettings)})
        </button>
        <button type="button" aria-pressed={tab === 'attendance'} onClick={() => setTab('attendance')}>
          Attendance
        </button>
        <button type="button" aria-pressed={tab === 'reviews'} onClick={() => setTab('reviews')}>
          Reviews
        </button>
        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center' }}>
          <SocketStatusPill connected={socketConnected} />
        </div>
      </div>

      {!data ? (
        <article className="status-card">
          <h2>Loading administration data...</h2>
        </article>
      ) : tab === 'inventory' ? (
        <div className="stack">
          <article className="panel-card">
            <div className="catalog-head">
              <div>
                <p className="eyebrow">PURCHASED PRODUCT TYPES</p>
                <h2>Supply Categories ({productTypes.length})</h2>
              </div>
              {(data.archivedProductTypes?.length ?? 0) > 0 && (
                <button type="button" className="ghost-btn" onClick={() => setShowArchivedTypes(prev => !prev)}>
                  {showArchivedTypes ? 'Hide archived types' : `Archived types (${data.archivedProductTypes?.length ?? 0})`}
                </button>
              )}
            </div>

            <form
              className="form-inline"
              style={{ marginBottom: 14 }}
              onSubmit={e => {
                e.preventDefault();
                void addProductType(newTypeName);
              }}
            >
              <input
                style={{ flex: '1 1 200px', minWidth: 0, width: '100%', maxWidth: '100%' }}
                placeholder="Add category (e.g. Seafood, Spices, Packaging...)"
                value={newTypeName}
                minLength={2}
                maxLength={40}
                required
                onChange={e => setNewTypeName(e.target.value)}
              />
              <button type="submit" disabled={busy}>
                + Add Category
              </button>
            </form>

            <div className="catalog-filters">
              <button type="button" aria-pressed={typeFilter === 'all'} onClick={() => setTypeFilter('all')}>
                All Categories ({data.inventory.length})
              </button>
              {productTypes.map(pt => {
                const cnt = data.inventory.filter(i => i.product_type === pt.key).length;
                return (
                  <button key={pt.id} type="button" aria-pressed={typeFilter === pt.key} onClick={() => setTypeFilter(pt.key)}>
                    {pt.label} ({cnt})
                  </button>
                );
              })}
            </div>

            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Category</th>
                    <th>Products</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {productTypes.map((pt, idx) => {
                    const cnt = data.inventory.filter(i => i.product_type === pt.key).length;
                    const isEditing = editingType?.id === pt.id;
                    return (
                      <tr key={pt.id}>
                        <td>
                          {isEditing ? (
                            <input
                              value={editingType.label}
                              minLength={2}
                              maxLength={40}
                              required
                              onChange={e => setEditingType({ ...editingType, label: e.target.value })}
                            />
                          ) : (
                            pt.label
                          )}
                        </td>
                        <td>{cnt}</td>
                        <td>
                          <div className="inline-actions">
                            {isEditing ? (
                              <>
                                <button type="button" disabled={busy} onClick={() => void updateProductType(editingType)}>
                                  Save
                                </button>
                                <button type="button" className="ghost-btn" disabled={busy} onClick={() => setEditingType(null)}>
                                  Cancel
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  className="ghost-btn"
                                  disabled={idx === 0 || busy}
                                  onClick={() => void moveProductType(pt.id, pt.label, 'up')}
                                >
                                  Move Up
                                </button>
                                <button
                                  type="button"
                                  className="ghost-btn"
                                  disabled={idx === productTypes.length - 1 || busy}
                                  onClick={() => void moveProductType(pt.id, pt.label, 'down')}
                                >
                                  Move Down
                                </button>
                                <button type="button" className="ghost-btn" disabled={busy} onClick={() => setEditingType({ ...pt })}>
                                  Edit
                                </button>
                                {confirmTableTypeId === pt.id ? (
                                  <>
                                    <button
                                      type="button"
                                      className="danger-btn"
                                      disabled={busy}
                                      onClick={() => {
                                        setConfirmTableTypeId(null);
                                        void removeProductType(pt.id, pt.label);
                                      }}
                                    >
                                      Confirm delete
                                    </button>
                                    <button type="button" className="ghost-btn" disabled={busy} onClick={() => setConfirmTableTypeId(null)}>
                                      Cancel
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    className="danger-btn"
                                    disabled={productTypes.length <= 1 || busy}
                                    onClick={() => setConfirmTableTypeId(pt.id)}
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

            {showArchivedTypes && (data.archivedProductTypes?.length ?? 0) > 0 && (
              <div className="table-wrap" style={{ marginTop: 12 }}>
                <table>
                  <thead>
                    <tr>
                      <th>Archived Product Type</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(data.archivedProductTypes ?? []).map(pt => (
                      <tr key={pt.id}>
                        <td>{pt.label}</td>
                        <td>
                          <button type="button" className="ghost-btn" disabled={busy} onClick={() => void restoreProductType(pt.id, pt.label)}>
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

          <article className="panel-card">
            <p className="eyebrow">ADD PURCHASED PRODUCT</p>
            <h2>Register Raw Supply (Chicken, Vegetables, Fruits, etc.)</h2>
            <form className="form-grid" onSubmit={e => void addInventoryItem(e)}>
              <label>
                Product name
                <input
                  placeholder="Chicken Breast"
                  value={invName}
                  minLength={2}
                  maxLength={80}
                  required
                  onChange={e => setInvName(e.target.value)}
                />
              </label>

              <div className="field-stack">
                <span>Product type</span>
                <div className="inline-select-row">
                  <select aria-label="Product type" value={invType} onChange={e => setInvType(e.target.value)}>
                    {productTypes.map(pt => (
                      <option key={pt.id} value={pt.key}>
                        {pt.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="ghost-btn"
                    disabled={busy}
                    onClick={() => {
                      setConfirmRemoveTypeId(null);
                      setAddingTypeInline(prev => !prev);
                    }}
                  >
                    {addingTypeInline ? 'Close' : '+ Add'}
                  </button>
                  <button
                    type="button"
                    className="danger-btn"
                    disabled={busy || productTypes.length <= 1 || !selectedTypeRow}
                    onClick={() => {
                      setAddingTypeInline(false);
                      setConfirmRemoveTypeId(prev => (prev ? null : selectedTypeRow?.id ?? null));
                    }}
                  >
                    Remove
                  </button>
                </div>
                {addingTypeInline && (
                  <div className="inline-select-add">
                    <input
                      placeholder="New type..."
                      value={newTypeName}
                      onChange={e => setNewTypeName(e.target.value)}
                    />
                    <button
                      type="button"
                      disabled={busy || newTypeName.trim().length < 2}
                      onClick={async () => {
                        const created = await addProductType(newTypeName);
                        if (created) setInvType(created.key);
                      }}
                    >
                      Save
                    </button>
                  </div>
                )}
                {confirmRemoveTypeId && selectedTypeRow && (
                  <div className="inline-select-add">
                    <button
                      type="button"
                      className="danger-btn"
                      disabled={busy}
                      onClick={() => void removeProductType(selectedTypeRow.id, selectedTypeRow.label)}
                    >
                      Confirm remove {selectedTypeRow.label}
                    </button>
                    <button type="button" className="ghost-btn" onClick={() => setConfirmRemoveTypeId(null)}>
                      Cancel
                    </button>
                  </div>
                )}
              </div>

              <label>
                Quantity in storage
                <input type="number" min="0" value={invQty} required onChange={e => setInvQty(e.target.value)} />
              </label>

              <label>
                Unit
                <select value={DEFAULT_UNITS.includes(invUnit) ? invUnit : 'custom'} onChange={e => setInvUnit(e.target.value === 'custom' ? '' : e.target.value)}>
                  {DEFAULT_UNITS.map(u => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                Low-stock alert level
                <input type="number" min="0" value={invReorder} required onChange={e => setInvReorder(e.target.value)} />
              </label>

              <label>
                Unit cost (TRY / {invUnit || 'unit'})
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={invUnitCostTry}
                  onChange={e => setInvUnitCostTry(e.target.value)}
                />
              </label>

              <label>
                Code / SKU (optional)
                <input placeholder="Auto if empty" value={invSku} onChange={e => setInvSku(e.target.value)} />
              </label>

              <button type="submit" disabled={busy}>
                + Add Supply
              </button>
            </form>
          </article>

          {editingInv && (
            <article className="panel-card alert-panel">
              <p className="eyebrow">EDIT PRODUCT #{editingInv.sku}</p>
              <h2>{editingInv.name}</h2>
              <form className="form-inline" onSubmit={e => void saveInventoryEdit(e)}>
                <input
                  value={editingInv.name}
                  required
                  onChange={e => setEditingInv({ ...editingInv, name: e.target.value })}
                />
                <select
                  value={editingInv.product_type}
                  onChange={e => setEditingInv({ ...editingInv, product_type: e.target.value })}
                >
                  {productTypes.map(pt => (
                    <option key={pt.id} value={pt.key}>
                      {pt.label}
                    </option>
                  ))}
                </select>
                <select
                  value={editingInv.unit}
                  onChange={e => setEditingInv({ ...editingInv, unit: e.target.value })}
                >
                  {!DEFAULT_UNITS.includes(editingInv.unit) && (
                    <option value={editingInv.unit}>{editingInv.unit}</option>
                  )}
                  {DEFAULT_UNITS.map(u => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min="0"
                  value={editingInv.reorder_level}
                  onChange={e => setEditingInv({ ...editingInv, reorder_level: Number(e.target.value) })}
                />
                <label className="range-field">
                  <span className="muted small">Unit cost (TRY)</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    style={{ width: 110 }}
                    value={editingInvCostTry}
                    onChange={e => setEditingInvCostTry(e.target.value)}
                  />
                </label>
                <button type="submit" disabled={busy}>
                  Save
                </button>
                <button type="button" className="ghost-btn" onClick={() => setEditingInv(null)}>
                  Cancel
                </button>
              </form>
            </article>
          )}

          <article className="panel-card">
            <div className="catalog-head">
              <div>
                <p className="eyebrow">WAREHOUSE &amp; KITCHEN SUPPLIES</p>
                <h2>
                  {typeFilter === 'all' ? 'All Purchased Supplies' : typeFilter} ({filteredInventory.length})
                </h2>
              </div>
              <div className="form-inline">
                <input
                  type="text"
                  placeholder="Search chicken, vegetables..."
                  value={invSearch}
                  onChange={e => setInvSearch(e.target.value)}
                />
                <button
                  type="button"
                  className="ghost-btn"
                  onClick={() => {
                    const lowItems = data.inventory.filter(i => i.storage_quantity <= i.reorder_level);
                    const exportList = lowItems.length > 0 ? lowItems : data.inventory;
                    downloadCsv(
                      lowItems.length > 0 ? `dinecraft-low-stock-${toLocalYmd()}.csv` : `dinecraft-inventory-${toLocalYmd()}.csv`,
                      ['SKU', 'Product', 'Type', 'In Storage', 'Reorder Level', 'Unit', 'Suggested Buy Qty', 'Unit Cost (TRY)', 'Est. Cost (TRY)'],
                      exportList.map(i => {
                        const buyQty = Math.max(0, i.reorder_level * 2 - i.storage_quantity);
                        const costTry = (i.unit_cost_minor ?? 0) / 100;
                        return [
                          i.sku,
                          i.name,
                          i.product_type,
                          i.storage_quantity,
                          i.reorder_level,
                          i.unit,
                          buyQty,
                          costTry.toFixed(2),
                          (buyQty * costTry).toFixed(2)
                        ];
                      })
                    );
                  }}
                >
                  Low-Stock CSV
                </button>
                {(data.archivedInventory?.length ?? 0) > 0 && (
                  <button type="button" className="ghost-btn" onClick={() => setShowArchivedInv(prev => !prev)}>
                    {showArchivedInv ? 'Hide archived' : `Archived (${data.archivedInventory?.length ?? 0})`}
                  </button>
                )}
              </div>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Type</th>
                    <th>In Storage</th>
                    <th>Unit Cost</th>
                    <th>Alert Level</th>
                    <th>Update Stock</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredInventory.map(item => {
                    const low = item.storage_quantity <= item.reorder_level;
                    return (
                      <tr key={item.id}>
                        <td>
                          <strong>{item.name}</strong>
                          <div className="muted small">
                            <code>{item.sku}</code> · Updated {formatDateTime(item.updated_at)}
                          </div>
                        </td>
                        <td>{item.product_type}</td>
                        <td>
                          <strong>
                            {item.storage_quantity} {item.unit}
                          </strong>{' '}
                          {low && <span className="badge red">Low</span>}
                        </td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          {money(item.unit_cost_minor ?? 0)}
                          <div className="muted small">per {item.unit}</div>
                        </td>
                        <td>
                          {item.reorder_level} {item.unit}
                        </td>
                        <td>
                          <div className="movement-controls">
                            <select
                              value={movType[item.id] ?? 'restock'}
                              onChange={e =>
                                setMovType(prev => ({
                                  ...prev,
                                  [item.id]: e.target.value as 'restock' | 'transfer_to_kitchen' | 'waste' | 'adjustment'
                                }))
                              }
                            >
                              <option value="restock">+ Restock storage</option>
                              <option value="transfer_to_kitchen">- Use in kitchen</option>
                              <option value="waste">- Record waste</option>
                              <option value="adjustment">= Set exact count</option>
                            </select>
                            <input
                              type="number"
                              step="any"
                              min="0.01"
                              value={movQty[item.id] ?? '5'}
                              onChange={e => setMovQty(prev => ({ ...prev, [item.id]: e.target.value }))}
                            />
                            <input
                              type="text"
                              placeholder="Note (optional)"
                              value={movReason[item.id] ?? ''}
                              onChange={e => setMovReason(prev => ({ ...prev, [item.id]: e.target.value }))}
                            />
                            <button type="button" disabled={busy} onClick={() => void submitMovement(item.id)}>
                              Apply
                            </button>
                          </div>
                        </td>
                        <td>
                          <div className="inline-actions">
                            <button
                              type="button"
                              className="ghost-btn"
                              disabled={busy}
                              onClick={() => {
                                setEditingInv({ ...item });
                                setEditingInvCostTry(((item.unit_cost_minor ?? 0) / 100).toFixed(2));
                              }}
                            >
                              Edit
                            </button>
                            {confirmDeleteInvId === item.id ? (
                              <>
                                <button type="button" className="danger-btn" disabled={busy} onClick={() => void softDeleteInventory(item.id, item.name)}>
                                  Confirm
                                </button>
                                <button type="button" className="ghost-btn" onClick={() => setConfirmDeleteInvId(null)}>
                                  Cancel
                                </button>
                              </>
                            ) : (
                              <button type="button" className="danger-btn" disabled={busy} onClick={() => setConfirmDeleteInvId(item.id)}>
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

            {showArchivedInv && (data.archivedInventory?.length ?? 0) > 0 && (
              <div className="table-wrap" style={{ marginTop: 14 }}>
                <table>
                  <thead>
                    <tr>
                      <th>Archived Product</th>
                      <th>Type</th>
                      <th>Deleted At</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(data.archivedInventory ?? []).map(item => (
                      <tr key={item.id}>
                        <td>{item.name}</td>
                        <td>{item.product_type}</td>
                        <td style={{ whiteSpace: 'nowrap' }}>{formatDateTime(item.deleted_at)}</td>
                        <td>
                          <button type="button" className="ghost-btn" disabled={busy} onClick={() => void restoreInventory(item.id, item.name)}>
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

          <article className="panel-card">
            <p className="eyebrow">AUDIT LOG</p>
            <h2>Recent stock movements</h2>
            <DateRangeFilterBar
              preset={movDatePreset}
              fromDate={movFromDate}
              toDate={movToDate}
              onPresetChange={setMovDatePreset}
              onFromChange={setMovFromDate}
              onToChange={setMovToDate}
              totalCount={data.movements.length}
              filteredCount={filteredMovements.length}
              itemLabel="movements"
            />
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Date &amp; Time</th>
                    <th>Item</th>
                    <th>Type</th>
                    <th>Storage Δ</th>
                    <th>Kitchen Δ</th>
                    <th>By</th>
                    <th>Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredMovements.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="muted small">
                        No stock movements match the selected date range.
                      </td>
                    </tr>
                  ) : (
                    filteredMovements.map(m => (
                      <tr key={m.id}>
                        <td style={{ whiteSpace: 'nowrap' }}>{formatDateTime(m.created_at)}</td>
                        <td>{m.item_name}</td>
                        <td>
                          <code>{m.movement_type}</code>
                        </td>
                        <td>
                          {m.storage_delta > 0 ? `+${m.storage_delta}` : m.storage_delta}
                          {m.unit ? ` ${m.unit}` : ''}
                        </td>
                        <td>{m.kitchen_delta > 0 ? `+${m.kitchen_delta}` : m.kitchen_delta}</td>
                        <td>{m.performed_by}</td>
                        <td>
                          {m.reason}
                          {m.reason.includes('short by') && (
                            <>
                              {' '}
                              <span className="badge red">Out of supply</span>
                            </>
                          )}
                          {m.movement_type === 'transfer_to_kitchen' && !m.acknowledged_at && (
                            <>
                              {' '}
                              <span className="badge yellow">New kitchen alert</span>
                            </>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </article>
        </div>
      ) : tab === 'recipes' ? (
        <RecipeEditor token={token} refreshTick={recipeRefreshTick} />
      ) : tab === 'consumption' ? (
        (() => {
          const hasConsFilter = Boolean(consRange.fromIso || consRange.toIso);
          const effectiveSummary = hasConsFilter && consReport ? consReport.summary : data.summary;
          const effectiveConsumption = hasConsFilter && consReport ? consReport.consumption : data.consumption;
          const effectiveLog = hasConsFilter && consReport ? consReport.consumptionLog : (data.consumptionLog ?? []);
          const periodLabel = `Period: ${consRange.label}${consLoading ? ' · Updating...' : ''}`;

          return (
            <div className="stack">
              <DateRangeFilterBar
                preset={consPreset}
                selectedDay={consSelectedDay}
                fromDate={consFromDate}
                toDate={consToDate}
                onPresetChange={setConsPreset}
                onSelectedDayChange={setConsSelectedDay}
                onFromChange={setConsFromDate}
                onToChange={setConsToDate}
                summary={periodLabel}
              />

              <div className="kpi-row">
                <article className="kpi-card">
                  <p className="eyebrow">TOTAL ORDERS</p>
                  <strong>{effectiveSummary.totalOrders}</strong>
                </article>
                <article className="kpi-card">
                  <p className="eyebrow">BILLED REVENUE</p>
                  <strong>{money(effectiveSummary.billedMinor)}</strong>
                </article>
                <article className="kpi-card">
                  <p className="eyebrow">COLLECTED PAYMENTS</p>
                  <strong>{money(effectiveSummary.collectedMinor)}</strong>
                </article>
              </div>

              <article className="panel-card">
                <div className="catalog-head">
                  <div>
                    <p className="eyebrow">CONSUMPTION &amp; SLA BREAKDOWN</p>
                    <h2>Portions consumed &amp; kitchen timing</h2>
                  </div>
                  <button
                    type="button"
                    className="ghost-btn"
                    onClick={() =>
                      downloadCsv(
                        `dinecraft-consumption-${toLocalYmd()}.csv`,
                        ['Category', 'Dish', 'Size', 'Portions Ordered', 'Revenue (TRY)', 'Kitchen Stock', 'Last Ordered', 'Early', 'On Time', 'Late'],
                        effectiveConsumption.map(r => [
                          r.category,
                          r.name,
                          r.size,
                          r.portions_ordered,
                          (r.revenue_minor / 100).toFixed(2),
                          r.kitchen_stock,
                          r.last_ordered_at ?? '',
                          r.early_count,
                          r.on_time_count,
                          r.late_count
                        ])
                      )
                    }
                  >
                    Export CSV
                  </button>
                </div>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Category</th>
                        <th>Dish</th>
                        <th>Size</th>
                        <th>Ordered</th>
                        <th>Revenue</th>
                        <th>Kitchen Stock</th>
                        <th>Last Ordered</th>
                        <th>Early / On Time / Late</th>
                      </tr>
                    </thead>
                    <tbody>
                      {effectiveConsumption.map(row => (
                        <tr key={row.id}>
                          <td>{row.category}</td>
                          <td>{row.name}</td>
                          <td>{row.size}</td>
                          <td>{row.portions_ordered}</td>
                          <td>{money(row.revenue_minor)}</td>
                          <td>{row.kitchen_stock}</td>
                          <td style={{ whiteSpace: 'nowrap' }}>{formatDateTime(row.last_ordered_at)}</td>
                          <td>
                            <span className="badge green">{row.early_count}</span>{' '}
                            <span className="badge yellow">{row.on_time_count}</span>{' '}
                            <span className="badge red">{row.late_count}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </article>

              <article className="panel-card">
                <p className="eyebrow">ITEMIZED CONSUMPTION LOG</p>
                <h2>Orders by date &amp; time ({effectiveLog.length})</h2>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Date &amp; Time</th>
                        <th>Order</th>
                        <th>Table</th>
                        <th>Dish</th>
                        <th>Qty</th>
                        <th>Revenue</th>
                        <th>Ready At</th>
                        <th>Timing</th>
                      </tr>
                    </thead>
                    <tbody>
                      {effectiveLog.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="muted small">
                            No consumption records match the selected date &amp; time range.
                          </td>
                        </tr>
                      ) : (
                        effectiveLog.map(row => (
                          <tr key={row.id}>
                            <td style={{ whiteSpace: 'nowrap' }}>{formatDateTime(row.placed_at)}</td>
                            <td>#{row.order_id}</td>
                            <td>{row.table_label}</td>
                            <td>
                              <strong>
                                {row.item_name} ({row.portion_size})
                              </strong>
                              {row.addons_summary && (
                                <div className="muted small">+ {row.addons_summary}</div>
                              )}
                            </td>
                            <td>{row.quantity}</td>
                            <td>{money(row.line_total_minor)}</td>
                            <td style={{ whiteSpace: 'nowrap' }}>{formatDateTime(row.ready_at)}</td>
                            <td>
                              {row.completion_status === 'early' ? (
                                <span className="badge green">Early</span>
                              ) : row.completion_status === 'on_time' ? (
                                <span className="badge yellow">On time</span>
                              ) : row.completion_status === 'late' ? (
                                <span className="badge red">Late</span>
                              ) : (
                                <span className="badge gray">In progress</span>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </article>
            </div>
          );
        })()
      ) : tab === 'tax' ? (
        <TaxBillingPanel
          token={token}
          settings={
            data.billingSettings ?? {
              taxMode: 'tax_free',
              taxLabel: 'KDV',
              taxRatePct: 0,
              serviceLabel: 'Service charge',
              serviceChargePct: 0,
              coverFeeMinor: 0
            }
          }
          openSessions={data.openSessions ?? []}
          onSaved={async msg => {
            if (msg) setNotice(msg);
            await loadOverview();
          }}
          onError={msg => setError(msg)}
        />
      ) : tab === 'payroll' ? (
        (() => {
          const hasFilter = Boolean(pnlRange.fromIso || pnlRange.toIso);
          const effectivePayroll = (hasFilter && pnlReport?.payroll) ? pnlReport.payroll : (data.payroll ?? {
            totalPayrollMinor: 0,
            monthlySalariesMinor: 0,
            hourlyWagesMinor: 0,
            liveOpenShiftWagesMinor: 0,
            bonusesMinor: 0,
            totalQrHours: 0,
            clockedInCount: 0,
            periodDays: 30,
            sections: []
          });
          const settings = data.pnlSettings ?? {
            deductKdv: true,
            includeWaste: true,
            includePayroll: true,
            includeOperatingExpenses: true,
            prorateMonthly: true,
            includeOpenShifts: false
          };
          return (
            <PayrollPanel
              token={token}
              payroll={effectivePayroll}
              loading={pnlLoading}
              includeOpenShifts={settings.includeOpenShifts}
              onToggleOpenShifts={next => void savePnlSettingPatch({ includeOpenShifts: next })}
              preset={historyDatePreset}
              selectedDay={historySelectedDay}
              fromDate={historyFromDate}
              toDate={historyToDate}
              periodLabel={pnlRange.label}
              onPresetChange={setHistoryDatePreset}
              onSelectedDayChange={setHistorySelectedDay}
              onFromChange={setHistoryFromDate}
              onToChange={setHistoryToDate}
              onSaved={async msg => {
                await loadOverview();
                setNotice(msg);
              }}
              onError={msg => setError(msg)}
            />
          );
        })()
      ) : tab === 'pnl' ? (
        (() => {
          const hasPnlFilter = Boolean(pnlRange.fromIso || pnlRange.toIso);
          const effectivePnl = hasPnlFilter && pnlReport ? pnlReport.profitAndLoss : data.profitAndLoss;
          const effectivePayroll = (hasPnlFilter && pnlReport?.payroll) ? pnlReport.payroll : (data.payroll ?? null);
          const effectiveExpenses = (hasPnlFilter && pnlReport?.operatingExpenses) ? pnlReport.operatingExpenses : (data.operatingExpenses ?? []);
          const settings: PnlSettings = data.pnlSettings ?? {
            deductKdv: true,
            includeWaste: true,
            includePayroll: true,
            includeOperatingExpenses: true,
            prorateMonthly: true,
            includeOpenShifts: false
          };
          const effectiveHistory = hasPnlFilter && pnlReport ? pnlReport.orderHistory : data.orderHistory;
          const effectiveRefunds = hasPnlFilter && pnlReport ? (pnlReport.refunds ?? []) : (data.refunds ?? []);
          const effectiveVoids = hasPnlFilter && pnlReport ? (pnlReport.voids ?? []) : (data.voids ?? []);
          const effectiveWasteLog = hasPnlFilter && pnlReport ? (pnlReport.wasteLog ?? []) : (data.wasteLog ?? []);
          const effectiveWasteByCat = hasPnlFilter && pnlReport ? (pnlReport.wasteByCategory ?? []) : (data.wasteByCategory ?? []);
          const effectivePeakHours = hasPnlFilter && pnlReport ? (pnlReport.peakHours ?? []) : (data.peakHours ?? []);
          const effectiveDishMargins = hasPnlFilter && pnlReport ? (pnlReport.dishMargins ?? []) : (data.dishMargins ?? []);
          const effectivePayBreakdown = hasPnlFilter && pnlReport ? (pnlReport.paymentBreakdown ?? []) : (data.paymentBreakdown ?? []);
          const refundedTotalMinor = effectivePnl.refundedMinor ?? effectiveRefunds.reduce((s, r) => s + r.amountMinor, 0);
          const refundedCount = effectivePnl.refundCount ?? effectiveRefunds.length;
          const voidedAndCompedMinor = (effectivePnl.voidedMinor ?? 0) + (effectivePnl.compedMinor ?? 0);
          const voidTotalCount = effectivePnl.voidCount ?? effectiveVoids.length;
          const maxHourOrders = Math.max(1, ...effectivePeakHours.map(h => h.orderCount));
          const taxMinor = effectivePnl.taxCollectedMinor ?? 0;
          const netRevenueMinor = effectivePnl.netRevenueMinor ?? Math.max(0, effectivePnl.revenueMinor - taxMinor);
          const baseRevenue = settings.deductKdv ? netRevenueMinor : effectivePnl.revenueMinor;
          const wasteApplied = settings.includeWaste ? effectivePnl.wasteCostMinor : 0;
          const grossProfitVal = baseRevenue - effectivePnl.cogsMinor - wasteApplied;
          const grossMarginVal = baseRevenue > 0 ? Math.round((grossProfitVal / baseRevenue) * 1000) / 10 : 0;
          const payrollTotalMinor = effectivePayroll?.totalPayrollMinor ?? effectivePnl.payrollMinor ?? 0;
          const payrollApplied = settings.includePayroll ? payrollTotalMinor : 0;
          const opExpTotalMinor = effectiveExpenses.reduce((s, e) => s + e.appliedMinor, 0);
          const opExpApplied = settings.includeOperatingExpenses ? opExpTotalMinor : 0;
          const extraParsed = Number(extraExpensesInput);
          const extraMinor = Number.isFinite(extraParsed) && extraParsed > 0 ? Math.round(extraParsed * 100) : 0;
          const totalDeductionsMinor = effectivePnl.cogsMinor + wasteApplied + payrollApplied + opExpApplied + extraMinor;
          const netProfitVal = baseRevenue - totalDeductionsMinor;
          const netMarginVal = baseRevenue > 0 ? Math.round((netProfitVal / baseRevenue) * 1000) / 10 : 0;
          const foodPct = baseRevenue > 0 ? Math.round(((effectivePnl.cogsMinor + wasteApplied) / baseRevenue) * 1000) / 10 : 0;
          const laborPct = baseRevenue > 0 ? Math.round((payrollApplied / baseRevenue) * 1000) / 10 : 0;
          const histTotals = effectiveHistory.reduce(
            (acc, r) => ({
              billed: acc.billed + r.totalMinor,
              tax: acc.tax + (r.taxMinor ?? 0),
              paid: acc.paid + r.paidMinor
            }),
            { billed: 0, tax: 0, paid: 0 }
          );

          return (
            <div className="stack">
              <DateRangeFilterBar
                preset={historyDatePreset}
                selectedDay={historySelectedDay}
                fromDate={historyFromDate}
                toDate={historyToDate}
                onPresetChange={setHistoryDatePreset}
                onSelectedDayChange={setHistorySelectedDay}
                onFromChange={setHistoryFromDate}
                onToChange={setHistoryToDate}
                totalCount={effectiveHistory.length}
                filteredCount={effectiveHistory.length}
                itemLabel="sessions"
                summary={`Period: ${pnlRange.label}${pnlLoading ? ' · Updating...' : ''} · Billed: ${money(histTotals.billed)} · KDV: ${money(histTotals.tax)} · Paid: ${money(histTotals.paid)}`}
              />

              {/* Executive 5-Card KPI Strip */}
              <div className="kpi-row">
                <article className="kpi-card">
                  <p className="eyebrow">1. REVENUE (COLLECTED)</p>
                  <strong>{money(effectivePnl.revenueMinor)}</strong>
                  <div className="muted small">
                    {settings.deductKdv ? `Net excl. KDV: ${money(netRevenueMinor)}` : 'Including KDV'} · Tips: {money(effectivePnl.tipsMinor ?? 0)}
                  </div>
                </article>
                <article className="kpi-card">
                  <p className="eyebrow">2. FOOD COST &amp; GROSS PROFIT</p>
                  <strong>{money(grossProfitVal)} ({grossMarginVal}%)</strong>
                  <div className="muted small">
                    COGS {money(effectivePnl.cogsMinor)} + Waste {money(wasteApplied)} ({foodPct}%)
                  </div>
                </article>
                <article className="kpi-card">
                  <p className="eyebrow">3. STAFF PAYROLL</p>
                  <strong>{money(payrollApplied)} ({laborPct}%)</strong>
                  <div className="muted small">
                    {settings.includePayroll ? `${(effectivePayroll?.totalQrHours ?? 0).toFixed(1)}h QR · Bonuses ${money(effectivePayroll?.bonusesMinor ?? 0)}` : 'Excluded from Net P&L'}
                  </div>
                </article>
                <article className="kpi-card">
                  <p className="eyebrow">4. OPERATING EXPENSES</p>
                  <strong>{money(opExpApplied + extraMinor)}</strong>
                  <div className="muted small">
                    {settings.includeOperatingExpenses ? `${effectiveExpenses.filter(e => e.includeInPnl).length} active items` : 'Excluded from Net P&L'}
                  </div>
                </article>
                <article className="kpi-card" style={{ borderColor: netProfitVal >= 0 ? 'rgba(63,185,132,0.55)' : 'rgba(255,138,128,0.55)' }}>
                  <p className="eyebrow">5. NET PROFIT / LOSS</p>
                  <strong style={{ color: netProfitVal >= 0 ? '#4ade80' : '#ff8a80' }}>
                    {money(netProfitVal)} ({netMarginVal}%)
                  </strong>
                  <div className="muted small">
                    {settings.prorateMonthly ? `Pro-rated (${effectivePnl.periodDays ?? 30}d)` : 'Full monthly amounts'}
                  </div>
                </article>
              </div>

              {/* P&L Flexible Controls */}
              <article className="panel-card">
                <div className="catalog-head">
                  <div>
                    <p className="eyebrow">FLEXIBLE P&amp;L CONTROLS (SAVED)</p>
                    <h2>Customize how Profit &amp; Loss is calculated</h2>
                  </div>
                  <div className="form-inline" style={{ gap: 8 }}>
                    <button type="button" className="ghost-btn" onClick={() => setTab('tax')}>
                      Tax: {formatBillingSummaryBadge(data.billingSettings)}
                    </button>
                    <button
                      type="button"
                      className="ghost-btn"
                      onClick={() =>
                        downloadCsv(
                          `dinecraft-income-statement-${toLocalYmd()}.csv`,
                          ['Section', 'Line Item', 'Amount (TRY)', 'Included in Net P&L'],
                          [
                            ['Revenue', 'Collected Revenue', (effectivePnl.revenueMinor / 100).toFixed(2), 'Yes'],
                            ['Revenue', 'KDV / Tax Collected', (taxMinor / 100).toFixed(2), settings.deductKdv ? 'Deducted' : 'Kept'],
                            ['Revenue', 'Tips (Separate)', ((effectivePnl.tipsMinor ?? 0) / 100).toFixed(2), 'No'],
                            ['Food Cost', 'Recipe COGS', (effectivePnl.cogsMinor / 100).toFixed(2), 'Yes'],
                            ['Food Cost', 'Food Waste Cost', (effectivePnl.wasteCostMinor / 100).toFixed(2), settings.includeWaste ? 'Yes' : 'No'],
                            ['Food Cost', 'Gross Profit', (grossProfitVal / 100).toFixed(2), 'Subtotal'],
                            ...(effectivePayroll?.sections ?? []).map(sec => [
                              'Payroll',
                              `${sec.label} (${sec.hoursWorked.toFixed(2)}h QR)`,
                              (sec.totalPayMinor / 100).toFixed(2),
                              settings.includePayroll ? 'Yes' : 'No'
                            ]),
                            ...effectiveExpenses.map(e => [
                              'Operating Expense',
                              `${e.name} (${e.category}, ${e.recurrence})`,
                              (e.appliedMinor / 100).toFixed(2),
                              settings.includeOperatingExpenses && e.includeInPnl ? 'Yes' : 'No'
                            ]),
                            ['Adjustment', 'Extra Ad-hoc Adjustment', (extraMinor / 100).toFixed(2), extraMinor > 0 ? 'Yes' : 'No'],
                            ['Summary', 'Net Operating Profit / Loss', (netProfitVal / 100).toFixed(2), `${netMarginVal}%`]
                          ]
                        )
                      }
                    >
                      Export Full P&amp;L CSV
                    </button>
                  </div>
                </div>
                <div className="form-inline" style={{ marginTop: 12, flexWrap: 'wrap', gap: 12 }}>
                  <label className="check-pill">
                    <input type="checkbox" checked={settings.deductKdv} onChange={e => void savePnlSettingPatch({ deductKdv: e.target.checked })} />
                    <span>Deduct KDV (tax)</span>
                  </label>
                  <label className="check-pill">
                    <input type="checkbox" checked={settings.includeWaste} onChange={e => void savePnlSettingPatch({ includeWaste: e.target.checked })} />
                    <span>Include waste cost</span>
                  </label>
                  <label className="check-pill">
                    <input type="checkbox" checked={settings.includePayroll} onChange={e => void savePnlSettingPatch({ includePayroll: e.target.checked })} />
                    <span>Include staff payroll</span>
                  </label>
                  <label className="check-pill">
                    <input type="checkbox" checked={settings.includeOperatingExpenses} onChange={e => void savePnlSettingPatch({ includeOperatingExpenses: e.target.checked })} />
                    <span>Include operating expenses</span>
                  </label>
                  <label className="check-pill">
                    <input type="checkbox" checked={settings.prorateMonthly} onChange={e => void savePnlSettingPatch({ prorateMonthly: e.target.checked })} />
                    <span>Pro-rate monthly costs to period</span>
                  </label>
                  <label className="check-pill">
                    <input type="checkbox" checked={settings.includeOpenShifts} onChange={e => void savePnlSettingPatch({ includeOpenShifts: e.target.checked })} />
                    <span>Include live open QR shifts</span>
                  </label>
                  <label className="range-field">
                    <span className="muted small">Ad-hoc adjustment (TRY)</span>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      placeholder="0.00"
                      style={{ width: 120 }}
                      value={extraExpensesInput}
                      onChange={e => setExtraExpensesInput(e.target.value)}
                    />
                  </label>
                </div>
              </article>

              {/* Section 1: Revenue, KDV, Refunds, Voids & Payment Breakdown */}
              <article className="panel-card">
                <p className="eyebrow">SECTION 1 · REVENUE, TAX &amp; ADJUSTMENTS</p>
                <h2>Income &amp; payment methods</h2>
                <div className="kpi-row" style={{ marginTop: 10 }}>
                  <div className="kpi-card" style={{ padding: '12px 14px' }}>
                    <p className="eyebrow">BILLED REVENUE</p>
                    <strong style={{ fontSize: '1.05rem' }}>{money(effectivePnl.billedMinor ?? histTotals.billed)}</strong>
                  </div>
                  <div className="kpi-card" style={{ padding: '12px 14px' }}>
                    <p className="eyebrow">KDV / TAX COLLECTED</p>
                    <strong style={{ fontSize: '1.05rem' }}>{money(taxMinor)}</strong>
                  </div>
                  <div className="kpi-card" style={{ padding: '12px 14px' }}>
                    <p className="eyebrow">REFUNDS</p>
                    <strong style={{ fontSize: '1.05rem', color: refundedTotalMinor > 0 ? '#ff8a80' : undefined }}>
                      {money(refundedTotalMinor)} ({refundedCount})
                    </strong>
                  </div>
                  <div className="kpi-card" style={{ padding: '12px 14px' }}>
                    <p className="eyebrow">VOIDS &amp; COMPS</p>
                    <strong style={{ fontSize: '1.05rem', color: voidedAndCompedMinor > 0 ? '#fde68a' : undefined }}>
                      {money(voidedAndCompedMinor)} ({voidTotalCount})
                    </strong>
                  </div>
                  <div className="kpi-card" style={{ padding: '12px 14px' }}>
                    <p className="eyebrow">TIPS COLLECTED</p>
                    <strong style={{ fontSize: '1.05rem' }}>{money(effectivePnl.tipsMinor ?? 0)}</strong>
                  </div>
                </div>
                {effectivePayBreakdown.length > 0 && (
                  <div className="kpi-row" style={{ marginTop: 12 }}>
                    {effectivePayBreakdown.map(pm => (
                      <div key={pm.method} className="kpi-card" style={{ padding: '10px 14px' }}>
                        <p className="eyebrow">{pm.method.replace('_', ' ').toUpperCase()}</p>
                        <strong style={{ fontSize: '1rem' }}>{money(pm.netMinor)}</strong>
                        <div className="muted small">
                          {pm.count} paid ({money(pm.collectedMinor)})
                          {pm.refundCount > 0 ? ` · ${pm.refundCount} ref. (-${money(pm.refundedMinor)})` : ''}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </article>

              {/* Section 2: Food Cost & Gross Profit */}
              <article className="panel-card">
                <p className="eyebrow">SECTION 2 · FOOD COST &amp; GROSS PROFIT</p>
                <h2>Kitchen direct costs</h2>
                <div className="table-wrap">
                  <table>
                    <tbody>
                      <tr>
                        <td>Effective Revenue ({settings.deductKdv ? 'Excl. KDV' : 'Incl. KDV'})</td>
                        <td style={{ textAlign: 'right' }}><strong>{money(baseRevenue)}</strong></td>
                      </tr>
                      <tr>
                        <td>− Recipe Cost of Goods Sold (COGS)</td>
                        <td style={{ textAlign: 'right' }}>{money(effectivePnl.cogsMinor)}</td>
                      </tr>
                      <tr>
                        <td>− Food Waste Loss {settings.includeWaste ? '' : '(Excluded)'}</td>
                        <td style={{ textAlign: 'right' }}>{money(wasteApplied)}</td>
                      </tr>
                      <tr style={{ background: 'rgba(212,175,99,0.08)' }}>
                        <td><strong>= Gross Profit</strong></td>
                        <td style={{ textAlign: 'right' }}><strong>{money(grossProfitVal)} ({grossMarginVal}%)</strong></td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </article>

              {/* Section 3: Staff Payroll by Department Section */}
              <article className="panel-card">
                <div className="catalog-head">
                  <div>
                    <p className="eyebrow">SECTION 3 · STAFF PAYROLL (MONTHLY + QR HOURLY + BONUSES)</p>
                    <h2>Labor costs by department</h2>
                  </div>
                  <button type="button" className="ghost-btn" onClick={() => setTab('payroll')}>
                    Edit Salaries &amp; Bonuses →
                  </button>
                </div>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Department Section</th>
                        <th>Staff</th>
                        <th>QR Hours</th>
                        <th>Monthly Base</th>
                        <th>Hourly (QR)</th>
                        <th>Bonuses</th>
                        <th style={{ textAlign: 'right' }}>Subtotal</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(effectivePayroll?.sections ?? []).map(sec => (
                        <tr key={sec.key}>
                          <td>
                            <strong>{sec.label}</strong>
                            <div className="muted small">{sec.subtitle}</div>
                          </td>
                          <td>{sec.staffCount}</td>
                          <td>{sec.hoursWorked.toFixed(2)}h</td>
                          <td>{money(sec.monthlySalariesMinor)}</td>
                          <td>{money(sec.hourlyWagesMinor)}</td>
                          <td>{money(sec.bonusesMinor)}</td>
                          <td style={{ textAlign: 'right' }}><strong>{money(sec.totalPayMinor)}</strong></td>
                        </tr>
                      ))}
                      <tr style={{ background: 'rgba(212,175,99,0.08)' }}>
                        <td colSpan={6}><strong>Total Staff Payroll {settings.includePayroll ? '' : '(Excluded from Net P&L)'}</strong></td>
                        <td style={{ textAlign: 'right' }}><strong>{money(payrollTotalMinor)}</strong></td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </article>

              {/* Section 4: Flexible Operating Expenses Editor */}
              <article className="panel-card">
                <p className="eyebrow">SECTION 4 · OPERATING EXPENSES (EDITABLE)</p>
                <h2>Rent, utilities &amp; overhead</h2>
                <form className="form-inline" style={{ marginTop: 10, flexWrap: 'wrap', gap: 8 }} onSubmit={e => void addOperatingExpense(e)}>
                  <input
                    placeholder="Expense name (e.g. Rent)"
                    required
                    value={expName}
                    onChange={e => setExpName(e.target.value)}
                  />
                  <select value={expCategory} onChange={e => setExpCategory(e.target.value as ExpenseCategory)}>
                    <option value="rent">Rent</option>
                    <option value="utilities">Utilities</option>
                    <option value="marketing">Marketing</option>
                    <option value="maintenance">Maintenance</option>
                    <option value="cleaning">Cleaning</option>
                    <option value="other">Other</option>
                  </select>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    required
                    placeholder="Amount (TRY)"
                    style={{ width: 120 }}
                    value={expAmountTry}
                    onChange={e => setExpAmountTry(e.target.value)}
                  />
                  <select value={expRecurrence} onChange={e => setExpRecurrence(e.target.value as ExpenseRecurrence)}>
                    <option value="monthly">Monthly</option>
                    <option value="one_time">One-time</option>
                  </select>
                  <input
                    type="date"
                    value={expDate}
                    onChange={e => setExpDate(e.target.value)}
                  />
                  <input
                    placeholder="Notes (optional)"
                    value={expNotes}
                    onChange={e => setExpNotes(e.target.value)}
                  />
                  <button type="submit" disabled={busy}>+ Add Expense</button>
                </form>

                <div className="table-wrap" style={{ marginTop: 12 }}>
                  <table>
                    <thead>
                      <tr>
                        <th>Include</th>
                        <th>Expense</th>
                        <th>Category</th>
                        <th>Schedule</th>
                        <th>Full Amount</th>
                        <th>Applied ({effectivePnl.periodDays ?? 30}d)</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {effectiveExpenses.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="muted">No operating expenses recorded yet.</td>
                        </tr>
                      ) : (
                        effectiveExpenses.map(exp => (
                          <tr key={exp.id}>
                            <td>
                              <input
                                type="checkbox"
                                aria-label={`Include ${exp.name}`}
                                checked={exp.includeInPnl}
                                onChange={e => void patchExpense(exp.id, { includeInPnl: e.target.checked }, `${exp.name} ${e.target.checked ? 'included in' : 'excluded from'} P&L.`)}
                              />
                            </td>
                            <td>
                              <strong>{exp.name}</strong>
                              {exp.notes && <div className="muted small">{exp.notes}</div>}
                            </td>
                            <td style={{ textTransform: 'capitalize' }}>
                              {editingExpId === exp.id ? (
                                <select value={editExpCat} onChange={e => setEditExpCat(e.target.value as ExpenseCategory)}>
                                  <option value="rent">Rent</option>
                                  <option value="utilities">Utilities</option>
                                  <option value="marketing">Marketing</option>
                                  <option value="maintenance">Maintenance</option>
                                  <option value="cleaning">Cleaning</option>
                                  <option value="other">Other</option>
                                </select>
                              ) : (
                                exp.category
                              )}
                            </td>
                            <td>{exp.recurrence === 'monthly' ? 'Monthly' : `One-time (${exp.expenseDate})`}</td>
                            <td>
                              {editingExpId === exp.id ? (
                                <input
                                  type="number"
                                  min="0"
                                  step="any"
                                  style={{ width: 110 }}
                                  value={editExpAmtTry}
                                  onChange={e => setEditExpAmtTry(e.target.value)}
                                />
                              ) : (
                                money(exp.amountMinor)
                              )}
                            </td>
                            <td><strong>{money(exp.appliedMinor)}</strong></td>
                            <td>
                              <div style={{ display: 'flex', gap: 6 }}>
                                {editingExpId === exp.id ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const val = Number(editExpAmtTry);
                                        if (!Number.isFinite(val) || val < 0) return;
                                        void patchExpense(exp.id, { category: editExpCat, amountMinor: Math.round(val * 100) }, `Updated ${exp.name}.`);
                                      }}
                                    >
                                      Save
                                    </button>
                                    <button type="button" className="ghost-btn" onClick={() => setEditingExpId(null)}>Cancel</button>
                                  </>
                                ) : (
                                  <>
                                    <button
                                      type="button"
                                      className="ghost-btn"
                                      onClick={() => {
                                        setEditingExpId(exp.id);
                                        setEditExpAmtTry((exp.amountMinor / 100).toFixed(2));
                                        setEditExpCat(exp.category);
                                      }}
                                    >
                                      Edit
                                    </button>
                                    <button
                                      type="button"
                                      className="ghost-btn"
                                      onClick={() => void deleteExpense(exp.id)}
                                    >
                                      Delete
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                      <tr style={{ background: 'rgba(212,175,99,0.08)' }}>
                        <td colSpan={5}><strong>Total Operating Expenses {settings.includeOperatingExpenses ? '' : '(Excluded from Net P&L)'}</strong></td>
                        <td colSpan={2}><strong>{money(opExpTotalMinor)}</strong></td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </article>

              {/* Section 5: Final Net Operating Profit / Loss Summary */}
              <article className="panel-card" style={{ borderColor: netProfitVal >= 0 ? 'rgba(63,185,132,0.55)' : 'rgba(255,138,128,0.55)' }}>
                <p className="eyebrow">SECTION 5 · FINAL SUMMARY</p>
                <h2>Net Operating Profit / Loss</h2>
                <div className="table-wrap">
                  <table>
                    <tbody>
                      <tr>
                        <td>Gross Profit (Revenue − COGS − Waste)</td>
                        <td style={{ textAlign: 'right' }}>{money(grossProfitVal)}</td>
                      </tr>
                      <tr>
                        <td>− Staff Payroll ({effectivePayroll?.sections.length ?? 3} sections)</td>
                        <td style={{ textAlign: 'right' }}>{money(payrollApplied)}</td>
                      </tr>
                      <tr>
                        <td>− Operating Expenses</td>
                        <td style={{ textAlign: 'right' }}>{money(opExpApplied)}</td>
                      </tr>
                      {extraMinor > 0 && (
                        <tr>
                          <td>− Ad-hoc Adjustment</td>
                          <td style={{ textAlign: 'right' }}>{money(extraMinor)}</td>
                        </tr>
                      )}
                      <tr style={{ background: 'rgba(212,175,99,0.12)' }}>
                        <td><strong>= Net Operating Profit / Loss</strong></td>
                        <td style={{ textAlign: 'right' }}>
                          <strong style={{ color: netProfitVal >= 0 ? '#4ade80' : '#ff8a80', fontSize: '1.15rem' }}>
                            {money(netProfitVal)} ({netMarginVal}%)
                          </strong>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </article>

              <article className="panel-card">
                <div className="catalog-head">
                  <div>
                    <p className="eyebrow">ORDER HISTORY</p>
                    <h2>Completed &amp; paid dining sessions</h2>
                  </div>
                  <button
                    type="button"
                    className="ghost-btn"
                    onClick={() =>
                      downloadCsv(
                        `dinecraft-pnl-history-${toLocalYmd()}.csv`,
                        ['Session ID', 'Table', 'Opened At', 'Closed At', 'Orders', 'KDV / Tax (TRY)', 'Total Billed (TRY)', 'Total Paid (TRY)', 'Refunded (TRY)', 'Refund Count'],
                        effectiveHistory.map(r => [
                          r.sessionId,
                          r.tableLabel,
                          r.openedAt,
                          r.closedAt,
                          r.orderCount,
                          ((r.taxMinor ?? 0) / 100).toFixed(2),
                          (r.totalMinor / 100).toFixed(2),
                          (r.paidMinor / 100).toFixed(2),
                          ((r.refundedMinor ?? 0) / 100).toFixed(2),
                          r.refundCount ?? 0
                        ])
                      )
                    }
                  >
                    Export CSV
                  </button>
                </div>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Session</th>
                        <th>Table</th>
                        <th>Opened</th>
                        <th>Closed</th>
                        <th>Orders</th>
                        <th>KDV / Tax</th>
                        <th>Total Billed</th>
                        <th>Total Paid</th>
                        <th>Status</th>
                        <th>Details</th>
                      </tr>
                    </thead>
                    <tbody>
                      {effectiveHistory.length === 0 ? (
                        <tr>
                          <td colSpan={10} className="muted small">
                            No completed sessions match the selected date.
                          </td>
                        </tr>
                      ) : (
                        effectiveHistory.map(row => {
                          const hasRefund = (row.refundedMinor ?? 0) > 0 || (row.refundCount ?? 0) > 0;
                          return (
                            <tr key={row.sessionId}>
                              <td>#{row.sessionId}</td>
                              <td>{row.tableLabel}</td>
                              <td style={{ whiteSpace: 'nowrap' }}>{formatDateTime(row.openedAt)}</td>
                              <td style={{ whiteSpace: 'nowrap' }}>{formatDateTime(row.closedAt)}</td>
                              <td>{row.orderCount}</td>
                              <td>
                                {money(row.taxMinor ?? 0)}
                                {(row.taxRatePct ?? 0) > 0 && (
                                  <span className="muted small"> ({row.taxRatePct}%)</span>
                                )}
                              </td>
                              <td>{money(row.totalMinor)}</td>
                              <td>{money(row.paidMinor)}</td>
                              <td>
                                {hasRefund ? (
                                  <span className="badge red">
                                    Refunded ({money(row.refundedMinor ?? 0)})
                                  </span>
                                ) : (
                                  <span className="badge green">Paid</span>
                                )}
                                {(row.voidCount ?? 0) > 0 && (
                                  <>
                                    {' '}
                                    <span className="badge yellow">
                                      Void/Comp ({row.voidCount})
                                    </span>
                                  </>
                                )}
                              </td>
                              <td>
                                <button type="button" className="ghost-btn" onClick={() => void billModal.openBill(row.sessionId)}>
                                  View bill
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </article>

              <article className="panel-card">
                <div className="catalog-head">
                  <div>
                    <p className="eyebrow">REFUNDS &amp; VOIDS AUDIT LOG</p>
                    <h2>Refunded payments ({effectiveRefunds.length})</h2>
                  </div>
                  {effectiveRefunds.length > 0 && (
                    <button
                      type="button"
                      className="ghost-btn"
                      onClick={() =>
                        downloadCsv(
                          `dinecraft-refunds-${toLocalYmd()}.csv`,
                          ['Payment ID', 'Session ID', 'Table', 'Amount (TRY)', 'Method', 'Recorded By', 'Refunded At', 'Refunded By', 'Reason'],
                          effectiveRefunds.map(r => [
                            r.id,
                            r.sessionId,
                            r.tableLabel,
                            (r.amountMinor / 100).toFixed(2),
                            r.method,
                            r.recordedBy,
                            r.refundedAt,
                            r.refundedBy,
                            r.refundReason
                          ])
                        )
                      }
                    >
                      Export Refunds CSV
                    </button>
                  )}
                </div>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Refunded At</th>
                        <th>Session / Table</th>
                        <th>Amount</th>
                        <th>Method</th>
                        <th>Recorded By</th>
                        <th>Refunded By</th>
                        <th>Reason</th>
                        <th>Bill</th>
                      </tr>
                    </thead>
                    <tbody>
                      {effectiveRefunds.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="muted small">
                            No refunds or voids recorded in this period.
                          </td>
                        </tr>
                      ) : (
                        effectiveRefunds.map(ref => (
                          <tr key={ref.id}>
                            <td style={{ whiteSpace: 'nowrap' }}>{formatDateTime(ref.refundedAt)}</td>
                            <td>
                              #{ref.sessionId} · {ref.tableLabel}
                            </td>
                            <td>
                              <span className="badge red">-{money(ref.amountMinor)}</span>
                            </td>
                            <td>{ref.method.replace('_', ' ')}</td>
                            <td>{ref.recordedBy}</td>
                            <td>{ref.refundedBy}</td>
                            <td>{ref.refundReason || '—'}</td>
                            <td>
                              <button type="button" className="ghost-btn" onClick={() => void billModal.openBill(ref.sessionId)}>
                                View bill
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </article>

              <article className="panel-card">
                <div className="catalog-head">
                  <div>
                    <p className="eyebrow">VOIDS &amp; COMPS AUDIT LOG</p>
                    <h2>Voided &amp; comped dishes ({effectiveVoids.length})</h2>
                  </div>
                  {effectiveVoids.length > 0 && (
                    <button
                      type="button"
                      className="ghost-btn"
                      onClick={() =>
                        downloadCsv(
                          `dinecraft-voids-comps-${toLocalYmd()}.csv`,
                          ['Item ID', 'Order ID', 'Session ID', 'Table', 'Dish', 'Size', 'Qty', 'Amount (TRY)', 'Type', 'At', 'By', 'Reason'],
                          effectiveVoids.map(v => [
                            v.id,
                            v.orderId,
                            v.sessionId,
                            v.tableLabel,
                            v.itemName,
                            v.portionSize,
                            v.quantity,
                            (v.amountMinor / 100).toFixed(2),
                            v.voidType,
                            v.voidedAt,
                            v.voidedBy,
                            v.voidReason
                          ])
                        )
                      }
                    >
                      Export Voids CSV
                    </button>
                  )}
                </div>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>At</th>
                        <th>Table / Session</th>
                        <th>Dish</th>
                        <th>Type</th>
                        <th>Amount</th>
                        <th>By</th>
                        <th>Reason</th>
                        <th>Bill</th>
                      </tr>
                    </thead>
                    <tbody>
                      {effectiveVoids.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="muted small">
                            No voided or comped dishes recorded in this period.
                          </td>
                        </tr>
                      ) : (
                        effectiveVoids.map(v => (
                          <tr key={v.id}>
                            <td style={{ whiteSpace: 'nowrap' }}>{formatDateTime(v.voidedAt)}</td>
                            <td>
                              {v.tableLabel} · #{v.sessionId}
                            </td>
                            <td>
                              {v.quantity}× {v.itemName} ({v.portionSize})
                            </td>
                            <td>
                              <span className={`badge ${v.voidType === 'comp' ? 'yellow' : 'red'}`}>
                                {v.voidType === 'comp' ? 'Comp' : 'Void'}
                              </span>
                            </td>
                            <td>-{money(v.amountMinor)}</td>
                            <td>{v.voidedBy}</td>
                            <td>{v.voidReason || '—'}</td>
                            <td>
                              <button type="button" className="ghost-btn" onClick={() => void billModal.openBill(v.sessionId)}>
                                View bill
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </article>

              <article className="panel-card">
                <div className="catalog-head">
                  <div>
                    <p className="eyebrow">FOOD WASTE &amp; LOSS AUDIT</p>
                    <h2>Cooked dish &amp; raw supply waste ({effectiveWasteLog.length})</h2>
                  </div>
                  {effectiveWasteLog.length > 0 && (
                    <button
                      type="button"
                      className="ghost-btn"
                      onClick={() =>
                        downloadCsv(
                          `dinecraft-food-waste-${toLocalYmd()}.csv`,
                          ['ID', 'Date & Time', 'Type', 'Item', 'Qty', 'Unit', 'Reason Category', 'Loss (TRY)', 'Reported By', 'Note', 'Reviewed'],
                          effectiveWasteLog.map(w => [
                            w.id,
                            w.createdAt,
                            w.sourceType,
                            w.itemName,
                            w.quantity,
                            w.unit,
                            WASTE_CAT_LABELS[w.wasteCategory] ?? w.wasteCategory,
                            (w.costMinor / 100).toFixed(2),
                            w.performedBy,
                            w.reason,
                            w.acknowledgedAt ? 'Yes' : 'Pending'
                          ])
                        )
                      }
                    >
                      Export Waste CSV
                    </button>
                  )}
                </div>

                {effectiveWasteByCat.length > 0 && (
                  <div className="kpi-row" style={{ marginTop: 10, marginBottom: 14 }}>
                    {effectiveWasteByCat.map(c => (
                      <div key={c.category} className="kpi-card" style={{ padding: '10px 14px' }}>
                        <p className="eyebrow">{(WASTE_CAT_LABELS[c.category] ?? c.category).toUpperCase()}</p>
                        <strong style={{ fontSize: '1.05rem', color: '#ff8a80' }}>{money(c.costMinor)}</strong>
                        <div className="muted small">{c.count} report{c.count === 1 ? '' : 's'}</div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Date &amp; Time</th>
                        <th>Type</th>
                        <th>Item</th>
                        <th>Qty</th>
                        <th>Reason</th>
                        <th>Loss</th>
                        <th>By</th>
                        <th>Note</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {effectiveWasteLog.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="muted small">
                            No food waste recorded in this period.
                          </td>
                        </tr>
                      ) : (
                        effectiveWasteLog.map(w => (
                          <tr key={w.id}>
                            <td style={{ whiteSpace: 'nowrap' }}>{formatDateTime(w.createdAt)}</td>
                            <td>
                              <span className={`badge ${w.sourceType === 'dish' ? 'yellow' : 'red'}`}>
                                {w.sourceType === 'dish' ? 'Cooked Dish' : 'Raw Supply'}
                              </span>
                            </td>
                            <td><strong>{w.itemName}</strong></td>
                            <td>{w.quantity} {w.unit}</td>
                            <td>{WASTE_CAT_LABELS[w.wasteCategory] ?? w.wasteCategory}</td>
                            <td><span className="badge red">-{money(w.costMinor)}</span></td>
                            <td>{w.performedBy}</td>
                            <td>{w.reason || '—'}</td>
                            <td>
                              {w.acknowledgedAt ? (
                                <span className="badge green">Reviewed ✓</span>
                              ) : (
                                <button
                                  type="button"
                                  className="ghost-btn"
                                  disabled={busy}
                                  onClick={() => void acknowledgeKitchenAlert(w.id)}
                                >
                                  Acknowledge
                                </button>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </article>

              <div className="staff-grid">
                <article className="panel-card">
                  <p className="eyebrow">PEAK HOURS INSIGHTS</p>
                  <h2>Orders by hour of day</h2>
                  {effectivePeakHours.length === 0 ? (
                    <p className="muted small">No orders in the selected period.</p>
                  ) : (
                    <div className="stack" style={{ gap: 8, marginTop: 10 }}>
                      {effectivePeakHours.map(h => {
                        const pct = Math.max(4, Math.round((h.orderCount / maxHourOrders) * 100));
                        const hh = String(h.hour).padStart(2, '0');
                        return (
                          <div key={h.hour} style={{ display: 'grid', gridTemplateColumns: '56px 1fr 120px', alignItems: 'center', gap: 10 }}>
                            <span className="muted small">{hh}:00</span>
                            <div style={{ height: 10, borderRadius: 999, background: 'rgba(255,255,255,0.08)', overflow: 'hidden' }}>
                              <div style={{ width: `${pct}%`, height: '100%', borderRadius: 999, background: 'linear-gradient(90deg, #d4af63, #f3d9a4)' }} />
                            </div>
                            <span className="small" style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                              {h.orderCount} · {money(h.revenueMinor)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </article>

                <article className="panel-card">
                  <div className="catalog-head">
                    <div>
                      <p className="eyebrow">RECIPE MARGIN INSIGHTS</p>
                      <h2>Top dishes by profit margin</h2>
                    </div>
                    {effectiveDishMargins.length > 0 && (
                      <button
                        type="button"
                        className="ghost-btn"
                        onClick={() =>
                          downloadCsv(
                            `dinecraft-dish-margins-${toLocalYmd()}.csv`,
                            ['Dish', 'Category', 'Portions', 'Revenue (TRY)', 'Recipe COGS (TRY)', 'Profit (TRY)', 'Margin %'],
                            effectiveDishMargins.map(d => [
                              d.itemName,
                              d.category,
                              d.portions,
                              (d.revenueMinor / 100).toFixed(2),
                              (d.cogsMinor / 100).toFixed(2),
                              (d.profitMinor / 100).toFixed(2),
                              d.marginPct
                            ])
                          )
                        }
                      >
                        Export Margins CSV
                      </button>
                    )}
                  </div>
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Dish</th>
                          <th>Qty</th>
                          <th>Revenue</th>
                          <th>COGS</th>
                          <th>Profit</th>
                          <th>Margin</th>
                        </tr>
                      </thead>
                      <tbody>
                        {effectiveDishMargins.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="muted small">
                              No dish sales in the selected period.
                            </td>
                          </tr>
                        ) : (
                          effectiveDishMargins.map(d => (
                            <tr key={`${d.itemName}-${d.category}`}>
                              <td>
                                <strong>{d.itemName}</strong>
                                <div className="muted small">{d.category}</div>
                              </td>
                              <td>{d.portions}</td>
                              <td>{money(d.revenueMinor)}</td>
                              <td>{money(d.cogsMinor)}</td>
                              <td>{money(d.profitMinor)}</td>
                              <td>
                                <span className={`badge ${d.marginPct >= 60 ? 'green' : d.marginPct >= 40 ? 'yellow' : 'red'}`}>
                                  {d.marginPct}%
                                </span>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </article>
              </div>
            </div>
          );
        })()
      ) : tab === 'attendance' ? (
        <div className="stack">
          {data.attendanceQr && (
            <article className="panel-card">
              <div className="catalog-head">
                <div>
                  <p className="eyebrow">STAFF ATTENDANCE QR CODE</p>
                  <h2>Scan to Clock In / Clock Out</h2>
                  <p className="muted small">
                    Active link:{' '}
                    <a href={`/attendance/${encodeURIComponent(data.attendanceQr.token)}`} target="_blank" rel="noreferrer">
                      /attendance/{data.attendanceQr.token}
                    </a>{' '}
                    · Updated {formatDateTime(data.attendanceQr.rotatedAt)}
                  </p>
                </div>
                <div className="inline-actions">
                  <button type="button" className="ghost-btn" onClick={() => window.print()}>
                    Print QR
                  </button>
                  <button type="button" className="ghost-btn" disabled={busy} onClick={() => void rotateAttendanceQr()}>
                    Rotate QR
                  </button>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 22, alignItems: 'center', flexWrap: 'wrap', marginTop: 14 }}>
                {attQrSvg && <div className="qr-svg-wrap" dangerouslySetInnerHTML={{ __html: attQrSvg }} />}
                <div className="stack" style={{ minWidth: 0, width: '100%', maxWidth: '100%', flex: '1 1 260px' }}>
                  <p className="muted small">
                    Post this QR at the staff entrance. Employees scan it with their phone camera and enter their username &amp; passcode to clock in or out automatically.
                  </p>
                  <div className="form-inline">
                    <label className="range-field">
                      <span className="muted small">On-time cutoff</span>
                      <input
                        type="time"
                        value={attCutoffInput || data.attendanceQr.shiftStartTime}
                        onChange={e => setAttCutoffInput(e.target.value)}
                      />
                    </label>
                    <button type="button" disabled={busy} onClick={() => void saveAttendanceCutoff()}>
                      Save cutoff
                    </button>
                  </div>
                </div>
              </div>
            </article>
          )}

          <article className="panel-card">
            <p className="eyebrow">MANUAL SHIFT CHECK-IN</p>
            <h2>Log staff attendance</h2>
            <form className="form-inline" onSubmit={e => void clockInStaff(e)}>
              <select value={attStaffId} onChange={e => setAttStaffId(e.target.value)}>
                {data.staff.map(s => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.role})
                  </option>
                ))}
              </select>
              <select value={attStatus} onChange={e => setAttStatus(e.target.value as 'present' | 'late')}>
                <option value="present">Present</option>
                <option value="late">Late</option>
              </select>
              <input placeholder="Shift note" value={attNotes} onChange={e => setAttNotes(e.target.value)} />
              <button type="submit" disabled={busy}>
                Clock in
              </button>
            </form>
          </article>

          <article className="panel-card">
            <div className="catalog-head">
              <div>
                <p className="eyebrow">ATTENDANCE LOG</p>
                <h2>Recent shifts</h2>
              </div>
              <button
                type="button"
                className="ghost-btn"
                onClick={() =>
                  downloadCsv(
                    `dinecraft-attendance-${toLocalYmd()}.csv`,
                    ['Staff', 'Username', 'Role', 'Shift Date', 'Clock In', 'Clock Out', 'Duration', 'Status', 'Notes'],
                    filteredAttendance.map(r => [
                      r.staff_name,
                      r.username,
                      r.role,
                      r.shift_date,
                      r.clock_in,
                      r.clock_out ?? '',
                      formatShiftDuration(r.clock_in, r.clock_out),
                      r.status,
                      r.notes ?? ''
                    ])
                  )
                }
              >
                Export CSV
              </button>
            </div>
            <DateRangeFilterBar
              preset={attDatePreset}
              selectedDay={attSelectedDay}
              fromDate={attFromDate}
              toDate={attToDate}
              onPresetChange={setAttDatePreset}
              onSelectedDayChange={setAttSelectedDay}
              onFromChange={setAttFromDate}
              onToChange={setAttToDate}
              totalCount={data.attendance.length}
              filteredCount={filteredAttendance.length}
              itemLabel="shifts"
            />
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Staff</th>
                    <th>Role</th>
                    <th>Date</th>
                    <th>Clock in</th>
                    <th>Clock out</th>
                    <th>Duration</th>
                    <th>Status</th>
                    <th>Notes</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {filteredAttendance.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="muted small">
                        No attendance records match the selected date.
                      </td>
                    </tr>
                  ) : (
                    filteredAttendance.map(row => (
                      <tr key={row.id}>
                        <td>{row.staff_name}</td>
                        <td>{row.role}</td>
                        <td style={{ whiteSpace: 'nowrap' }}>{formatDate(row.shift_date)}</td>
                        <td style={{ whiteSpace: 'nowrap' }}>{formatDateTime(row.clock_in)}</td>
                        <td style={{ whiteSpace: 'nowrap' }}>{formatDateTime(row.clock_out)}</td>
                        <td style={{ whiteSpace: 'nowrap' }}>{formatShiftDuration(row.clock_in, row.clock_out)}</td>
                        <td>
                          <span className={`badge ${row.status === 'present' ? 'green' : row.status === 'late' ? 'yellow' : 'gray'}`}>
                            {row.status}
                          </span>
                        </td>
                        <td>{row.notes || '—'}</td>
                        <td>
                          {!row.clock_out && (
                            <button type="button" className="ghost-btn" disabled={busy} onClick={() => void clockOut(row.id)}>
                              Clock out
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </article>
        </div>
      ) : (
        <div className="stack">
          <div className="filters-scroll">
            {(['all', 'new', 'reviewed', 'archived'] as const).map(st => (
              <button key={st} type="button" aria-pressed={reviewFilter === st} onClick={() => setReviewFilter(st)}>
                {st[0].toUpperCase() + st.slice(1)}
              </button>
            ))}
          </div>

          <DateRangeFilterBar
            preset={reviewDatePreset}
            fromDate={reviewFromDate}
            toDate={reviewToDate}
            onPresetChange={setReviewDatePreset}
            onFromChange={setReviewFromDate}
            onToChange={setReviewToDate}
            totalCount={data.reviews.length}
            filteredCount={filteredReviews.length}
            itemLabel="reviews"
          />

          <div className="staff-grid">
            {filteredReviews.length === 0 ? (
              <article className="panel-card">
                <p className="muted small">No customer reviews match the selected filters.</p>
              </article>
            ) : (
              filteredReviews.map(review => (
                <article key={review.id} className="panel-card">
                  <div className="ticket-head">
                    <p className="eyebrow">
                      {review.table_label ?? 'Table'} · {formatDateTime(review.created_at)}
                    </p>
                    <span className={`badge ${review.status === 'new' ? 'yellow' : review.status === 'reviewed' ? 'green' : 'gray'}`}>
                      {review.status}
                    </span>
                  </div>
                  <h3>Overall: {'★'.repeat(review.rating)}{'☆'.repeat(5 - review.rating)}</h3>
                  <p className="muted small">
                    Food: {review.food_rating}/5 · Service: {review.service_rating}/5
                  </p>
                  <p>{review.comment || 'No written comment.'}</p>
                  <div className="inline-actions">
                    <button
                      type="button"
                      className="ghost-btn"
                      disabled={busy}
                      onClick={() => void updateReviewStatus(review.id, 'reviewed')}
                    >
                      Mark reviewed
                    </button>
                    <button
                      type="button"
                      className="ghost-btn"
                      disabled={busy}
                      onClick={() => void updateReviewStatus(review.id, 'archived')}
                    >
                      Archive
                    </button>
                  </div>
                </article>
              ))
            )}
          </div>
        </div>
      )}

      <SessionBillModal
        bill={billModal.bill}
        loading={billModal.loading}
        error={billModal.error}
        onRefundPayment={refundPayment}
        onVoidItem={voidOrderItem}
        onClose={billModal.closeBill}
      />
    </>
  );
}

export function AdministrationPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  return (
    <StaffLayout
      requiredRole="administration"
      title="Operations & Administration"
      subtitle="Control storage inventory, stock movements, consumption reports, staff attendance, and customer reviews."
      onNavigate={onNavigate}
    >
      {({ token }) => <AdministrationConsole token={token} />}
    </StaffLayout>
  );
}
