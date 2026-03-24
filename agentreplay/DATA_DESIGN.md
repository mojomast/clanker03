# AgentReplay Data Layer Design

## 1. DATA MODELS

### Session Model
```
sessions/
├── id: UUID (primary key)
├── name, description: User-provided labels
├── agent_type, agent_version: Agent identification
├── started_at, ended_at: Timing (Unix ms timestamps)
├── total_events, total_tokens, total_cost_micros: Pre-computed aggregations
├── status: active|completed|failed|cancelled
├── tags: JSON array for categorization
└── metadata: JSON for extensible attributes
```

### Event Model
```
events/
├── id: UUID (primary key)
├── session_id: Foreign key to sessions
├── event_type: llm_call|tool_call|state_transition|decision_point|error|checkpoint
├── sequence_num: Monotonic counter within session (critical for replay)
├── timestamp: Logical timestamp
├── parent_event_id: For nested events (tool call inside LLM response)
├── name, summary: Human-readable identifiers
├── data: JSON blob for type-specific data (kept small)
├── input_tokens, output_tokens: For LLM calls
├── duration_ms: For timed operations
└── status: pending|running|completed|failed
```

### EventBlob Model (Separate table for large content)
```
event_blobs/
├── id: UUID
├── event_id: Foreign key
├── blob_type: prompt|response|tool_input|tool_output|state_before|state_after|reasoning
├── content_compressed: Boolean flag
├── content: Actual data (optionally gzip compressed)
├── content_size_bytes: For monitoring
├── mime_type, encoding: Content metadata
└── checksum: SHA-256 for integrity
```

### StateSnapshot Model
```
state_snapshots/
├── id: UUID
├── session_id, event_id: Location references
├── sequence_num: Position in session
├── state_type: memory|context|variables
├── state_data: JSON representation
├── state_hash: For deduplication/delta detection
├── base_snapshot_id: Delta compression reference
└── is_delta: Boolean for delta snapshots
```

### DecisionPoint Model
```
decision_points/
├── id: UUID
├── event_id, session_id: References
├── decision_type: tool_selection|action_choice|branching|error_recovery|user_input
├── options: JSON array of considered options
├── selected_option, selection_reason: What was chosen and why
├── confidence_score, confidence_reasoning: Model confidence
└── outcome_event_ids: Links to resulting events
```

---

## 2. STORAGE TECHNOLOGY CHOICES

### Primary Database: SQLite
**Rationale:**
- Zero configuration for local development
- Single file deployment (portable, backup-friendly)
- WAL mode provides good concurrent read performance
- Full-text search via FTS5 extension
- Sufficient for millions of events per database
- Easy to migrate to PostgreSQL for production scale

### Event Storage: SQLite with partitioned tables
**Rationale:**
- Events are append-only, perfect for SQLite's B-tree structure
- Composite index `(session_id, sequence_num)` provides O(log n) seek
- WAL mode handles concurrent reads during writes
- For >10M events: consider SQLite with ATTACH DATABASE per time period

### Large Blob Storage: SQLite with optional external files
**Rationale:**
- Separating blobs into `event_blobs` table allows efficient pagination
- Blobs can be gzip compressed inline (60-80% reduction for text)
- For >100MB blobs: store path reference, actual file on disk/S3
- Checksum enables integrity verification on replay

### Production Scaling Path:
```
SQLite (dev) → PostgreSQL (production) → PostgreSQL + S3 (large scale)
                                    ↓
                          TimescaleDB for time-series queries
```

---

## 3. INDEXING STRATEGY

### Critical Indexes (defined in schema):

| Index | Purpose | Query Pattern |
|-------|---------|---------------|
| `idx_events_session_sequence` | Timeline replay | `WHERE session_id = ? ORDER BY sequence_num` |
| `idx_sessions_started_at` | Session list | `ORDER BY started_at DESC LIMIT ?` |
| `idx_blobs_event` | Blob loading | `WHERE event_id = ?` |
| `idx_snapshots_session` | State lookup | `WHERE session_id = ? AND sequence_num <= ?` |

