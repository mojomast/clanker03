-- ============================================================================
-- COMMON QUERY PATTERNS FOR AGENTREPLAY
-- ============================================================================

-- ============================================================================
-- SESSION LISTING
-- ============================================================================

-- List recent sessions with summary info
SELECT 
    s.id,
    s.name,
    s.agent_type,
    s.status,
    s.started_at,
    s.total_events,
    s.total_tokens,
    GROUP_CONCAT(DISTINCT t.value) as tags
FROM sessions s
LEFT JOIN json_each(s.tags) t ON 1=1
WHERE s.status != 'active'
GROUP BY s.id
ORDER BY s.started_at DESC
LIMIT 20;

-- Count sessions by status
SELECT status, COUNT(*) as count 
FROM sessions 
GROUP BY status;

-- ============================================================================
-- TIMELINE NAVIGATION
-- ============================================================================

-- Get events for timeline view (paginated)
SELECT 
    e.id,
    e.sequence_num,
    e.event_type,
    e.name,
    e.summary,
    e.timestamp,
    e.duration_ms,
    e.status,
    e.input_tokens,
    e.output_tokens
FROM events e
WHERE e.session_id = 'session-123'
ORDER BY e.sequence_num
LIMIT 50 OFFSET 0;

-- Get events in time range
SELECT e.*
FROM events e
WHERE e.session_id = 'session-123'
  AND e.timestamp BETWEEN 1700000000000 AND 1700001000000
ORDER BY e.sequence_num;

-- Get events by type (e.g., all LLM calls)
SELECT e.id, e.name, e.summary, e.timestamp, 
       e.input_tokens, e.output_tokens, e.duration_ms
FROM events e
WHERE e.session_id = 'session-123' 
  AND e.event_type = 'llm_call'
ORDER BY e.sequence_num;

-- Get nested event tree (tool calls inside LLM call)
WITH RECURSIVE event_tree AS (
    SELECT e.*, 0 as depth
    FROM events e
    WHERE e.session_id = 'session-123' AND e.parent_event_id IS NULL
    
    UNION ALL
    
    SELECT e.*, et.depth + 1
    FROM events e
    JOIN event_tree et ON e.parent_event_id = et.id
    WHERE e.session_id = 'session-123'
)
SELECT * FROM event_tree ORDER BY sequence_num;

-- ============================================================================
-- EVENT DETAIL
-- ============================================================================

-- Get event with all blobs
SELECT 
    e.*,
    b_prompts.content as prompt_content,
    b_responses.content as response_content,
    b_tool_inputs.content as tool_input_content,
    b_tool_outputs.content as tool_output_content
FROM events e
LEFT JOIN event_blobs b_prompts 
    ON e.id = b_prompts.event_id AND b_prompts.blob_type = 'prompt'
LEFT JOIN event_blobs b_responses 
    ON e.id = b_responses.event_id AND b_responses.blob_type = 'response'
LEFT JOIN event_blobs b_tool_inputs 
    ON e.id = b_tool_inputs.event_id AND b_tool_inputs.blob_type = 'tool_input'
LEFT JOIN event_blobs b_tool_outputs 
    ON e.id = b_tool_outputs.event_id AND b_tool_outputs.blob_type = 'tool_output'
WHERE e.id = 'event-456';

-- Get event blobs individually (lazy loading)
SELECT blob_type, content, content_size_bytes, mime_type
FROM event_blobs
WHERE event_id = 'event-456'
ORDER BY 
    CASE blob_type 
        WHEN 'prompt' THEN 1 
        WHEN 'response' THEN 2 
        ELSE 3 
    END;

-- ============================================================================
-- DECISION POINTS
-- ============================================================================

-- Get all decision points in session
SELECT 
    e.sequence_num,
    e.name,
    d.decision_type,
    d.options,
    d.selected_option,
    d.selection_reason,
    d.confidence_score
FROM decision_points d
JOIN events e ON d.event_id = e.id
WHERE d.session_id = 'session-123'
ORDER BY e.sequence_num;

