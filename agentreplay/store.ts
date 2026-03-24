import { Database } from 'better-sqlite3';
import { createHash, createGzip, createGunzip } from 'zlib';
import { promisify } from 'util';

const gzip = promisify(createGzip);
const gunzip = promisify(createGunzip);

type EventRow = {
  id: string;
  session_id: string;
  event_type: 'llm_call' | 'tool_call' | 'state_transition' | 'decision_point' | 'error' | 'checkpoint';
  sequence_num: number;
  timestamp: number;
  parent_event_id: string | null;
  name: string | null;
  summary: string | null;
  data: string;
  input_tokens: number;
  output_tokens: number;
  duration_ms: number | null;
  status: 'pending' | 'running' | 'completed' | 'failed';
  error: string | null;
};

type SessionRow = {
  id: string;
  name: string | null;
  agent_type: string;
  started_at: number;
  ended_at: number | null;
  total_events: number;
  total_tokens: number;
  status: 'active' | 'completed' | 'failed' | 'cancelled';
};

export class AgentReplayStore {
  constructor(private db: Database) {}

  async createSession(input: {
    id: string;
    name?: string;
    agentType: string;
    agentVersion?: string;
    metadata?: Record<string, unknown>;
  }): Promise<SessionRow> {
    const stmt = this.db.prepare(`
      INSERT INTO sessions (id, name, agent_type, agent_version, started_at, metadata)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    
    stmt.run(
      input.id,
      input.name ?? null,
      input.agentType,
      input.agentVersion ?? null,
      Date.now(),
      JSON.stringify(input.metadata ?? {})
    );
    
    return this.getSession(input.id)!;
  }

  getSession(id: string): SessionRow | null {
    const stmt = this.db.prepare('SELECT * FROM sessions WHERE id = ?');
    return stmt.get(id) as SessionRow | null;
  }

  async recordEvent(input: {
    id: string;
    sessionId: string;
    eventType: EventRow['event_type'];
    name?: string;
    summary?: string;
    data?: Record<string, unknown>;
    parentEventId?: string;
    inputTokens?: number;
    outputTokens?: number;
    durationMs?: number;
  }): Promise<EventRow> {
    const getMaxSeq = this.db.prepare(`
      SELECT COALESCE(MAX(sequence_num), 0) as max_seq 
      FROM events 
      WHERE session_id = ?
    `);
    const { max_seq } = getMaxSeq.get(input.sessionId) as { max_seq: number };
    const sequenceNum = max_seq + 1;
    
    const stmt = this.db.prepare(`
      INSERT INTO events (
        id, session_id, event_type, sequence_num, timestamp, wall_clock_time,
        parent_event_id, name, summary, data, input_tokens, output_tokens, duration_ms
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    
    const now = Date.now();
    stmt.run(
      input.id,
      input.sessionId,
      input.eventType,
      sequenceNum,
      now,
      now,
      input.parentEventId ?? null,
      input.name ?? null,
      input.summary ?? null,
      JSON.stringify(input.data ?? {}),
      input.inputTokens ?? 0,
      input.outputTokens ?? 0,
      input.durationMs ?? null
    );
    
    return this.getEvent(input.id)!;
  }

  getEvent(id: string): EventRow | null {
    const stmt = this.db.prepare('SELECT * FROM events WHERE id = ?');
    return stmt.get(id) as EventRow | null;
  }

  async storeBlob(input: {
    id: string;
    eventId: string;
    blobType: 'prompt' | 'response' | 'tool_input' | 'tool_output' | 'state_before' | 'state_after' | 'reasoning';
    content: string;
    mimeType?: string;
  }): Promise<void> {
    const shouldCompress = input.content.length > 1024;
    let content = input.content;
    let compressed = 0;
    
    if (shouldCompress) {
      content = (await gzip(Buffer.from(input.content))).toString('base64');
      compressed = 1;
    }
    
    const checksum = createHash('sha256').update(input.content).digest('hex');
    
    const stmt = this.db.prepare(`
      INSERT INTO event_blobs (id, event_id, blob_type, content_compressed, content, content_size_bytes, mime_type, checksum)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    
    stmt.run(
      input.id,
      input.eventId,
      input.blobType,
      compressed,
      content,
      Buffer.byteLength(input.content),
      input.mimeType ?? 'text/plain',
      checksum
    );
  }

  async getBlob(eventId: string, blobType: string): Promise<string | null> {
    const stmt = this.db.prepare(`
      SELECT content, content_compressed 
      FROM event_blobs 
      WHERE event_id = ? AND blob_type = ?
    `);
    const row = stmt.get(eventId, blobType) as { content: string; content_compressed: number } | undefined;
    
    if (!row) return null;
    
    if (row.content_compressed) {
      return (await gunzip(Buffer.from(row.content, 'base64'))).toString();
    }
    return row.content;
  }

  getEventsPaginated(sessionId: string, afterSequence = 0, limit = 50): EventRow[] {
    const stmt = this.db.prepare(`
      SELECT * FROM events 
      WHERE session_id = ? AND sequence_num > ?
      ORDER BY sequence_num
      LIMIT ?
    `);
    return stmt.all(sessionId, afterSequence, limit) as EventRow[];
  }

  getEventsByType(sessionId: string, eventType: EventRow['event_type']): EventRow[] {
    const stmt = this.db.prepare(`
      SELECT * FROM events 
      WHERE session_id = ? AND event_type = ?
      ORDER BY sequence_num
    `);
    return stmt.all(sessionId, eventType) as EventRow[];
  }

  async searchEvents(sessionId: string, query: string): Promise<Array<EventRow & { matched_text: string }>> {
    const stmt = this.db.prepare(`
      SELECT 
        e.*,
        snippet(events_fts, 2, '>>>', '<<<', '...', 30) as matched_text
      FROM events e
      JOIN events_fts ON e.rowid = events_fts.rowid
      WHERE events_fts MATCH ? AND e.session_id = ?
      ORDER BY e.sequence_num
    `);
    return stmt.all(query, sessionId) as Array<EventRow & { matched_text: string }>;
  }

  getStateAtSequence(sessionId: string, sequenceNum: number): Record<string, unknown> | null {
    const stmt = this.db.prepare(`
      SELECT state_data
      FROM state_snapshots
      WHERE session_id = ? AND sequence_num <= ?
      ORDER BY sequence_num DESC
      LIMIT 1
    `);
    const row = stmt.get(sessionId, sequenceNum) as { state_data: string } | undefined;
    return row ? JSON.parse(row.state_data) : null;
  }

  async createSnapshot(input: {
    id: string;
    sessionId: string;
    eventId?: string;
    sequenceNum: number;
    stateType: string;
    stateData: Record<string, unknown>;
  }): Promise<void> {
    const stateString = JSON.stringify(input.stateData);
    const stateHash = createHash('sha256').update(stateString).digest('hex');
    
    const stmt = this.db.prepare(`
      INSERT INTO state_snapshots (
        id, session_id, event_id, sequence_num, state_type, state_data, state_hash, data_size_bytes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    
    stmt.run(
      input.id,
      input.sessionId,
      input.eventId ?? null,
      input.sequenceNum,
      input.stateType,
      stateString,
      stateHash,
      Buffer.byteLength(stateString)
    );
  }

  async recordDecision(input: {
    id: string;
    eventId: string;
    sessionId: string;
    decisionType: 'tool_selection' | 'action_choice' | 'branching' | 'error_recovery' | 'user_input';
    options: Array<{ id: string; label: string; data?: unknown }>;
    selectedOption: string;
    selectionReason?: string;
    confidenceScore?: number;
  }): Promise<void> {
    const stmt = this.db.prepare(`
      INSERT INTO decision_points (
        id, event_id, session_id, decision_type, options, selected_option, 
        selection_reason, confidence_score
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    
    stmt.run(
      input.id,
      input.eventId,
      input.sessionId,
      input.decisionType,
      JSON.stringify(input.options),
      input.selectedOption,
      input.selectionReason ?? null,
      input.confidenceScore ?? null
    );
  }

  getDecisions(sessionId: string): Array<{
    sequence_num: number;
    event_name: string;
    decision_type: string;
    options: string;
    selected_option: string;
    confidence_score: number | null;
  }> {
    const stmt = this.db.prepare(`
      SELECT 
        e.sequence_num,
        e.name as event_name,
        d.decision_type,
        d.options,
        d.selected_option,
        d.confidence_score
      FROM decision_points d
      JOIN events e ON d.event_id = e.id
      WHERE d.session_id = ?
      ORDER BY e.sequence_num
    `);
    return stmt.all(sessionId) as Array<{
      sequence_num: number;
      event_name: string;
      decision_type: string;
      options: string;
      selected_option: string;
      confidence_score: number | null;
    }>;
  }

  async addBookmark(input: {
    id: string;
    sessionId: string;
    eventId: string;
    name: string;
    description?: string;
    color?: string;
  }): Promise<void> {
    const event = this.getEvent(input.eventId);
    if (!event) throw new Error('Event not found');
    
    const stmt = this.db.prepare(`
      INSERT INTO session_bookmarks (id, session_id, event_id, sequence_num, name, description, color)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    
    stmt.run(
      input.id,
      input.sessionId,
      input.eventId,
      event.sequence_num,
      input.name,
      input.description ?? null,
      input.color ?? '#FFA500'
    );
  }

  async endSession(sessionId: string, status: 'completed' | 'failed' | 'cancelled' = 'completed'): Promise<void> {
    const now = Date.now();
    
    const updateSession = this.db.prepare(`
      UPDATE sessions 
      SET status = ?, ended_at = ?, 
          duration_ms = ? - started_at,
          updated_at = ?
      WHERE id = ?
    `);
    updateSession.run(status, now, now, now, sessionId);
    
    await this.computeSessionSummary(sessionId);
  }

  private async computeSessionSummary(sessionId: string): Promise<void> {
    const stats = this.db.prepare(`
      SELECT 
        COUNT(*) as total_events,
        SUM(input_tokens + output_tokens) as total_tokens,
        COUNT(CASE WHEN event_type = 'llm_call' THEN 1 END) as llm_calls,
        COUNT(CASE WHEN event_type = 'tool_call' THEN 1 END) as tool_calls,
        COUNT(CASE WHEN event_type = 'decision_point' THEN 1 END) as decisions,
        COUNT(CASE WHEN status = 'failed' THEN 1 END) as errors,
        AVG(duration_ms) as avg_duration
      FROM events
      WHERE session_id = ?
    `).get(sessionId) as {
      total_events: number;
      total_tokens: number;
      llm_calls: number;
      tool_calls: number;
      decisions: number;
      errors: number;
      avg_duration: number | null;
    };
    
    const tokenByModel = this.db.prepare(`
      SELECT json_group_object(
        json_extract(data, '$.model'), 
        SUM(input_tokens + output_tokens)
      ) as token_usage
      FROM events
      WHERE session_id = ? AND event_type = 'llm_call'
      GROUP BY session_id
    `).get(sessionId) as { token_usage: string } | undefined;
    
    const insert = this.db.prepare(`
      INSERT OR REPLACE INTO session_summaries (
        session_id, event_counts, token_usage_by_model, decision_count,
        tool_calls_count, llm_calls_count, error_count, avg_event_duration_ms
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    
    insert.run(
      sessionId,
      JSON.stringify({
        llm_call: stats.llm_calls,
        tool_call: stats.tool_calls,
        decision_point: stats.decisions
      }),
      tokenByModel?.token_usage ?? '{}',
      stats.decisions,
      stats.tool_calls,
      stats.llm_calls,
      stats.errors,
      stats.avg_duration ?? null
    );
  }

  getSessionsNeedingArchive(daysOld: number = 7): SessionRow[] {
    const stmt = this.db.prepare(`
      SELECT * FROM sessions
      WHERE status IN ('completed', 'cancelled')
        AND ended_at < strftime('%s', 'now', ?) * 1000
      ORDER BY started_at
    `);
    return stmt.all(`-${daysOld} days`) as SessionRow[];
  }

  getStorageStats(): {
    sessionCount: number;
    totalEvents: number;
    totalBlobBytes: number;
    blobCount: number;
  } {
    const stmt = this.db.prepare(`
      SELECT 
        COUNT(DISTINCT s.id) as session_count,
        SUM(s.total_events) as total_events,
        COALESCE(SUM(b.content_size_bytes), 0) as total_blob_bytes,
        COUNT(b.id) as blob_count
      FROM sessions s
      LEFT JOIN events e ON s.id = e.session_id
      LEFT JOIN event_blobs b ON e.id = b.event_id
    `);
    const row = stmt.get() as {
      session_count: number;
      total_events: number;
      total_blob_bytes: number;
      blob_count: number;
    };
    return {
      sessionCount: row.session_count,
      totalEvents: row.total_events ?? 0,
      totalBlobBytes: row.total_blob_bytes,
      blobCount: row.blob_count ?? 0
    };
  }
}

export function createStore(dbPath: string): AgentReplayStore {
  const Database = require('better-sqlite3');
  const db = new Database(dbPath);
  
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  
  return new AgentReplayStore(db);
}
