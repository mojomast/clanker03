import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import type { Session, Decision } from '../types';
import { getSession } from '../api/client';
import { Timeline } from '../components/Timeline';
import { StateInspector } from '../components/StateInspector';
import { EventDetail } from '../components/EventDetail';

export function SessionPage() {
  const { id } = useParams<{ id: string }>();
  const [session, setSession] = useState<Session | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<Decision | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activePanel, setActivePanel] = useState<'timeline' | 'state'>('timeline');

  useEffect(() => {
    if (id) {
      loadSession(id);
    }
  }, [id]);

  async function loadSession(sessionId: string) {
    try {
      setLoading(true);
      setError(null);
      const data = await getSession(sessionId);
      setSession(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load session');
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
    return (
      <div style={styles.loading}>
        Loading session...
      </div>
    );
  }

  if (error) {
    return (
      <div style={styles.error}>
        <p>Error: {error}</p>
        <Link to="/">Back to sessions</Link>
      </div>
    );
  }

  if (!session) {
    return (
      <div style={styles.error}>
        <p>Session not found</p>
        <Link to="/">Back to sessions</Link>
      </div>
    );
  }

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <div style={styles.headerLeft}>
          <Link to="/" style={styles.backLink}>
            {'\u2190'} Sessions
          </Link>
          <div style={styles.sessionInfo}>
            <h2 style={styles.sessionTitle}>
              <span
                style={{
                  ...styles.statusDot,
                  backgroundColor: getStatusColor(session.status),
                }}
              />
              {session.agent_name}
            </h2>
            <div style={styles.sessionMeta}>
              <span>{session.framework}</span>
              <span style={styles.separator}>|</span>
              <span>{formatDuration(session.total_duration_ms)}</span>
              <span style={styles.separator}>|</span>
              <span>{session.total_decisions} turns</span>
              <span style={styles.separator}>|</span>
              <span>{session.total_tokens.toLocaleString()} tokens</span>
            </div>
          </div>
        </div>
        <div style={styles.headerRight}>
          <span style={styles.sessionId}>{session.id}</span>
        </div>
      </div>

      <div style={styles.main}>
        <div style={styles.leftPanel}>
          <div style={styles.panelTabs}>
            <button
              style={{
                ...styles.panelTab,
                borderBottom: activePanel === 'timeline' ? '2px solid #3b82f6' : '2px solid transparent',
                color: activePanel === 'timeline' ? '#3b82f6' : '#6b7280',
              }}
              onClick={() => setActivePanel('timeline')}
            >
              Timeline
            </button>
            <button
              style={{
                ...styles.panelTab,
                borderBottom: activePanel === 'state' ? '2px solid #3b82f6' : '2px solid transparent',
                color: activePanel === 'state' ? '#3b82f6' : '#6b7280',
              }}
              onClick={() => setActivePanel('state')}
            >
              State
            </button>
          </div>
          <div style={styles.panelContent}>
            {activePanel === 'timeline' ? (
              <Timeline
                sessionId={session.id}
                selectedEventId={selectedEvent?.id}
                onEventSelect={setSelectedEvent}
              />
            ) : (
              <StateInspector state={session.metadata} />
            )}
          </div>
        </div>

        <div style={styles.rightPanel}>
          <EventDetail event={selectedEvent} />
        </div>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    height: 'calc(100vh - 120px)',
    display: 'flex',
    flexDirection: 'column',
  },
  loading: {
    padding: '3rem',
    textAlign: 'center',
    color: '#6b7280',
  },
  error: {
    padding: '3rem',
    textAlign: 'center',
    color: '#6b7280',
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: '1rem',
    padding: '1rem',
    backgroundColor: 'white',
    borderRadius: '0.5rem',
    border: '1px solid #e5e7eb',
  },
  headerLeft: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: '1rem',
  },
  headerRight: {
    textAlign: 'right',
  },
  backLink: {
    fontSize: '0.875rem',
    color: '#6b7280',
    textDecoration: 'none',
    padding: '0.25rem 0.5rem',
    borderRadius: '0.25rem',
  },
  sessionInfo: {},
  sessionTitle: {
    margin: 0,
    fontSize: '1.25rem',
    fontWeight: 600,
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
  },
  statusDot: {
    width: '0.5rem',
    height: '0.5rem',
    borderRadius: '50%',
  },
  sessionMeta: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
    fontSize: '0.875rem',
    color: '#6b7280',
    marginTop: '0.25rem',
  },
  separator: {
    color: '#d1d5db',
  },
  sessionId: {
    fontFamily: 'ui-monospace, monospace',
    fontSize: '0.75rem',
    color: '#9ca3af',
  },
  main: {
    display: 'flex',
    gap: '1rem',
    flex: 1,
    minHeight: 0,
  },
  leftPanel: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    backgroundColor: 'white',
    borderRadius: '0.5rem',
    border: '1px solid #e5e7eb',
    overflow: 'hidden',
  },
  rightPanel: {
    width: '400px',
    flexShrink: 0,
  },
  panelTabs: {
    display: 'flex',
    borderBottom: '1px solid #e5e7eb',
    backgroundColor: '#f9fafb',
  },
  panelTab: {
    padding: '0.75rem 1rem',
    fontSize: '0.875rem',
    fontWeight: 500,
    background: 'none',
    border: 'none',
    cursor: 'pointer',
    transition: 'color 0.15s, border-color 0.15s',
  },
  panelContent: {
    flex: 1,
    overflow: 'auto',
  },
};
