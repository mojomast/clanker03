import type { Decision } from '../types';

interface EventDetailProps {
  event: Decision | null;
}

export function EventDetail({ event }: EventDetailProps) {
  if (!event) {
    return (
      <div style={styles.empty}>
        <p>Select an event to view details</p>
      </div>
    );
  }

  const isFlagged = checkIfFlagged(event);

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <div style={styles.titleRow}>
          <h3 style={styles.title}>
            Turn {event.sequence_number}: {getEventTitle(event)}
          </h3>
          {isFlagged && (
            <span style={styles.reviewBadge}>
              {'\u26A0'} Review
            </span>
          )}
        </div>
        <div style={styles.meta}>
          <span style={styles.type}>{event.type.replace('_', ' ').toUpperCase()}</span>
          <span style={styles.separator}>|</span>
          <span>{formatTimestamp(event.timestamp)}</span>
        </div>
      </div>

      <div style={styles.divider} />

      {event.input && (
        <div style={styles.section}>
          <h4 style={styles.sectionTitle}>INPUT CONTEXT</h4>
          {event.type === 'llm_call' && 'messages' in event.input && (
            <div>
              {(event.input.messages as Array<{ role: string; content: string }>).map(
                (msg, index) => (
                  <div key={index} style={styles.messageBlock}>
                    <span style={styles.messageRole}>{msg.role}:</span>
                    <p style={styles.messageContent}>"{msg.content}"</p>
                  </div>
                )
              )}
              {'reasoning' in event.input && (
                <div style={styles.reasoningBlock}>
                  <span style={styles.reasoningLabel}>AGENT REASONING:</span>
                  <p style={styles.reasoningText}>
                    "{event.input.reasoning as string}"
                  </p>
                </div>
              )}
            </div>
          )}
          {event.type === 'tool_call' && (
            <div>
              <div style={styles.toolRow}>
                <span style={styles.toolLabel}>Tool:</span>
                <span style={styles.toolValue}>
                  {event.tool_metadata?.tool_name || 'unknown'}
                </span>
              </div>
              <div style={styles.toolRow}>
                <span style={styles.toolLabel}>Arguments:</span>
                <pre style={styles.jsonBlock}>
                  {JSON.stringify(event.input, null, 2)}
                </pre>
              </div>
            </div>
          )}
          {event.type === 'state_change' && (
            <pre style={styles.jsonBlock}>
              {JSON.stringify(event.input, null, 2)}
            </pre>
          )}
          {event.type === 'checkpoint' && (
            <div>
              <span style={styles.checkpointReason}>
                Reason: {(event.input as { reason?: string })?.reason || 'manual'}
              </span>
            </div>
          )}
        </div>
      )}

      {event.output && (
        <div style={styles.section}>
          <h4 style={styles.sectionTitle}>OUTPUT</h4>
          {event.type === 'llm_call' && (
            <div>
              {'content' in event.output && (
                <div style={styles.messageBlock}>
                  <span style={styles.messageRole}>Response:</span>
                  <p style={styles.messageContent}>
                    "{event.output.content as string}"
                  </p>
                </div>
              )}
              {'confidence' in event.output && (
                <div style={styles.confidenceRow}>
                  <span style={styles.confidenceLabel}>Confidence:</span>
                  <span
                    style={{
                      ...styles.confidenceValue,
                      color: isFlagged ? '#ef4444' : '#22c55e',
                    }}
                  >
                    {(event.output.confidence as number).toFixed(2)}
                  </span>
                  {isFlagged && (
                    <span style={styles.confidenceWarning}>
                      {'\u26A0'} (below threshold 0.8)
                    </span>
                  )}
                </div>
              )}
              {(event.output as { flagged?: boolean }).flagged && (
                <div style={styles.flaggedNote}>
                  This response was flagged for review due to low confidence.
                </div>
              )}
            </div>
          )}
          {event.type === 'tool_call' && (
            <div>
              <div style={styles.toolRow}>
                <span style={styles.toolLabel}>Result:</span>
                <pre style={styles.jsonBlock}>
                  {JSON.stringify(event.output, null, 2)}
                </pre>
              </div>
            </div>
          )}
          {event.type === 'state_change' && (
            <div>
              <div style={styles.toolRow}>
                <span style={styles.toolLabel}>New State:</span>
                <pre style={styles.jsonBlock}>
                  {JSON.stringify(event.output, null, 2)}
                </pre>
              </div>
            </div>
          )}
          {event.type === 'checkpoint' && (
            <div>
              <span style={styles.checkpointId}>
                Checkpoint ID: {(event.output as { checkpointId?: string })?.checkpointId || 'N/A'}
              </span>
            </div>
          )}
        </div>
      )}

      <div style={styles.section}>
        <h4 style={styles.sectionTitle}>METADATA</h4>
        <div style={styles.metadataGrid}>
          {event.llm_metadata && (
            <>
              <div style={styles.metaItem}>
                <span style={styles.metaLabel}>Model:</span>
                <span>{event.llm_metadata.model || 'unknown'}</span>
              </div>
              {event.llm_metadata.tokens && (
                <div style={styles.metaItem}>
                  <span style={styles.metaLabel}>Tokens:</span>
                  <span>
                    {event.llm_metadata.tokens.prompt || 0} prompt +{' '}
                    {event.llm_metadata.tokens.completion || 0} completion
                  </span>
                </div>
              )}
            </>
          )}
          {event.duration_ms !== undefined && (
            <div style={styles.metaItem}>
              <span style={styles.metaLabel}>Duration:</span>
              <span>{(event.duration_ms / 1000).toFixed(2)}s</span>
            </div>
          )}
          <div style={styles.metaItem}>
            <span style={styles.metaLabel}>Event ID:</span>
            <span style={styles.code}>{event.id}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function checkIfFlagged(event: Decision): boolean {
  if (event.type === 'llm_call' && event.output) {
    const output = event.output as { confidence?: number; flagged?: boolean };
    return output.flagged === true || (output.confidence !== undefined && output.confidence < 0.8);
  }
  return false;
}

function getEventTitle(event: Decision): string {
  switch (event.type) {
    case 'llm_call':
      return 'Agent Response';
    case 'tool_call':
      return `Tool: ${event.tool_metadata?.tool_name || 'unknown'}`;
    case 'state_change':
      return 'State Change';
    case 'checkpoint':
      return 'Checkpoint';
    default:
      return 'Unknown Event';
  }
}

function formatTimestamp(isoString: string): string {
  const date = new Date(isoString);
  return date.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    fontFamily: 'system-ui, -apple-system, sans-serif',
    backgroundColor: 'white',
    borderRadius: '0.5rem',
    border: '1px solid #e5e7eb',
    overflow: 'hidden',
  },
  empty: {
    padding: '3rem',
    textAlign: 'center',
    color: '#6b7280',
    backgroundColor: 'white',
    borderRadius: '0.5rem',
    border: '1px solid #e5e7eb',
  },
  header: {
    padding: '1rem',
    borderBottom: '1px solid #e5e7eb',
  },
  titleRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.75rem',
    marginBottom: '0.5rem',
  },
  title: {
    margin: 0,
    fontSize: '1rem',
    fontWeight: 600,
  },
  reviewBadge: {
    fontSize: '0.75rem',
    fontWeight: 500,
    color: '#ef4444',
    backgroundColor: '#fee2e2',
    padding: '0.25rem 0.5rem',
    borderRadius: '0.25rem',
  },
  meta: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
    fontSize: '0.75rem',
    color: '#6b7280',
  },
  type: {
    fontWeight: 500,
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
  },
  separator: {
    color: '#d1d5db',
  },
  divider: {
    height: '2px',
    backgroundColor: '#e5e7eb',
  },
  section: {
    padding: '1rem',
    borderBottom: '1px solid #f3f4f6',
  },
  sectionTitle: {
    margin: '0 0 0.75rem 0',
    fontSize: '0.75rem',
    fontWeight: 600,
    color: '#6b7280',
    letterSpacing: '0.05em',
  },
  messageBlock: {
    marginBottom: '0.5rem',
  },
  messageRole: {
    fontWeight: 500,
    fontSize: '0.875rem',
    color: '#374151',
    textTransform: 'capitalize',
  },
  messageContent: {
    margin: '0.25rem 0 0 0',
    fontSize: '0.875rem',
    color: '#1f2937',
    lineHeight: 1.5,
  },
  reasoningBlock: {
    marginTop: '0.75rem',
    padding: '0.75rem',
    backgroundColor: '#fefce8',
    borderRadius: '0.375rem',
    borderLeft: '3px solid #eab308',
  },
  reasoningLabel: {
    fontWeight: 500,
    fontSize: '0.75rem',
    color: '#92400e',
    display: 'block',
    marginBottom: '0.25rem',
  },
  reasoningText: {
    margin: 0,
    fontSize: '0.875rem',
    color: '#78350f',
    fontStyle: 'italic',
  },
  toolRow: {
    marginBottom: '0.5rem',
  },
  toolLabel: {
    fontWeight: 500,
    fontSize: '0.875rem',
    color: '#374151',
    display: 'block',
    marginBottom: '0.25rem',
  },
  toolValue: {
    fontFamily: 'ui-monospace, monospace',
    fontSize: '0.875rem',
    color: '#7c3aed',
  },
  jsonBlock: {
    margin: 0,
    padding: '0.75rem',
    backgroundColor: '#f9fafb',
    borderRadius: '0.375rem',
    fontSize: '0.75rem',
    overflow: 'auto',
    maxHeight: '150px',
    border: '1px solid #e5e7eb',
  },
  checkpointReason: {
    fontSize: '0.875rem',
    color: '#374151',
  },
  checkpointId: {
    fontFamily: 'ui-monospace, monospace',
    fontSize: '0.875rem',
    color: '#6b7280',
  },
  confidenceRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
    marginTop: '0.5rem',
  },
  confidenceLabel: {
    fontWeight: 500,
    fontSize: '0.875rem',
    color: '#374151',
  },
  confidenceValue: {
    fontWeight: 600,
    fontSize: '0.875rem',
  },
  confidenceWarning: {
    fontSize: '0.75rem',
    color: '#ef4444',
  },
  flaggedNote: {
    marginTop: '0.75rem',
    padding: '0.5rem',
    backgroundColor: '#fee2e2',
    borderRadius: '0.375rem',
    fontSize: '0.75rem',
    color: '#dc2626',
  },
  metadataGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))',
    gap: '0.5rem',
  },
  metaItem: {
    fontSize: '0.875rem',
  },
  metaLabel: {
    color: '#6b7280',
    marginRight: '0.25rem',
  },
  code: {
    fontFamily: 'ui-monospace, monospace',
    fontSize: '0.75rem',
    color: '#6b7280',
  },
};
