-- AgentReplay Database Schema (SQLite)
-- Optimized for time-travel debugging of AI agent sessions

-- Enable foreign keys and WAL mode for better performance
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

-- ============================================================================
-- SESSIONS
-- ============================================================================
CREATE TABLE sessions (
    id TEXT PRIMARY KEY,
    
    -- Session metadata
    name TEXT,
    description TEXT,
    agent_type TEXT NOT NULL,           -- e.g., "code-assistant", "data-analyst"
    agent_version TEXT,
    
    -- Timing
    started_at INTEGER NOT NULL,        -- Unix timestamp (ms)
    ended_at INTEGER,                   -- Null if session is active
    duration_ms INTEGER,                -- Computed field for quick access
    
    -- Aggregations (pre-computed for performance)
    total_events INTEGER DEFAULT 0,
    total_tokens INTEGER DEFAULT 0,
    total_cost_micros INTEGER DEFAULT 0,-- Cost in microdollars (avoids float)
    
    -- State
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'failed', 'cancelled')),
    error_message TEXT,
    
    -- Tags for filtering (JSON array)
    tags TEXT DEFAULT '[]',
    
    -- Metadata (JSON for flexibility)
    metadata TEXT DEFAULT '{}',
    
    -- Audit
    created_at INTEGER NOT NULL DEFAULT (strftime('%s', 'now') * 1000),
    updated_at INTEGER NOT NULL DEFAULT (strftime('%s', 'now') * 1000)
);

CREATE INDEX idx_sessions_started_at ON sessions(started_at DESC);
CREATE INDEX idx_sessions_status ON sessions(status);
CREATE INDEX idx_sessions_agent_type ON sessions(agent_type);

-- Full-text search on session name/description
CREATE VIRTUAL TABLE sessions_fts USING fts5(
    name, 
    description, 
    content='sessions', 
    content_rowid='rowid'
);

-- ============================================================================
-- EVENTS
-- ============================================================================
CREATE TABLE events (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    
    -- Event identity
    event_type TEXT NOT NULL CHECK (event_type IN (
        'llm_call', 
        'tool_call', 
        'state_transition', 
        'decision_point',
        'error',
        'checkpoint'
    )),
    
    -- Timing & ordering
    sequence_num INTEGER NOT NULL,      -- Monotonic sequence within session
    timestamp INTEGER NOT NULL,         -- Unix timestamp (ms)
    wall_clock_time INTEGER NOT NULL,   -- Actual wall clock time
    
    -- Hierarchy (for nested events)
    parent_event_id TEXT,
    
    -- Event data (lightweight fields)
    name TEXT,                          -- Human-readable event name
    summary TEXT,                       -- Brief summary for list views
    
    -- Type-specific data (JSON)
    data TEXT NOT NULL DEFAULT '{}',
    
    -- Token tracking (for LLM calls)
    input_tokens INTEGER DEFAULT 0,
    output_tokens INTEGER DEFAULT 0,
    
    -- Duration (for tool calls and LLM calls)
    duration_ms INTEGER,
    
    -- Status
    status TEXT DEFAULT 'completed' CHECK (status IN ('pending', 'running', 'completed', 'failed')),
    error TEXT,
    
    -- Foreign key to session
    FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE,
    FOREIGN KEY (parent_event_id) REFERENCES events(id) ON DELETE SET NULL
);

-- Critical indexes for timeline navigation
CREATE UNIQUE INDEX idx_events_session_sequence ON events(session_id, sequence_num);
CREATE INDEX idx_events_session_timestamp ON events(session_id, timestamp);
CREATE INDEX idx_events_type ON events(event_type);
CREATE INDEX idx_events_parent ON events(parent_event_id) WHERE parent_event_id IS NOT NULL;

-- Full-text search on event summaries and data
CREATE VIRTUAL TABLE events_fts USING fts5(
    name,
    summary,
    data,
    content='events',
    content_rowid='rowid',
    tokenize='porter unicode61'
);

-- ============================================================================
-- EVENT_BLOBS - Large content storage (separate for pagination efficiency)
-- ============================================================================
CREATE TABLE event_blobs (
    id TEXT PRIMARY KEY,
    event_id TEXT NOT NULL,
    
    -- Blob type
    blob_type TEXT NOT NULL CHECK (blob_type IN (
        'prompt',           -- Full LLM prompt
        'response',         -- Full LLM response
        'tool_input',       -- Tool call input
        'tool_output',      -- Tool call output
        'state_before',     -- State before transition
        'state_after',      -- State after transition
        'reasoning',        -- Detailed reasoning chain
        'attachment'        -- Binary attachments (encoded)
    )),
    
    -- Content (compressed)
    content_compressed INTEGER DEFAULT 0,
    content TEXT NOT NULL,
    content_size_bytes INTEGER NOT NULL,
    
    -- Metadata
    mime_type TEXT DEFAULT 'text/plain',
    encoding TEXT DEFAULT 'utf-8',
    checksum TEXT,                       -- SHA-256 for integrity
    
    FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
);

CREATE INDEX idx_blobs_event ON event_blobs(event_id);
CREATE INDEX idx_blobs_type ON event_blobs(blob_type);

-- ============================================================================
-- STATE_SNAPSHOTS - Point-in-time state captures
-- ============================================================================
CREATE TABLE state_snapshots (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    
    -- Snapshot location
    event_id TEXT,                       -- Event this snapshot is associated with
    sequence_num INTEGER NOT NULL,       -- Position in session
    
    -- Snapshot data
    state_type TEXT NOT NULL,            -- e.g., "memory", "context", "variables"
    state_data TEXT NOT NULL,            -- JSON representation
    state_hash TEXT NOT NULL,            -- Hash for deduplication
    
    -- Delta compression
    base_snapshot_id TEXT,               -- If delta, reference to base
    is_delta INTEGER DEFAULT 0,
    
    -- Size tracking
    data_size_bytes INTEGER NOT NULL,
    
    created_at INTEGER NOT NULL DEFAULT (strftime('%s', 'now') * 1000),
    
    FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE,
    FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE SET NULL,
    FOREIGN KEY (base_snapshot_id) REFERENCES state_snapshots(id) ON DELETE SET NULL
);