### Full-Text Search Indexes:
- `sessions_fts`: Search session names/descriptions
- `events_fts`: Search event summaries and data content
- Uses Porter stemmer for fuzzy matching

### Covering Indexes (add for hot queries):
```sql
-- Session list with event count (avoids JOIN)
CREATE INDEX idx_sessions_list ON sessions(status, started_at DESC, total_events);

-- Event timeline with type filter
CREATE INDEX idx_events_timeline ON events(session_id, sequence_num, event_type);
```

---

## 4. SESSION SIZE HANDLING

### For 10,000+ Event Sessions:

**Pagination Strategy:**
```sql
-- Cursor-based pagination (avoid OFFSET)
SELECT * FROM events 
WHERE session_id = ? AND sequence_num > ? 
ORDER BY sequence_num 
LIMIT 100;
```

**Lazy Blob Loading:**
```sql
-- Fetch event metadata first, load blobs on demand
SELECT id, event_type, name, summary, timestamp 
FROM events WHERE session_id = ?;

-- Load blob only when user inspects event
SELECT content FROM event_blobs WHERE event_id = ? AND blob_type = 'prompt';
```

**Streaming Export:**
```
-- Use SQLite streaming reads
SELECT json_object('event', data) FROM events WHERE session_id = ?;
-- Write directly to gzip stream
```

**Compression Tiers:**
| Age | Action |
|-----|--------|
| < 1 day | No compression (hot data) |
| 1-7 days | Compress blobs > 1KB |
| > 7 days | Compress all blobs, archive to cold storage |

---

## 5. QUERY PATTERNS

### Timeline Navigation
```sql
-- Get events in time range
SELECT e.id, e.event_type, e.name, e.timestamp, e.summary
FROM events e
WHERE e.session_id = ? 
  AND e.sequence_num BETWEEN ? AND ?
ORDER BY e.sequence_num;

-- Get event with all blobs
SELECT e.*, 
       GROUP_CONCAT(b.blob_type) as blob_types
FROM events e
LEFT JOIN event_blobs b ON e.id = b.event_id
WHERE e.id = ?
GROUP BY e.id;
```

### Search Within Sessions
```sql
-- Full-text search across session
SELECT e.id, e.event_type, e.name, e.summary, snippet(events_fts, -1, '>>>', '<<<', '...', 20) as match
FROM events e
JOIN events_fts fts ON e.rowid = fts.rowid
WHERE events_fts MATCH ? AND e.session_id = ?
ORDER BY e.sequence_num;

-- Search by event type
SELECT * FROM events 
WHERE session_id = ? AND event_type = 'llm_call'
ORDER BY sequence_num;
```

### Comparison Queries
```sql
-- Compare two sessions side by side
SELECT 
    e1.sequence_num,
    e1.event_type as session1_type,
    e2.event_type as session2_type,
    e1.name as session1_name,
    e2.name as session2_name
FROM events e1
FULL OUTER JOIN events e2 
    ON e1.sequence_num = e2.sequence_num 
    AND e1.session_id = ? 
    AND e2.session_id = ?
ORDER BY COALESCE(e1.sequence_num, e2.sequence_num);

-- Find divergent decisions between sessions
SELECT d1.selected_option, d2.selected_option, d1.decision_type
FROM decision_points d1
JOIN decision_points d2 ON d1.sequence_num = d2.sequence_num
WHERE d1.session_id = ? AND d2.session_id = ?
  AND d1.selected_option != d2.selected_option;
```

### State Reconstruction
```sql
-- Get state at specific point in time
SELECT state_data FROM state_snapshots
WHERE session_id = ? AND sequence_num <= ?
ORDER BY sequence_num DESC LIMIT 1;

-- Get state diff between two points
SELECT s1.state_data as before, s2.state_data as after
FROM state_snapshots s1
CROSS JOIN state_snapshots s2
WHERE s1.session_id = ? AND s2.session_id = ?
  AND s1.sequence_num = ?
  AND s2.sequence_num = ?;
```

