import { Fragment, useState } from 'react';
import { apiFetch } from '../../shared/api';
import { downloadCsv, money, toLocalYmd } from '../../shared/format';
import type { PayrollMember, PayrollSummary, PayType, StaffDepartment } from '../../shared/types';
import { DateRangeFilterBar } from '../staff/DateRangeFilterBar';
import type { DateFilterPreset } from '../../shared/format';

type Props = {
  token: string;
  payroll: PayrollSummary;
  loading?: boolean;
  includeOpenShifts: boolean;
  onToggleOpenShifts: (next: boolean) => void;
  preset: DateFilterPreset;
  selectedDay: string;
  fromDate: string;
  toDate: string;
  periodLabel: string;
  onPresetChange: (p: DateFilterPreset) => void;
  onSelectedDayChange: (v: string) => void;
  onFromChange: (v: string) => void;
  onToChange: (v: string) => void;
  onSaved: (msg: string) => Promise<void> | void;
  onError: (msg: string) => void;
};

const JOB_TITLE_PRESETS: Record<StaffDepartment, string[]> = {
  kitchen: ['Head Chef', 'Assistant Chef', 'Line Cook', 'Pastry Chef'],
  service: ['Waiter', 'Head Waiter', 'Cashier', 'Host'],
  management: ['Admin Manager', 'Administration Director', 'Operations Manager']
};