CREATE INDEX idx_snapshots_session ON state_snapshots(session_id, sequence_num);
CREATE INDEX idx_snapshots_event ON state_snapshots(event_id);
CREATE INDEX idx_snapshots_hash ON state_snapshots(state_hash);

-- ============================================================================
-- DECISION_POINTS - Annotated decision moments
-- ============================================================================
CREATE TABLE decision_points (
    id TEXT PRIMARY KEY,
    event_id TEXT NOT NULL,
    session_id TEXT NOT NULL,
    
    -- Decision info
    decision_type TEXT NOT NULL CHECK (decision_type IN (
        'tool_selection',
        'action_choice', 
        'branching',
        'error_recovery',
        'user_input'
    )),
    
    -- Options considered
    options TEXT NOT NULL DEFAULT '[]',  -- JSON array of options
    
    -- Selection
    selected_option TEXT,                -- Index or ID of selected option
    selection_reason TEXT,
    
    -- Confidence scoring
    confidence_score REAL,               -- 0.0 to 1.0
    confidence_reasoning TEXT,
    
    -- Impact tracking
    outcome_event_ids TEXT DEFAULT '[]', -- Events that resulted from this decision
    
    created_at INTEGER NOT NULL DEFAULT (strftime('%s', 'now') * 1000),
    
    FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
    FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
);

CREATE INDEX idx_decisions_session ON decision_points(session_id);
CREATE INDEX idx_decisions_type ON decision_points(decision_type);

-- ============================================================================
-- SESSION_BOOKMARKS - User-defined markers
-- ============================================================================
CREATE TABLE session_bookmarks (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    
    -- Bookmark location
    event_id TEXT NOT NULL,
    sequence_num INTEGER NOT NULL,
    
    -- Bookmark data
    name TEXT NOT NULL,
    description TEXT,
    color TEXT DEFAULT '#FFA500',        -- UI display color
    
    -- User info
    created_by TEXT,
    
    created_at INTEGER NOT NULL DEFAULT (strftime('%s', 'now') * 1000),
    
    FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE,
    FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
);

CREATE INDEX idx_bookmarks_session ON session_bookmarks(session_id, sequence_num);

-- ============================================================================
-- SESSION_SUMMARIES - Pre-computed aggregations
-- ============================================================================
CREATE TABLE session_summaries (
    session_id TEXT PRIMARY KEY,
    
    -- Token usage by model
    token_usage_by_model TEXT DEFAULT '{}',
    
    -- Event counts by type
    event_counts TEXT DEFAULT '{}',
    
    -- Decision summary
    decision_count INTEGER DEFAULT 0,
    tool_calls_count INTEGER DEFAULT 0,
    llm_calls_count INTEGER DEFAULT 0,
    
    -- Timeline markers (key events)
    first_llm_call_event_id TEXT,
    first_tool_call_event_id TEXT,
    first_decision_event_id TEXT,
    
    -- Error tracking
    error_count INTEGER DEFAULT 0,
    first_error_event_id TEXT,
    
    -- Performance metrics
    avg_event_duration_ms INTEGER,
    total_idle_time_ms INTEGER DEFAULT 0,
    
    -- Computed at
    computed_at INTEGER NOT NULL DEFAULT (strftime('%s', 'now') * 1000),
    
    FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
);

-- ============================================================================
-- DATA_RETENTION_POLICIES - Configurable retention
-- ============================================================================
CREATE TABLE data_retention_policies (
    id TEXT PRIMARY KEY,
    
    -- Policy scope
    agent_type TEXT,                     -- NULL means applies to all
    session_status TEXT,                 -- NULL means applies to all statuses
    
    -- Retention rules
    retention_days INTEGER NOT NULL DEFAULT 30,
    archive_after_days INTEGER,          -- Move to cold storage
    
    -- Cleanup rules
    delete_blobs_after_days INTEGER,     -- Keep metadata, delete large content
    compress_after_days INTEGER DEFAULT 7,
    
    -- Policy metadata
    name TEXT NOT NULL,
    description TEXT,
    is_default INTEGER DEFAULT 0,
    
    created_at INTEGER NOT NULL DEFAULT (strftime('%s', 'now') * 1000),
    updated_at INTEGER NOT NULL DEFAULT (strftime('%s', 'now') * 1000)
);

-- Insert default retention policy
INSERT INTO data_retention_policies (id, name, retention_days, is_default)
VALUES ('default', 'Default 30-day retention', 30, 1);

-- ============================================================================
-- ARCHIVED_SESSIONS - Metadata for archived sessions
-- ============================================================================
CREATE TABLE archived_sessions (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    
    -- Archive location
    archive_path TEXT NOT NULL,          -- Path to archived data
    archive_format TEXT DEFAULT 'jsonl.gz',
    archive_size_bytes INTEGER,
    
    -- Archive metadata
    archived_at INTEGER NOT NULL DEFAULT (strftime('%s', 'now') * 1000),
    archive_reason TEXT,
    
    -- Quick access summary (minimal data)
    session_name TEXT,
    session_started_at INTEGER,
    total_events INTEGER,
    agent_type TEXT,
    
    FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
);

CREATE INDEX idx_archived_archived_at ON archived_sessions(archived_at DESC);