-- Get decisions where model had low confidence
SELECT 
    e.sequence_num,
    e.name,
    d.decision_type,
    d.selected_option,
    d.confidence_score,
    d.confidence_reasoning
FROM decision_points d
JOIN events e ON d.event_id = e.id
WHERE d.session_id = 'session-123'
  AND d.confidence_score < 0.7
ORDER BY d.confidence_score ASC;

-- Get decisions that led to errors
SELECT 
    d.id as decision_id,
    e.sequence_num,
    d.decision_type,
    d.selected_option,
    json_extract(d.outcome_event_ids, '$[0]') as first_outcome_event
FROM decision_points d
JOIN events e ON d.event_id = e.id
WHERE d.session_id = 'session-123'
  AND EXISTS (
      SELECT 1 FROM json_each(d.outcome_event_ids) outcome
      JOIN events oe ON oe.id = outcome.value
      WHERE oe.status = 'failed'
  );

-- ============================================================================
-- STATE SNAPSHOTS
-- ============================================================================

-- Get state at specific point
SELECT state_data
FROM state_snapshots
WHERE session_id = 'session-123'
  AND sequence_num <= 500
ORDER BY sequence_num DESC
LIMIT 1;

-- Compare state before and after an event
SELECT 
    ss1.state_data as state_before,
    ss2.state_data as state_after,
    ss1.sequence_num as before_seq,
    ss2.sequence_num as after_seq
FROM state_snapshots ss1
CROSS JOIN state_snapshots ss2
WHERE ss1.session_id = 'session-123'
  AND ss2.session_id = 'session-123'
  AND ss1.sequence_num = 498
  AND ss2.sequence_num = 502;

-- Find state changes (dedup)
SELECT state_type, state_hash, COUNT(*) as occurrences
FROM state_snapshots
WHERE session_id = 'session-123'
GROUP BY state_type, state_hash
HAVING COUNT(*) > 1;

-- ============================================================================
-- SEARCH
-- ============================================================================

-- Full-text search in events
SELECT 
    e.id,
    e.event_type,
    e.name,
    e.sequence_num,
    snippet(events_fts, 2, '>>>', '<<<', '...', 30) as matched_text
FROM events e
JOIN events_fts ON e.rowid = events_fts.rowid
WHERE events_fts MATCH 'error timeout'
  AND e.session_id = 'session-123'
ORDER BY e.sequence_num;

-- Search sessions by name/description
SELECT 
    s.id,
    s.name,
    s.agent_type,
    s.started_at,
    snippet(sessions_fts, 0, '>>>', '<<<', '...', 30) as matched_name
FROM sessions s
JOIN sessions_fts ON s.rowid = sessions_fts.rowid
WHERE sessions_fts MATCH 'debugging session'
ORDER BY s.started_at DESC
LIMIT 10;

-- Search in JSON data field
SELECT e.id, e.event_type, e.name, e.data
FROM events e
WHERE e.session_id = 'session-123'
  AND e.data LIKE '%"model":"gpt-4"%'
ORDER BY e.sequence_num;

-- ============================================================================
-- SESSION COMPARISON
-- ============================================================================

-- Compare two sessions event by event
SELECT 
    e1.sequence_num,
    e1.event_type as s1_type,
    e1.name as s1_name,
    e1.status as s1_status,
    e2.event_type as s2_type,
    e2.name as s2_name,
    e2.status as s2_status,
    CASE 
        WHEN e1.event_type != e2.event_type THEN 'type_mismatch'
        WHEN e1.name != e2.name THEN 'name_mismatch'
        WHEN e1.status != e2.status THEN 'status_mismatch'
        ELSE 'match'
    END as comparison
FROM events e1
FULL OUTER JOIN events e2 
    ON e1.sequence_num = e2.sequence_num
    AND e1.session_id = 'session-123'
    AND e2.session_id = 'session-456'