export function PayrollPanel({
  token,
  payroll,
  loading,
  includeOpenShifts,
  onToggleOpenShifts,
  preset,
  selectedDay,
  fromDate,
  toDate,
  periodLabel,
  onPresetChange,
  onSelectedDayChange,
  onFromChange,
  onToChange,
  onSaved,
  onError
}: Props) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [dept, setDept] = useState<StaffDepartment>('kitchen');
  const [jobTitle, setJobTitle] = useState('');
  const [payType, setPayType] = useState<PayType>('hourly');
  const [monthlyTry, setMonthlyTry] = useState('0');
  const [hourlyTry, setHourlyTry] = useState('0');
  const [bonusTry, setBonusTry] = useState('0');
  const [saving, setSaving] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  async function revokeSession(memberId: string, username: string) {
    setRevokingId(memberId);
    try {
      await apiFetch<void>(`/api/administration/staff/${encodeURIComponent(memberId)}/revoke`, {
        method: 'POST',
        token
      });
      await onSaved(`Revoked active sessions for @${username}.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not revoke staff session.');
    } finally {
      setRevokingId(null);
    }
  }

  function startEdit(member: PayrollMember) {
    setEditingId(member.id);
    setDept(member.department);
    setJobTitle(member.jobTitle);
    setPayType(member.payType);
    setMonthlyTry((member.monthlySalaryMinor / 100).toFixed(2));
    setHourlyTry((member.hourlyRateMinor / 100).toFixed(2));
    setBonusTry((member.bonusMinor / 100).toFixed(2));
  }

  async function saveCompensation(memberId: string, name: string) {
    const mNum = Number(monthlyTry);
    const hNum = Number(hourlyTry);
    const bNum = Number(bonusTry);
    if (!Number.isFinite(mNum) || mNum < 0 || !Number.isFinite(hNum) || hNum < 0 || !Number.isFinite(bNum) || bNum < 0) {
      onError('Enter valid non-negative salary, hourly rate, and bonus amounts.');
      return;
    }
    setSaving(true);
    try {
      await apiFetch(`/api/administration/staff/${encodeURIComponent(memberId)}/compensation`, {
        method: 'PATCH',
        token,
        body: {
          department: dept,
          jobTitle: jobTitle.trim(),
          payType,
          monthlySalaryMinor: Math.round(mNum * 100),
          hourlyRateMinor: Math.round(hNum * 100),
          bonusMinor: Math.round(bNum * 100)
        }
      });
      setEditingId(null);
      await onSaved(`Updated compensation & bonus for ${name}.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not update staff compensation.');
    } finally {
      setSaving(false);
    }
  }

  function exportCsv() {
    const rows = payroll.sections.flatMap(sec =>
      sec.members.map(m => [
        sec.label,
        m.name,
        m.username,
        m.jobTitle,
        m.payType === 'monthly' ? 'Monthly' : 'Hourly (QR Timer)',
        m.shiftCount,
        m.hoursWorked.toFixed(2),
        (m.monthlySalaryMinor / 100).toFixed(2),
        (m.hourlyRateMinor / 100).toFixed(2),
        (m.basePayMinor / 100).toFixed(2),
        (m.bonusAppliedMinor / 100).toFixed(2),
        (m.totalPayMinor / 100).toFixed(2),
        m.isClockedIn ? 'Yes' : 'No'
      ])
    );
    downloadCsv(
      `dinecraft-payroll-${toLocalYmd()}.csv`,
      [
        'Section',
        'Name',
        'Username',
        'Job Title',
        'Pay Type',
        'QR Shifts',
        'Hours Worked',
        'Monthly Salary (TRY)',
        'Hourly Rate (TRY/hr)',
        'Base Pay Earned (TRY)',
        'Bonus Applied (TRY)',
        'Total Pay (TRY)',
        'Currently Clocked In'
      ],
      rows
    );
  }

  const totalMembers = payroll.sections.reduce((s, sec) => s + sec.staffCount, 0);

  return (
    <div className="stack">
      <DateRangeFilterBar
        preset={preset}
        selectedDay={selectedDay}
        fromDate={fromDate}
        toDate={toDate}
        onPresetChange={onPresetChange}
        onSelectedDayChange={onSelectedDayChange}
        onFromChange={onFromChange}
        onToChange={onToChange}
        totalCount={totalMembers}
        filteredCount={totalMembers}
        itemLabel="staff"
        summary={`Period: ${periodLabel} (${payroll.periodDays}d)${loading ? ' · Updating...' : ''} · QR Hours: ${payroll.totalQrHours.toFixed(2)}h · Total Payroll: ${money(payroll.totalPayrollMinor)}`}
      />

      <div className="kpi-row">
        <article className="kpi-card">
          <p className="eyebrow">TOTAL PAYROLL</p>
          <strong>{money(payroll.totalPayrollMinor)}</strong>
          <div className="muted small">Feeds directly into Profit &amp; Loss</div>
        </article>
        <article className="kpi-card">
          <p className="eyebrow">MONTHLY SALARIES</p>
          <strong>{money(payroll.monthlySalariesMinor)}</strong>
          <div className="muted small">Scaled for {payroll.periodDays}-day period</div>
        </article>
        <article className="kpi-card">
          <p className="eyebrow">HOURLY WAGES (QR TIMER)</p>
          <strong>{money(payroll.hourlyWagesMinor)}</strong>
          <div className="muted small">{payroll.totalQrHours.toFixed(2)} hrs logged via Staff QR</div>
        </article>
        <article className="kpi-card">
          <p className="eyebrow">TOTAL BONUSES</p>
          <strong>{money(payroll.bonusesMinor)}</strong>
          <div className="muted small">Editable per staff member</div>
        </article>
        <article className="kpi-card">
          <p className="eyebrow">ON SHIFT RIGHT NOW</p>
          <strong>{payroll.clockedInCount}</strong>
          <div className="muted small">
            {payroll.liveOpenShiftWagesMinor > 0
              ? `Live timer: ${money(payroll.liveOpenShiftWagesMinor)}`
              : 'No active hourly timers'}
          </div>
        </article>
      </div>

      <article className="panel-card">
        <div className="catalog-head">
          <div>
            <p className="eyebrow">QR ATTENDANCE TIMER LINK</p>
            <h2>Hourly wages &amp; monthly payroll controls</h2>
          </div>
          <div className="form-inline" style={{ gap: 10 }}>
            <label className="check-pill">
              <input
                type="checkbox"
                checked={includeOpenShifts}
                onChange={e => onToggleOpenShifts(e.target.checked)}
              />
              <span>Include live open QR shifts</span>
            </label>
            <button type="button" className="ghost-btn" onClick={exportCsv}>
              Export Payroll CSV
            </button>
          </div>
        </div>
        <p className="muted small" style={{ marginTop: 6 }}>
          Hourly staff pay multiplies exact shift duration recorded by the <strong>Staff Attendance QR</strong> clock-in / clock-out timer by each person&apos;s hourly rate, plus their bonus. Monthly staff receive fixed base salary plus bonus.
        </p>
      </article>

      {payroll.sections.map(section => (
        <article key={section.key} className="panel-card">
          <div className="catalog-head">
            <div>
              <p className="eyebrow">{section.subtitle.toUpperCase()}</p>
              <h2>
                {section.label} ({section.staffCount})
              </h2>
            </div>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
              <span className="badge neutral">{section.hoursWorked.toFixed(2)}h QR</span>
              <span className="badge neutral">Bonus: {money(section.bonusesMinor)}</span>
              <span className="badge green">Subtotal: {money(section.totalPayMinor)}</span>
            </div>
          </div>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Staff Member</th>
                  <th>Pay Type</th>
                  <th>QR Shifts / Hours</th>
                  <th>Rate</th>
                  <th>Base Earned</th>
                  <th>Bonus</th>
                  <th>Total Pay</th>
                  <th>Edit</th>
                </tr>
              </thead>
              <tbody>
                {section.members.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="muted">
                      No staff assigned to this section yet. Move a staff member here using Edit.
                    </td>
                  </tr>
                ) : (
                  section.members.map(m => {
                    const isEditing = editingId === m.id;
                    return (
                      <Fragment key={m.id}>
                        <tr>
                          <td>
                            <strong>{m.name}</strong>
                            <div className="muted small">
                              {m.jobTitle} · <code>@{m.username}</code>
                              {!m.active && ' · Inactive'}
                            </div>
                          </td>
                          <td>
                            <span className={`badge ${m.payType === 'monthly' ? 'neutral' : 'yellow'}`}>
                              {m.payType === 'monthly' ? 'Monthly' : 'Hourly · QR'}
                            </span>
                          </td>
                          <td>
                            <strong>{m.hoursWorked.toFixed(2)}h</strong> ({m.shiftCount})
                            {m.isClockedIn && (
                              <div className="small" style={{ color: '#4ade80', fontWeight: 600 }}>
                                ● On shift ({m.openHours.toFixed(2)}h open)
                              </div>
                            )}
                          </td>
                          <td>
                            {m.payType === 'monthly'
                              ? `${money(m.monthlySalaryMinor)}/mo`
                              : `${money(m.hourlyRateMinor)}/hr`}
                          </td>
                          <td>{money(m.basePayMinor)}</td>
                          <td>{money(m.bonusAppliedMinor)}</td>
                          <td>
                            <strong>{money(m.totalPayMinor)}</strong>
                          </td>
                          <td>
                            <div className="inline-actions">
                              <button
                                type="button"
                                className="ghost-btn"
                                onClick={() => (isEditing ? setEditingId(null) : startEdit(m))}
                              >
                                {isEditing ? 'Close' : 'Edit'}
                              </button>
                              <button
                                type="button"
                                className="ghost-btn"
                                title="Immediately sign out this user on all active devices"
                                disabled={saving || revokingId === m.id}
                                onClick={() => void revokeSession(m.id, m.username)}
                              >
                                {revokingId === m.id ? 'Revoking...' : 'Revoke session'}
                              </button>
                            </div>
                          </td>
                        </tr>
                        {isEditing && (
                          <tr key={`${m.id}-edit`}>
                            <td colSpan={8} style={{ background: 'rgba(212, 175, 99, 0.06)', padding: 14 }}>
                              <div className="form-grid" style={{ gap: 10 }}>
                                <label>
                                  Section / Department
                                  <select
                                    value={dept}
                                    onChange={e => setDept(e.target.value as StaffDepartment)}
                                  >
                                    <option value="kitchen">Kitchen Team (Chef &amp; Assistant Chef)</option>
                                    <option value="service">Service Team (Waiters &amp; Cashier)</option>
                                    <option value="management">Management (Admin &amp; Administration)</option>
                                  </select>
                                </label>
                                <label>
                                  Job Title
                                  <input
                                    list={`titles-${m.id}`}
                                    value={jobTitle}
                                    maxLength={60}
                                    placeholder="e.g. Head Chef"
                                    onChange={e => setJobTitle(e.target.value)}
                                  />
                                  <datalist id={`titles-${m.id}`}>
                                    {JOB_TITLE_PRESETS[dept].map(t => (
                                      <option key={t} value={t} />
                                    ))}
                                  </datalist>
                                </label>
                                <label>
                                  Pay Type
                                  <select
                                    value={payType}
                                    onChange={e => setPayType(e.target.value as PayType)}
                                  >
                                    <option value="monthly">Monthly Salary + Bonus</option>
                                    <option value="hourly">Hourly (QR Timer) + Bonus</option>
                                  </select>
                                </label>
                                <label>
                                  Monthly Salary (TRY/mo)
                                  <input
                                    type="number"
                                    min="0"
                                    step="any"
                                    value={monthlyTry}
                                    onChange={e => setMonthlyTry(e.target.value)}
                                  />
                                </label>
                                <label>
                                  Hourly Pay (TRY/hr)
                                  <input
                                    type="number"
                                    min="0"
                                    step="any"
                                    value={hourlyTry}
                                    onChange={e => setHourlyTry(e.target.value)}
                                  />
                                </label>
                                <label>
                                  Bonus (TRY)
                                  <input
                                    type="number"
                                    min="0"
                                    step="any"
                                    value={bonusTry}
                                    onChange={e => setBonusTry(e.target.value)}
                                  />
                                </label>
                              </div>
                              <div className="form-inline" style={{ marginTop: 10, gap: 10 }}>
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() => void saveCompensation(m.id, m.name)}
                                >
                                  {saving ? 'Saving...' : 'Save Salary & Bonus'}
                                </button>
                                <button
                                  type="button"
                                  className="ghost-btn"
                                  onClick={() => setEditingId(null)}
                                >
                                  Cancel
                                </button>
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </article>
      ))}
    </div>
  );
}