---

## 6. DATA RETENTION

### Retention Policy Configuration
```json
{
  "default": {
    "retention_days": 30,
    "archive_after_days": 7,
    "delete_blobs_after_days": 14,
    "compress_after_days": 3
  },
  "production_sessions": {
    "agent_type": "production-agent",
    "retention_days": 90,
    "archive_after_days": 30
  }
}
```

### Cleanup Job (run daily)
```sql
-- Delete old sessions
DELETE FROM sessions 
WHERE ended_at < strftime('%s', 'now', '-30 days') * 1000
  AND status IN ('completed', 'cancelled');

-- Delete blobs for partially retained sessions
DELETE FROM event_blobs
WHERE event_id IN (
    SELECT e.id FROM events e
    JOIN sessions s ON e.session_id = s.id
    WHERE s.started_at < strftime('%s', 'now', '-14 days') * 1000
);

-- Vacuum to reclaim space (weekly)
VACUUM;
```

### Archive Process
```
1. Export session to JSONL.gz
2. Store archive metadata in archived_sessions
3. Delete original session data
4. Keep minimal metadata for search/recovery
```

---

## 7. PERFORMANCE OPTIMIZATIONS

### Caching Strategy

**In-Memory Cache (LRU, 100MB limit):**
```
Key: session:{session_id}:events:{sequence_range}
TTL: 5 minutes for active sessions, 1 hour for completed

Key: session:{session_id}:summary
TTL: 15 minutes (invalidated on new events)

Key: blob:{blob_id}
TTL: 10 minutes, only cache blobs < 100KB
```

**Pre-Computed Aggregations (updated on event insert):**
```sql
-- Trigger to maintain session stats
CREATE TRIGGER update_session_stats AFTER INSERT ON events
BEGIN
    UPDATE sessions SET 
        total_events = total_events + 1,
        total_tokens = total_tokens + NEW.input_tokens + NEW.output_tokens,
        updated_at = strftime('%s', 'now') * 1000
    WHERE id = NEW.session_id;
END;
```

### Connection Pooling (for concurrent access)
```
SQLite: Use single write connection, multiple read connections
        PRAGMA busy_timeout = 5000;
```

### Pre-Aggregation Jobs
```sql
-- Compute session summary (run on session end)
INSERT OR REPLACE INTO session_summaries (session_id, token_usage_by_model, event_counts, ...)
SELECT 
    session_id,
    json_group_object(data->>'$.model', SUM(input_tokens + output_tokens)),
    json_group_object(event_type, COUNT(*)),
    ...
FROM events
WHERE session_id = ?
GROUP BY session_id;
```

### Optimistic UI Loading
```
1. Load session metadata + first 50 events immediately
2. Load blob data lazily when user clicks event
3. Background load remaining events in batches
4. Show "loading more..." indicator during scroll
```

---

## 8. MIGRATION TO PRODUCTION

### PostgreSQL Migration
```sql
-- Most schema translates directly
-- Changes needed:
-- 1. INTEGER → BIGINT for timestamps
-- 2. TEXT → JSONB for JSON columns (adds indexing)
-- 3. Replace FTS5 with pg_trgm extension

CREATE INDEX idx_events_data_gin ON events USING GIN (data);
-- Now you can query: WHERE data @> '{"model": "gpt-4"}'
```

### TimescaleDB for High-Volume
```sql
-- Convert events to hypertable
SELECT create_hypertable('events', 'timestamp');

-- Continuous aggregate for daily stats
CREATE MATERIALIZED VIEW daily_session_stats
WITH (timescaledb.continuous) AS
SELECT 
    time_bucket('1 day', timestamp) AS day,
    session_id,
    COUNT(*) as event_count
FROM events
GROUP BY day, session_id;
```
