import { useState, useEffect, useCallback } from 'react';
import type { Decision } from '../types';
import { getSessionEvents } from '../api/client';

interface TimelineProps {
  sessionId: string;
  onEventSelect?: (decision: Decision) => void;
  selectedEventId?: string;
}

export function Timeline({ sessionId, onEventSelect, selectedEventId }: TimelineProps) {
  const [events, setEvents] = useState<Decision[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);

  useEffect(() => {
    loadEvents();
  }, [sessionId]);

  useEffect(() => {
    if (isPlaying) {
      const interval = setInterval(() => {
        setCurrentIndex((prev) => {
          if (prev < events.length - 1) {
            const next = prev + 1;
            onEventSelect?.(events[next]);
            return next;
          }
          setIsPlaying(false);
          return prev;
        });
      }, 1000 / playbackSpeed);
      return () => clearInterval(interval);
    }
  }, [isPlaying, playbackSpeed, events, onEventSelect]);

  async function loadEvents() {
    try {
      setLoading(true);
      setError(null);
      const data = await getSessionEvents(sessionId);
      setEvents(data.events);
      if (data.events.length > 0) {
        setCurrentIndex(0);
        onEventSelect?.(data.events[0]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load events');
    } finally {
      setLoading(false);
    }
  }

  const handlePrevious = useCallback(() => {
    setCurrentIndex((prev) => {
      const next = Math.max(0, prev - 1);
      onEventSelect?.(events[next]);
      return next;
    });
  }, [events, onEventSelect]);

  const handleNext = useCallback(() => {
    setCurrentIndex((prev) => {
      const next = Math.min(events.length - 1, prev + 1);
      onEventSelect?.(events[next]);
      return next;
    });
  }, [events, onEventSelect]);

  const handleFirst = useCallback(() => {
    setCurrentIndex(0);
    if (events.length > 0) {
      onEventSelect?.(events[0]);
    }
  }, [events, onEventSelect]);

  const handleLast = useCallback(() => {
    const last = events.length - 1;
    setCurrentIndex(last);
    if (events.length > 0) {
      onEventSelect?.(events[last]);
    }
  }, [events, onEventSelect]);

  const handleEventClick = useCallback((index: number) => {
    setCurrentIndex(index);
    onEventSelect?.(events[index]);
  }, [events, onEventSelect]);

  function getEventIcon(type: Decision['type']): string {
    switch (type) {
      case 'llm_call':
        return 'LLM';
      case 'tool_call':
        return 'TOOL';
      case 'state_change':
        return 'STATE';
      case 'checkpoint':
        return 'CHECK';
      default:
        return '?';
    }
  }

  function getEventColor(type: Decision['type']): string {
    switch (type) {
      case 'llm_call':
        return '#8b5cf6';
      case 'tool_call':
        return '#f59e0b';
      case 'state_change':
        return '#06b6d4';
      case 'checkpoint':
        return '#6b7280';
      default:
        return '#6b7280';
    }
  }

  function isEventFlagged(decision: Decision): boolean {
    if (decision.type === 'llm_call' && decision.output) {
      const output = decision.output as { confidence?: number; flagged?: boolean };
      return output.flagged === true || (output.confidence !== undefined && output.confidence < 0.8);
    }
    if (decision.type === 'tool_call' && decision.tool_metadata) {
      return false;
    }
    return false;
  }

  function getEventSummary(decision: Decision): string {
    switch (decision.type) {
      case 'llm_call':
        if (decision.input && 'messages' in decision.input) {
          const messages = decision.input.messages as Array<{ role: string; content: string }>;
          const lastMessage = messages[messages.length - 1];
          if (lastMessage) {
            return `${lastMessage.role === 'user' ? 'User' : 'Agent'}: "${lastMessage.content.slice(0, 50)}${lastMessage.content.length > 50 ? '...' : ''}"`;
          }
        }
        if (decision.output && 'content' in decision.output) {
          const content = decision.output.content as string;
          return `Agent: "${content.slice(0, 50)}${content.length > 50 ? '...' : ''}"`;
        }
        return 'LLM Call';
      case 'tool_call':
        return decision.tool_metadata?.tool_name
          ? `[${decision.tool_metadata.tool_name.toUpperCase()}] ${formatToolArgs(decision.input)}`
          : 'Tool Call';
      case 'state_change':
        return 'State updated';
      case 'checkpoint':
        return 'Checkpoint saved';
      default:
        return 'Unknown event';
    }
  }

  function formatToolArgs(input?: Record<string, unknown>): string {
    if (!input || !('args' in input)) return '';
    const args = input.args as Record<string, unknown>;
    const entries = Object.entries(args);
    if (entries.length === 0) return '';
    const [key, value] = entries[0];
    return `${key}: ${JSON.stringify(value)}`;
  }

  if (loading) {
    return <div style={styles.loading}>Loading timeline...</div>;
  }

  if (error) {
    return (
      <div style={styles.error}>
        <p>Error: {error}</p>
        <button onClick={loadEvents} style={styles.retryButton}>Retry</button>
      </div>
    );
  }

  if (events.length === 0) {
    return <div style={styles.empty}>No events found</div>;
  }

  const progress = ((currentIndex + 1) / events.length) * 100;

  return (
    <div style={styles.container}>
      <div style={styles.controls}>
        <div style={styles.playbackButtons}>
          <button style={styles.controlButton} onClick={handleFirst} title="First">
            {'\u23EE'}
          </button>
          <button style={styles.controlButton} onClick={handlePrevious} title="Previous">
            {'\u23EA'}
          </button>
          <button
            style={{ ...styles.controlButton, ...styles.playButton }}
            onClick={() => setIsPlaying(!isPlaying)}
          >
            {isPlaying ? '\u23F8' : '\u25B6'}
          </button>
          <button style={styles.controlButton} onClick={handleNext} title="Next">
            {'\u23E9'}
          </button>
          <button style={styles.controlButton} onClick={handleLast} title="Last">
            {'\u23ED'}
          </button>
        </div>
        <div style={styles.speedControl}>
          <span style={styles.speedLabel}>Speed:</span>
          <select
            value={playbackSpeed}
            onChange={(e) => setPlaybackSpeed(Number(e.target.value))}
            style={styles.speedSelect}
          >
            <option value={0.5}>0.5x</option>
            <option value={1}>1x</option>
            <option value={2}>2x</option>
            <option value={4}>4x</option>
          </select>
        </div>
      </div>

      <div style={styles.progressContainer}>
        <div style={styles.progressBar}>
          <div style={{ ...styles.progressFill, width: `${progress}%` }} />
          <div style={{ ...styles.progressHandle, left: `${progress}%` }} />
        </div>
        <span style={styles.progressText}>
          Turn {currentIndex + 1}/{events.length}
        </span>
      </div>

      <div style={styles.eventList}>
        <div style={styles.eventListHeader}>TURNS</div>
        {events.map((event, index) => {
          const isSelected = selectedEventId === event.id || index === currentIndex;
          const isFlagged = isEventFlagged(event);

          return (
            <div
              key={event.id}
              style={{
                ...styles.eventItem,
                backgroundColor: isSelected ? '#f0f9ff' : 'transparent',
                borderLeft: isSelected ? '3px solid #3b82f6' : '3px solid transparent',
              }}
              onClick={() => handleEventClick(index)}
            >
              <div style={styles.eventHeader}>
                <span style={styles.eventIcon}>
                  {isSelected ? '\u25CF' : '\u25B6'}
                </span>
                <span style={styles.eventNumber}>Turn {event.sequence_number}</span>
                <span
                  style={{
                    ...styles.eventType,
                    backgroundColor: getEventColor(event.type),
                    color: 'white',
                  }}
                >
                  {getEventIcon(event.type)}
                </span>
              </div>
              <div style={styles.eventSummary}>
                {getEventSummary(event)}
                {isFlagged && (
                  <span style={styles.flaggedIndicator}>
                    {' \u26A0'} Low confidence
                  </span>
                )}
              </div>
              {isFlagged && event.output && 'confidence' in event.output && (
                <div style={styles.eventDetail}>
                  <span style={styles.confidenceWarning}>
                    Confidence: {(event.output.confidence as number).toFixed(2)} (unusually low)
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    fontFamily: 'system-ui, -apple-system, sans-serif',
    backgroundColor: 'white',
    borderRadius: '0.5rem',
    border: '1px solid #e5e7eb',
    overflow: 'hidden',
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
  controls: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '0.75rem 1rem',
    borderBottom: '1px solid #e5e7eb',
    backgroundColor: '#f9fafb',
  },
  playbackButtons: {
    display: 'flex',
    gap: '0.25rem',
  },
  controlButton: {
    width: '2rem',
    height: '2rem',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    border: '1px solid #e5e7eb',
    borderRadius: '0.375rem',
    backgroundColor: 'white',
    cursor: 'pointer',
    fontSize: '0.875rem',
  },
  playButton: {
    backgroundColor: '#3b82f6',
    borderColor: '#3b82f6',
    color: 'white',
  },
  speedControl: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
  },
  speedLabel: {
    fontSize: '0.875rem',
    color: '#6b7280',
  },
  speedSelect: {
    padding: '0.25rem 0.5rem',
    border: '1px solid #e5e7eb',
    borderRadius: '0.375rem',
    fontSize: '0.875rem',
  },
  progressContainer: {
    padding: '1rem',
    borderBottom: '1px solid #e5e7eb',
  },
  progressBar: {
    height: '0.5rem',
    backgroundColor: '#e5e7eb',
    borderRadius: '0.25rem',
    position: 'relative',
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#3b82f6',
    borderRadius: '0.25rem',
    transition: 'width 0.15s',
  },
  progressHandle: {
    position: 'absolute',
    top: '50%',
    transform: 'translate(-50%, -50%)',
    width: '1rem',
    height: '1rem',
    backgroundColor: '#3b82f6',
    borderRadius: '50%',
    border: '2px solid white',
    boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
    transition: 'left 0.15s',
  },
  progressText: {
    display: 'block',
    textAlign: 'right',
    fontSize: '0.75rem',
    color: '#6b7280',
    marginTop: '0.5rem',
  },
  eventList: {
    maxHeight: '400px',
    overflowY: 'auto',
  },
  eventListHeader: {
    padding: '0.5rem 1rem',
    fontSize: '0.75rem',
    fontWeight: 600,
    color: '#6b7280',
    letterSpacing: '0.05em',
    borderBottom: '1px solid #e5e7eb',
    backgroundColor: '#f9fafb',
  },
  eventItem: {
    padding: '0.75rem 1rem',
    cursor: 'pointer',
    transition: 'background-color 0.15s',
    borderBottom: '1px solid #f3f4f6',
  },
  eventHeader: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
    marginBottom: '0.25rem',
  },
  eventIcon: {
    fontSize: '0.75rem',
    color: '#9ca3af',
  },
  eventNumber: {
    fontWeight: 500,
    fontSize: '0.875rem',
  },
  eventType: {
    fontSize: '0.625rem',
    fontWeight: 600,
    padding: '0.125rem 0.375rem',
    borderRadius: '0.25rem',
    letterSpacing: '0.05em',
  },
  eventSummary: {
    fontSize: '0.875rem',
    color: '#374151',
    marginLeft: '1rem',
  },
  eventDetail: {
    marginLeft: '1rem',
    marginTop: '0.25rem',
  },
  flaggedIndicator: {
    color: '#ef4444',
    fontWeight: 500,
  },
  confidenceWarning: {
    fontSize: '0.75rem',
    color: '#ef4444',
    backgroundColor: '#fee2e2',
    padding: '0.125rem 0.375rem',
    borderRadius: '0.25rem',
  },
};
