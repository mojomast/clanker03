import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import type { Session } from '../types';
import { getSessions } from '../api/client';

interface SessionListProps {
  onSessionSelect?: (session: Session) => void;
}

export function SessionList({ onSessionSelect }: SessionListProps) {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Session['status'] | 'all'>('all');

  useEffect(() => {
    loadSessions();
  }, [filter]);

  async function loadSessions() {
    try {
      setLoading(true);
      setError(null);
      const data = await getSessions({
        status: filter === 'all' ? undefined : filter,
      });
      setSessions(data.sessions);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load sessions');
    } finally {
      setLoading(false);
    }
  }

  function formatDuration(ms?: number): string {
    if (!ms) return '--:--';
    const seconds = Math.floor(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }

  function formatTime(isoString: string): string {
    const date = new Date(isoString);
    return date.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
  }

  function formatDate(isoString: string): string {
    const date = new Date(isoString);
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);

    if (date.toDateString() === today.toDateString()) {
      return 'TODAY';
    } else if (date.toDateString() === yesterday.toDateString()) {
      return 'YESTERDAY';
    }
    return date.toLocaleDateString('en-US', {
      month: 'long',
      day: 'numeric',
    });
  }

  function groupByDate(sessionList: Session[]): Map<string, Session[]> {
    const groups = new Map<string, Session[]>();
    sessionList.forEach(session => {
      const dateKey = formatDate(session.started_at);
      if (!groups.has(dateKey)) {
        groups.set(dateKey, []);
      }
      groups.get(dateKey)!.push(session);
    });
    return groups;
  }

  function getStatusIcon(status: Session['status']): string {
    switch (status) {
      case 'recording':
        return '\u25cf';
      case 'completed':
        return '\u2713';
      case 'error':
        return '\u26a0';
      default:
        return '\u25cb';
    }
  }

  function getStatusColor(status: Session['status']): string {
    switch (status) {
      case 'recording':
        return '#22c55e';
      case 'completed':
        return '#3b82f6';
      case 'error':
        return '#ef4444';
      default:
        return '#6b7280';
    }
  }

  if (loading) {
    return <div style={styles.loading}>Loading sessions...</div>;
  }

  if (error) {
    return (
      <div style={styles.error}>
        <p>Error: {error}</p>
        <button onClick={loadSessions} style={styles.retryButton}>Retry</button>
      </div>
    );
  }

  const grouped = groupByDate(sessions);

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <h2 style={styles.title}>Sessions</h2>
        <div style={styles.actions}>
          <select
            value={filter}
            onChange={(e) => setFilter(e.target.value as Session['status'] | 'all')}
            style={styles.filter}
          >
            <option value="all">All Status</option>
            <option value="recording">Recording</option>
            <option value="completed">Completed</option>
            <option value="error">Error</option>
          </select>
          <button style={styles.newButton}>New Recording</button>
        </div>
      </div>

      <div style={styles.divider} />

      {sessions.length === 0 ? (
        <div style={styles.empty}>No sessions found</div>
      ) : (
        Array.from(grouped.entries()).map(([date, dateSessions]) => (
          <div key={date} style={styles.group}>
            {date !== 'TODAY' && <div style={styles.dateHeader}>{date}</div>}
            {dateSessions.map((session) => (
              <Link
                key={session.id}
                to={`/sessions/${session.id}`}
                style={styles.sessionItem}
                onClick={() => onSessionSelect?.(session)}
              >
                <div style={styles.sessionMain}>
                  <span
                    style={{
                      ...styles.statusIcon,
                      color: getStatusColor(session.status),
                    }}
                  >
                    {getStatusIcon(session.status)}
                  </span>
                  <span style={styles.agentName}>{session.agent_name}</span>
                  {session.status === 'recording' && (
                    <span style={styles.recordingBadge}>RECORDING</span>
                  )}
                  {session.status === 'error' && (
                    <span style={styles.errorBadge}>ERROR</span>
                  )}
                </div>
                <div style={styles.sessionMeta}>
                  <span style={styles.time}>
                    {formatTime(session.started_at)}
                  </span>
                  <span style={styles.separator}>|</span>
                  <span>{formatDuration(session.total_duration_ms)}</span>
                  <span style={styles.separator}>|</span>
                  <span>{session.total_decisions} turns</span>
                </div>
              </Link>
            ))}
          </div>
        ))
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    fontFamily: 'system-ui, -apple-system, sans-serif',
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: '1rem',
  },
  title: {
    margin: 0,
    fontSize: '1.25rem',
    fontWeight: 600,
  },
  actions: {
    display: 'flex',
    gap: '0.5rem',
    alignItems: 'center',
  },
  filter: {
    padding: '0.5rem',
    border: '1px solid #e5e7eb',
    borderRadius: '0.375rem',
    fontSize: '0.875rem',
    cursor: 'pointer',
  },
  newButton: {
    padding: '0.5rem 1rem',
    backgroundColor: '#3b82f6',
    color: 'white',
    border: 'none',
    borderRadius: '0.375rem',
    fontSize: '0.875rem',
    cursor: 'pointer',
    fontWeight: 500,
  },
  divider: {
    height: '1px',
    backgroundColor: '#e5e7eb',
    margin: '1rem 0',
  },
  loading: {
    padding: '2rem',
    textAlign: 'center',
    color: '#6b7280',
  },
  error: {
    padding: '2rem',
    textAlign: 'center',
    color: '#ef4444',
  },
  retryButton: {
    marginTop: '0.5rem',
    padding: '0.5rem 1rem',
    backgroundColor: '#3b82f6',
    color: 'white',
    border: 'none',
    borderRadius: '0.375rem',
    cursor: 'pointer',
  },
  empty: {
    padding: '2rem',
    textAlign: 'center',
    color: '#6b7280',
  },
  group: {
    marginBottom: '1rem',
  },
  dateHeader: {
    fontSize: '0.75rem',
    fontWeight: 600,
    color: '#6b7280',
    marginBottom: '0.5rem',
    letterSpacing: '0.05em',
  },
  sessionItem: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '0.75rem 1rem',
    borderRadius: '0.5rem',
    textDecoration: 'none',
    color: 'inherit',
    cursor: 'pointer',
    transition: 'background-color 0.15s',
    marginBottom: '0.25rem',
  },
  sessionMain: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
  },
  statusIcon: {
    fontSize: '0.875rem',
  },
  agentName: {
    fontWeight: 500,
  },
  recordingBadge: {
    fontSize: '0.625rem',
    fontWeight: 600,
    color: '#22c55e',
    backgroundColor: '#dcfce7',
    padding: '0.125rem 0.375rem',
    borderRadius: '0.25rem',
    letterSpacing: '0.05em',
  },
  errorBadge: {
    fontSize: '0.625rem',
    fontWeight: 600,
    color: '#ef4444',
    backgroundColor: '#fee2e2',
    padding: '0.125rem 0.375rem',
    borderRadius: '0.25rem',
    letterSpacing: '0.05em',
  },
  sessionMeta: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.25rem',
    fontSize: '0.875rem',
    color: '#6b7280',
  },
  time: {
    fontWeight: 500,
  },
  separator: {
    color: '#d1d5db',
  },
};
