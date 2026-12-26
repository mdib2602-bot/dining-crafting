import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { apiFetch } from '../../shared/api';
import { formatDateTime, money } from '../../shared/format';
import type { BillingSettings, SessionBilling, TaxMode } from '../../shared/types';

type OpenSessionRow = {
  sessionId: string;
  tableLabel: string;
  openedAt: string;
  paymentConfirmedAt: string | null;
  totalMinor: number;
  paidMinor: number;
  balanceMinor: number;
  billing: SessionBilling;
};

type Props = {
  token: string;
  settings: BillingSettings;
  openSessions: OpenSessionRow[];
  onSaved: (noticeMsg?: string) => Promise<void>;
  onError: (msg: string) => void;
};

export function formatBillingSummaryBadge(s?: BillingSettings | SessionBilling | null): string {
  if (!s) return 'Tax-Free (0%)';
  const parts: string[] = [];
  if (s.taxMode === 'tax_free' || s.taxRatePct <= 0) {
    parts.push('Tax-Free (0%)');
  } else if (s.taxMode === 'exclusive') {
    parts.push(`+${s.taxRatePct}% ${s.taxLabel}`);
  } else {
    parts.push(`${s.taxRatePct}% ${s.taxLabel} (incl.)`);
  }
  if (s.serviceChargePct > 0) {
    parts.push(`+${s.serviceChargePct}% ${s.serviceLabel}`);
  }
  if (s.coverFeeMinor > 0) {
    parts.push(`+${money(s.coverFeeMinor)} cover`);
  }
  return parts.join(' · ');
}

