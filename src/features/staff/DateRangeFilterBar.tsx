import { formatDate, shiftLocalYmd, toLocalYmd } from '../../shared/format';
import type { DateFilterPreset } from '../../shared/format';

type Props = {
  preset: DateFilterPreset;
  fromDate: string;
  toDate: string;
  onPresetChange: (preset: DateFilterPreset) => void;
  onFromChange: (value: string) => void;
  onToChange: (value: string) => void;
  selectedDay?: string;
  onSelectedDayChange?: (value: string) => void;
  totalCount?: number;
  filteredCount?: number;
  itemLabel?: string;
  summary?: string;
};

const QUICK_PRESETS: { value: DateFilterPreset; label: string }[] = [
  { value: 'all', label: 'All Time' },
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: 'week', label: 'This Week' },
  { value: 'month', label: 'This Month' }
];

export function DateRangeFilterBar({
  preset,
  fromDate,
  toDate,
  onPresetChange,
  onFromChange,
  onToChange,
  selectedDay,
  onSelectedDayChange,
  totalCount,
  filteredCount,
  itemLabel,
  summary
}: Props) {
  const activeDay = selectedDay || (preset === 'day' ? fromDate : toLocalYmd());
  const todayYmd = toLocalYmd();
  const isRangeOpen = preset === 'custom';

  const pickDay = (ymd: string) => {
    if (!ymd) return;
    if (onSelectedDayChange) {
      onSelectedDayChange(ymd);
    } else {
      onFromChange(ymd);
      onToChange(ymd);
    }
    onPresetChange('day');
  };

  const countText =
    typeof filteredCount === 'number' && typeof totalCount === 'number' && itemLabel
      ? `Showing ${filteredCount} of ${totalCount} ${itemLabel}`
      : '';

  return (
    <div className="date-filter-bar easy-date-bar">
      <div className="date-filter-controls">
        <div className="filters-scroll" role="group" aria-label={`Quick date filter${itemLabel ? ` for ${itemLabel}` : ''}`} style={{ marginBottom: 0 }}>
          {QUICK_PRESETS.map(opt => (
            <button
              key={opt.value}
              type="button"
              aria-pressed={preset === opt.value}
              onClick={() => onPresetChange(opt.value)}
            >
              {opt.label}
            </button>
          ))}
          <button
            type="button"
            aria-pressed={isRangeOpen}
            onClick={() => onPresetChange(isRangeOpen ? 'all' : 'custom')}
          >
            {isRangeOpen ? 'Hide Range' : 'Date Range'}
          </button>
        </div>

        <div className="day-stepper" role="group" aria-label="Jump by single day">
          <button
            type="button"
            className="ghost-btn stepper-arrow"
            aria-label="Previous day"
            onClick={() => pickDay(shiftLocalYmd(activeDay, -1))}
          >
            ‹
          </button>
          <label className={`day-picker-pill ${preset === 'day' ? 'active' : ''}`} title="Pick any day">
            <span>{preset === 'day' ? formatDate(activeDay) : 'Pick Day'}</span>
            <input
              type="date"
              aria-label="Select specific day"
              value={activeDay}
              onChange={e => pickDay(e.target.value)}
            />
          </label>
          <button
            type="button"
            className="ghost-btn stepper-arrow"
            aria-label="Next day"
            disabled={preset === 'day' && activeDay >= todayYmd}
            onClick={() => pickDay(shiftLocalYmd(activeDay, 1))}
          >
            ›
          </button>
        </div>
      </div>

      {isRangeOpen && (
        <div className="date-filter-range">
          <label className="range-field">
            <span className="muted small">From</span>
            <input
              type="date"
              aria-label="From date"
              value={fromDate}
              onChange={e => onFromChange(e.target.value)}
            />
          </label>
          <label className="range-field">
            <span className="muted small">To</span>
            <input
              type="date"
              aria-label="To date"
              value={toDate}
              onChange={e => onToChange(e.target.value)}
            />
          </label>
          {(fromDate || toDate) && (
            <button
              type="button"
              className="ghost-btn"
              onClick={() => {
                onFromChange('');
                onToChange('');
              }}
            >
              Clear dates
            </button>
          )}
        </div>
      )}

      {(countText || summary) && (
        <p className="date-filter-meta muted small">
          {countText}
          {countText && summary ? ' · ' : ''}
          {summary ?? ''}
        </p>
      )}
    </div>
  );
}