ORDER BY COALESCE(e1.sequence_num, e2.sequence_num);

-- Compare token usage between sessions
SELECT 
    s1.id as session1_id,
    s1.total_tokens as session1_tokens,
    s2.id as session2_id,
    s2.total_tokens as session2_tokens,
    s2.total_tokens - s1.total_tokens as token_diff
FROM sessions s1
CROSS JOIN sessions s2
WHERE s1.id = 'session-123' AND s2.id = 'session-456';

-- ============================================================================
-- ANALYTICS
-- ============================================================================

-- Token usage by model
SELECT 
    json_extract(data, '$.model') as model,
    SUM(input_tokens) as total_input,
    SUM(output_tokens) as total_output,
    COUNT(*) as call_count
FROM events
WHERE session_id = 'session-123'
  AND event_type = 'llm_call'
GROUP BY model
ORDER BY total_input + total_output DESC;

-- Event duration distribution
SELECT 
    event_type,
    COUNT(*) as count,
    AVG(duration_ms) as avg_duration,
    MIN(duration_ms) as min_duration,
    MAX(duration_ms) as max_duration
FROM events
WHERE session_id = 'session-123'
  AND duration_ms IS NOT NULL
GROUP BY event_type;

-- Error rate by event type
SELECT 
    event_type,
    COUNT(*) as total,
    SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failed,
    ROUND(100.0 * SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) / COUNT(*), 2) as error_rate
FROM events
WHERE session_id = 'session-123'
GROUP BY event_type;

-- Session timeline gaps (idle time detection)
SELECT 
    e1.sequence_num as after_seq,
    e2.sequence_num as before_seq,
    e2.timestamp - e1.timestamp as gap_ms
FROM events e1
JOIN events e2 ON e1.session_id = e2.session_id 
    AND e1.sequence_num + 1 = e2.sequence_num
WHERE e1.session_id = 'session-123'
  AND (e2.timestamp - e1.timestamp) > 5000  -- gaps > 5 seconds
ORDER BY gap_ms DESC;

-- ============================================================================
-- BOOKMARKS AND NAVIGATION
-- ============================================================================

-- Get bookmarks for session
SELECT 
    b.id,
    b.name,
    b.description,
    b.color,
    b.sequence_num,
    e.event_type,
    e.name as event_name
FROM session_bookmarks b
JOIN events e ON b.event_id = e.id
WHERE b.session_id = 'session-123'
ORDER BY b.sequence_num;

-- ============================================================================
-- RETENTION AND CLEANUP
-- ============================================================================

-- Find sessions ready for archival
SELECT id, name, started_at, total_events, total_tokens
FROM sessions
WHERE status IN ('completed', 'cancelled')
  AND ended_at < strftime('%s', 'now', '-7 days') * 1000
ORDER BY started_at;

-- Find sessions ready for deletion
SELECT id, name, started_at
FROM sessions
WHERE status IN ('completed', 'cancelled', 'failed')
  AND ended_at < strftime('%s', 'now', '-30 days') * 1000
ORDER BY started_at;

-- Get total storage used
SELECT 
    COUNT(DISTINCT s.id) as session_count,
    SUM(s.total_events) as total_events,
    SUM(b.content_size_bytes) as total_blob_bytes,
    COUNT(b.id) as blob_count
FROM sessions s
LEFT JOIN events e ON s.id = e.session_id
LEFT JOIN event_blobs b ON e.id = b.event_id;

-- Storage by session (top consumers)
SELECT 
    s.id,
    s.name,
    s.total_events,
    COALESCE(SUM(b.content_size_bytes), 0) as blob_bytes,
    ROUND(COALESCE(SUM(b.content_size_bytes), 0) / 1024.0 / 1024.0, 2) as blob_mb
FROM sessions s
LEFT JOIN events e ON s.id = e.session_id
LEFT JOIN event_blobs b ON e.id = b.event_id
GROUP BY s.id
ORDER BY blob_bytes DESC
LIMIT 10;
