import type { DateFilterPreset } from '../../shared/format';

type Props = {
  preset: DateFilterPreset;
  fromDate: string;
  toDate: string;
  onPresetChange: (preset: DateFilterPreset) => void;
  onFromChange: (value: string) => void;
  onToChange: (value: string) => void;
  totalCount: number;
  filteredCount: number;
  itemLabel: string;
  summary?: string;
};

const PRESET_OPTIONS: { value: DateFilterPreset; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'today', label: 'Today' },
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: 'custom', label: 'Custom range' }
];

export function DateRangeFilterBar({
  preset,
  fromDate,
  toDate,
  onPresetChange,
  onFromChange,
  onToChange,
  totalCount,
  filteredCount,
  itemLabel,
  summary
}: Props) {
  const hasCustomDates = Boolean(fromDate || toDate);

  return (
    <div className="date-filter-bar">
      <div className="date-filter-controls">
        <div className="filters-scroll" role="group" aria-label={`Filter ${itemLabel} by date`} style={{ marginBottom: 0 }}>
          {PRESET_OPTIONS.map(opt => (
            <button
              key={opt.value}
              type="button"
              aria-pressed={preset === opt.value}
              onClick={() => onPresetChange(opt.value)}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {preset === 'custom' && (
          <div className="date-filter-range">
            <input
              type="date"
              aria-label="From date"
              value={fromDate}
              onChange={e => onFromChange(e.target.value)}
            />
            <span className="muted small">to</span>
            <input
              type="date"
              aria-label="To date"
              value={toDate}
              onChange={e => onToChange(e.target.value)}
            />
            {hasCustomDates && (
              <button
                type="button"
                className="ghost-btn"
                onClick={() => {
                  onFromChange('');
                  onToChange('');
                }}
              >
                Reset
              </button>
            )}
          </div>
        )}
      </div>

      <p className="date-filter-meta muted small">
        Showing {filteredCount} of {totalCount} {itemLabel}
        {summary ? ` · ${summary}` : ''}
      </p>
    </div>
  );
}
