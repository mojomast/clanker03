# AgentReplay - Time-Travel Debugger for AI Agents

## Quick Start

```bash
npm install
npx tsc
node dist/example.js
```

## Files

| File | Purpose |
|------|---------|
| `schema.sql` | Complete database schema with indexes |
| `DATA_DESIGN.md` | Design decisions and rationale |
| `queries.sql` | Common query patterns |
| `store.ts` | TypeScript API for data access |
| `types.ts` | TypeScript type definitions |
| `example.ts` | Usage example |

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                      AgentReplay API                        │
├─────────────────────────────────────────────────────────────┤
│  Session Management  │  Event Recording  │  Replay Control  │
├─────────────────────────────────────────────────────────────┤
│                       store.ts (API)                        │
├─────────────────────────────────────────────────────────────┤
│              SQLite (WAL mode) + FTS5 Search                │
├─────────────────────────────────────────────────────────────┤
│  sessions  │  events  │  event_blobs  │  state_snapshots    │
└─────────────────────────────────────────────────────────────┘
```

## Key Design Decisions

### 1. Separate Blob Storage
Large content (prompts, responses) stored in `event_blobs` table enables:
- Fast pagination without loading large content
- Optional gzip compression
- Lazy loading on user inspection

### 2. Sequence Numbers for Ordering
`sequence_num` provides deterministic ordering independent of timestamps:
- Handles clock skew
- Enables gap detection
- Supports cursor-based pagination

### 3. Pre-computed Aggregations
Session-level stats maintained via triggers:
- `total_events`, `total_tokens`
- Enables fast session list queries

### 4. Delta State Snapshots
State can reference a base snapshot for space efficiency:
```sql
base_snapshot_id → previous snapshot
is_delta = true
```

## Performance Characteristics

| Operation | Complexity | Notes |
|-----------|------------|-------|
| Get event by ID | O(log n) | Primary key lookup |
| Timeline pagination | O(log n + k) | Composite index on (session_id, sequence_num) |
| Full-text search | O(n) | FTS5 inverted index |
| State reconstruction | O(log n) | Index on (session_id, sequence_num) |

## Scaling Path

```
SQLite (dev)
    ↓
PostgreSQL + JSONB (production)
    ↓
PostgreSQL + TimescaleDB (high volume)
    ↓
PostgreSQL + S3 (blob offload)
```
