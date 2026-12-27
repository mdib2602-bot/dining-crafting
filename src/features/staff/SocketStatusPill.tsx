export function SocketStatusPill({ connected }: { connected: boolean }) {
  return (
    <span
      role="status"
      title={connected ? 'Real-time updates connected' : 'Reconnecting to server...'}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        padding: '4px 10px',
        borderRadius: 999,
        fontSize: '0.78rem',
        fontWeight: 600,
        letterSpacing: '0.02em',
        border: connected ? '1px solid rgba(52, 211, 153, 0.35)' : '1px solid rgba(251, 191, 36, 0.45)',
        background: connected ? 'rgba(16, 185, 129, 0.14)' : 'rgba(245, 158, 11, 0.16)',
        color: connected ? '#6ee7b7' : '#fcd34d',
        whiteSpace: 'nowrap'
      }}
    >
      <span
        aria-hidden="true"
        style={{
          width: 7,
          height: 7,
          borderRadius: '50%',
          background: connected ? '#34d399' : '#fbbf24',
          boxShadow: connected ? '0 0 8px rgba(52, 211, 153, 0.8)' : 'none'
        }}
      />
      {connected ? 'Live' : 'Reconnecting…'}
    </span>
  );
}