export function TaxBillingPanel({ token, settings, openSessions, onSaved, onError }: Props) {
  const [taxMode, setTaxMode] = useState<TaxMode>(settings.taxMode);
  const [taxLabel, setTaxLabel] = useState(settings.taxLabel);
  const [taxRate, setTaxRate] = useState(String(settings.taxRatePct));
  const [serviceLabel, setServiceLabel] = useState(settings.serviceLabel);
  const [servicePct, setServicePct] = useState(String(settings.serviceChargePct));
  const [coverTry, setCoverTry] = useState((settings.coverFeeMinor / 100).toFixed(2).replace(/\.00$/, ''));
  const [applyToOpen, setApplyToOpen] = useState(true);
  const [busy, setBusy] = useState(false);
  const [discounts, setDiscounts] = useState<Record<string, string>>({});

  useEffect(() => {
    setTaxMode(settings.taxMode);
    setTaxLabel(settings.taxLabel);
    setTaxRate(String(settings.taxRatePct));
    setServiceLabel(settings.serviceLabel);
    setServicePct(String(settings.serviceChargePct));
    setCoverTry((settings.coverFeeMinor / 100).toFixed(2).replace(/\.00$/, ''));
  }, [settings]);

  const parsedRate = Math.max(0, Math.min(100, Number(taxRate) || 0));
  const parsedSvc = Math.max(0, Math.min(50, Number(servicePct) || 0));
  const parsedCoverMinor = Math.max(0, Math.round((Number(coverTry) || 0) * 100));

  // Sample TRY 500.00 preview
  const sampleSub = 50000;
  const sampleTax =
    taxMode === 'tax_free' || parsedRate <= 0
      ? 0
      : taxMode === 'exclusive'
        ? Math.round((sampleSub * parsedRate) / 100)
        : Math.round(sampleSub - sampleSub / (1 + parsedRate / 100));
  const sampleAddedTax = taxMode === 'exclusive' ? sampleTax : 0;
  const sampleService = parsedSvc > 0 ? Math.round((sampleSub * parsedSvc) / 100) : 0;
  const sampleTotal = sampleSub + sampleAddedTax + sampleService + parsedCoverMinor;

  async function savePayload(next: BillingSettings, labelMsg: string) {
    setBusy(true);
    onError('');
    try {
      await apiFetch('/api/administration/billing-settings', {
        method: 'PUT',
        token,
        body: { ...next, applyToOpenSessions: applyToOpen }
      });
      await onSaved(labelMsg);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not update tax & billing settings.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const cleanTaxLabel = taxLabel.trim() || 'KDV';
    const cleanSvcLabel = serviceLabel.trim() || 'Service charge';
    const next: BillingSettings = {
      taxMode,
      taxLabel: cleanTaxLabel,
      taxRatePct: parsedRate,
      serviceLabel: cleanSvcLabel,
      serviceChargePct: parsedSvc,
      coverFeeMinor: parsedCoverMinor
    };
    await savePayload(next, `Saved billing settings: ${formatBillingSummaryBadge(next)}.`);
  }

  async function applyQuickPreset(mode: TaxMode, rate: number, resetFees = false) {
    const next: BillingSettings = {
      taxMode: mode,
      taxLabel: taxLabel.trim() || 'KDV',
      taxRatePct: rate,
      serviceLabel: serviceLabel.trim() || 'Service charge',
      serviceChargePct: resetFees ? 0 : parsedSvc,
      coverFeeMinor: resetFees ? 0 : parsedCoverMinor
    };
    await savePayload(next, `Applied preset: ${formatBillingSummaryBadge(next)}.`);
  }

  async function patchSessionBilling(
    sessionId: string,
    tableLabel: string,
    body: Record<string, unknown>,
    msg: string
  ) {
    setBusy(true);
    onError('');
    try {
      await apiFetch<void>(`/api/staff/sessions/${sessionId}/billing`, {
        method: 'PATCH',
        token,
        body
      });
      await onSaved(`${tableLabel}: ${msg}`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not update table billing.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack">
      <article className="panel-card">
        <div className="catalog-head">
          <div>
            <p className="eyebrow">RESTAURANT TAX, SERVICE CHARGE &amp; FEES</p>
            <h2>Tax &amp; Billing Configuration</h2>
          </div>
          <span className={`badge ${settings.taxMode === 'tax_free' || settings.taxRatePct <= 0 ? 'green' : 'yellow'}`}>
            Active: {formatBillingSummaryBadge(settings)}
          </span>
        </div>

        <p className="muted small" style={{ marginBottom: 14 }}>
          Switch the restaurant to <strong>Tax-Free (0%)</strong> at any time, add tax on top of menu prices (e.g. +10%
          KDV), or show tax already included in menu prices, plus optional service charges and cover fees. Closed
          historical bills keep their original totals.
        </p>

        <div className="catalog-filters" style={{ marginBottom: 16 }}>
          <button
            type="button"
            disabled={busy}
            aria-pressed={settings.taxMode === 'tax_free'}
            onClick={() => void applyQuickPreset('tax_free', 0, true)}
          >
            1-Click Tax-Free (0% · No Fees)
          </button>
          <button
            type="button"
            disabled={busy}
            aria-pressed={settings.taxMode === 'exclusive' && settings.taxRatePct === 10}
            onClick={() => void applyQuickPreset('exclusive', 10)}
          >
            +10% {taxLabel.trim() || 'KDV'} (Added)
          </button>
          <button
            type="button"
            disabled={busy}
            aria-pressed={settings.taxMode === 'inclusive' && settings.taxRatePct === 10}
            onClick={() => void applyQuickPreset('inclusive', 10)}
          >
            10% {taxLabel.trim() || 'KDV'} (Included in prices)
          </button>
          <button
            type="button"
            disabled={busy}
            aria-pressed={settings.taxMode === 'exclusive' && settings.taxRatePct === 20}
            onClick={() => void applyQuickPreset('exclusive', 20)}
          >
            +20% {taxLabel.trim() || 'KDV'} (Added)
          </button>
        </div>

        <form className="form-grid" onSubmit={e => void handleSubmit(e)}>
          <label>
            Tax mode
            <select value={taxMode} onChange={e => setTaxMode(e.target.value as TaxMode)}>
              <option value="tax_free">Tax-Free (0% — No tax charged)</option>
              <option value="exclusive">Add Tax on Top of Menu Prices (+%)</option>
              <option value="inclusive">Tax Included Inside Menu Prices</option>
            </select>
          </label>

          <label>
            Tax name (e.g. KDV, VAT, GST)
            <input
              value={taxLabel}
              maxLength={32}
              placeholder="KDV"
              onChange={e => setTaxLabel(e.target.value)}
            />
          </label>

          <label>
            Tax rate (%)
            <input
              type="number"
              step="0.01"
              min="0"
              max="100"
              disabled={taxMode === 'tax_free'}
              value={taxMode === 'tax_free' ? '0' : taxRate}
              onChange={e => setTaxRate(e.target.value)}
            />
          </label>

          <label>
            Service charge label
            <input
              value={serviceLabel}
              maxLength={32}
              placeholder="Service charge"
              onChange={e => setServiceLabel(e.target.value)}
            />
          </label>

          <label>
            Service charge (%)
            <input
              type="number"
              step="0.01"
              min="0"
              max="50"
              value={servicePct}
              onChange={e => setServicePct(e.target.value)}
            />
          </label>

          <label>
            Table / cover fee per bill (TRY)
            <input
              type="number"
              step="0.01"
              min="0"
              max="10000"
              value={coverTry}
              onChange={e => setCoverTry(e.target.value)}
            />
          </label>

          <label style={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'center', gap: 10 }}>
            <input
              type="checkbox"
              checked={applyToOpen}
              onChange={e => setApplyToOpen(e.target.checked)}
              style={{ width: 'auto' }}
            />
            <span>Update currently open unpaid table bills immediately (tables with manual overrides keep their custom setting)</span>
          </label>

          <div>
            <button type="submit" disabled={busy}>
              {busy ? 'Saving...' : 'Save Tax & Billing Settings'}
            </button>
          </div>
        </form>
      </article>

      <article className="panel-card">
        <p className="eyebrow">LIVE BILL PREVIEW</p>
        <h2>Sample order ({money(sampleSub)} items subtotal)</h2>
        <ul className="line-list" style={{ maxWidth: 520 }}>
          <li className="line-row">
            <span>Dishes &amp; Craft subtotal</span>
            <strong>{money(sampleSub)}</strong>
          </li>
          <li className="line-row">
            <span>
              {taxMode === 'tax_free' || parsedRate <= 0
                ? 'Tax (Tax-Free · 0%)'
                : taxMode === 'exclusive'
                  ? `+ ${taxLabel.trim() || 'KDV'} (${parsedRate}%)`
                  : `Includes ${taxLabel.trim() || 'KDV'} (${parsedRate}%)`}
            </span>
            <strong>{money(sampleTax)}</strong>
          </li>
          {sampleService > 0 && (
            <li className="line-row">
              <span>
                + {serviceLabel.trim() || 'Service charge'} ({parsedSvc}%)
              </span>
              <strong>{money(sampleService)}</strong>
            </li>
          )}
          {parsedCoverMinor > 0 && (
            <li className="line-row">
              <span>+ Table / cover fee</span>
              <strong>{money(parsedCoverMinor)}</strong>
            </li>
          )}
          <li className="line-row">
            <strong>Final guest total</strong>
            <strong>{money(sampleTotal)}</strong>
          </li>
        </ul>
      </article>

      <article className="panel-card">
        <p className="eyebrow">PER-TABLE TAX EXEMPTION &amp; DISCOUNT</p>
        <h2>Currently open dining sessions ({openSessions.length})</h2>
        {openSessions.length === 0 ? (
          <p className="muted small">
            No tables currently have an open dining session. When guests place an order, you can also exempt an
            individual table to Tax-Free or apply a discount right here or from Cashier.
          </p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Session</th>
                  <th>Table</th>
                  <th>Subtotal</th>
                  <th>Tax / Fees</th>
                  <th>Discount</th>
                  <th>Total Due</th>
                  <th>Controls</th>
                </tr>
              </thead>
              <tbody>
                {openSessions.map(s => {
                  const locked = Boolean(s.paymentConfirmedAt);
                  const isTaxFree = s.billing.taxMode === 'tax_free' || s.billing.taxRatePct <= 0;
                  const discVal =
                    discounts[s.sessionId] ??
                    (s.billing.discountMinor > 0 ? (s.billing.discountMinor / 100).toFixed(2).replace(/\.00$/, '') : '');
                  return (
                    <tr key={s.sessionId}>
                      <td>
                        #{s.sessionId}
                        <div className="muted small">{formatDateTime(s.openedAt)}</div>
                      </td>
                      <td>
                        <strong>{s.tableLabel}</strong>
                        {s.billing.billingOverride && (
                          <div>
                            <span className="badge yellow">Custom override</span>
                          </div>
                        )}
                      </td>
                      <td>{money(s.billing.subtotalMinor)}</td>
                      <td>
                        {isTaxFree ? (
                          <span className="badge green">Tax-Free</span>
                        ) : (
                          <span>
                            {s.billing.taxMode === 'inclusive' ? 'Incl. ' : '+ '}
                            {s.billing.taxLabel} ({s.billing.taxRatePct}%): {money(s.billing.taxMinor)}
                          </span>
                        )}
                        {s.billing.serviceMinor > 0 && (
                          <div className="muted small">
                            + {s.billing.serviceLabel}: {money(s.billing.serviceMinor)}
                          </div>
                        )}
                        {s.billing.coverFeeMinor > 0 && (
                          <div className="muted small">+ Cover: {money(s.billing.coverFeeMinor)}</div>
                        )}
                      </td>
                      <td>{s.billing.discountMinor > 0 ? `-${money(s.billing.discountMinor)}` : '—'}</td>
                      <td>
                        <strong>{money(s.totalMinor)}</strong>
                      </td>
                      <td>
                        {locked ? (
                          <span className="muted small">Payment confirmed</span>
                        ) : (
                          <div className="inline-actions">
                            {isTaxFree ? (
                              <button
                                type="button"
                                className="ghost-btn"
                                disabled={busy}
                                onClick={() =>
                                  void patchSessionBilling(
                                    s.sessionId,
                                    s.tableLabel,
                                    {
                                      taxMode: settings.taxMode === 'tax_free' ? 'exclusive' : settings.taxMode,
                                      taxRatePct: settings.taxRatePct > 0 ? settings.taxRatePct : 10
                                    },
                                    'Enabled tax on this session.'
                                  )
                                }
                              >
                                Add Tax
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="ghost-btn"
                                disabled={busy}
                                onClick={() =>
                                  void patchSessionBilling(
                                    s.sessionId,
                                    s.tableLabel,
                                    { taxMode: 'tax_free' },
                                    'Marked session Tax-Free.'
                                  )
                                }
                              >
                                Make Tax-Free
                              </button>
                            )}
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              placeholder="Discount TRY"
                              style={{ width: 115 }}
                              value={discVal}
                              onChange={e => setDiscounts(prev => ({ ...prev, [s.sessionId]: e.target.value }))}
                            />
                            <button
                              type="button"
                              className="ghost-btn"
                              disabled={busy}
                              onClick={() => {
                                const minor = Math.max(0, Math.round((Number(discVal) || 0) * 100));
                                void patchSessionBilling(
                                  s.sessionId,
                                  s.tableLabel,
                                  { discountMinor: minor },
                                  minor > 0 ? `Applied ${money(minor)} discount.` : 'Removed discount.'
                                );
                              }}
                            >
                              Apply Discount
                            </button>
                            {s.billing.billingOverride && (
                              <button
                                type="button"
                                className="ghost-btn"
                                disabled={busy}
                                onClick={() => {
                                  setDiscounts(prev => ({ ...prev, [s.sessionId]: '' }));
                                  void patchSessionBilling(
                                    s.sessionId,
                                    s.tableLabel,
                                    { resetToDefault: true },
                                    'Reset to restaurant default billing.'
                                  );
                                }}
                              >
                                Reset
                              </button>
                            )}
                          </div>
                        )}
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
