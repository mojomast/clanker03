# Architecture Overview

This document describes the architecture of AgentReplay.

## System Overview

```
┌─────────────────────────────────────────────────────────────────────┐
│                           AgentReplay                               │
├─────────────────────────────────────────────────────────────────────┤
│                                                                     │
│  ┌─────────────┐     ┌─────────────┐     ┌─────────────────────┐   │
│  │   SDK       │────▶│    API      │────▶│    PostgreSQL       │   │
│  │  (Python)   │     │  (FastAPI)  │     │    (Storage)        │   │
│  └─────────────┘     └──────┬──────┘     └─────────────────────┘   │
│                             │                                       │
│                             │                                       │
│                      ┌──────▼──────┐                               │
│                      │     Web     │                               │
│                      │   (React)   │                               │
│                      └─────────────┘                               │
│                                                                     │
└─────────────────────────────────────────────────────────────────────┘
```

## Components

### 1. Python SDK (`packages/sdk-python`)

The SDK provides a developer-friendly API for recording agent sessions.

**Key Files:**

| File | Purpose |
|------|---------|
| `client.py` | HTTP client for API communication |
| `session.py` | Session and context managers |
| `types.py` | Pydantic models for data types |
| `integrations/langchain.py` | LangChain callback handler |

**Responsibilities:**

- Create and manage recording sessions
- Record LLM calls, tool calls, and state changes
- Buffer events and batch upload to API
- Provide context managers for clean resource handling

**Event Buffering:**

```python
# Events are buffered and flushed in batches
_flush_threshold = 10  # Flush after 10 events
```

### 2. API Server (`packages/api`)

FastAPI backend that handles session and event storage.

**Key Files:**

| File | Purpose |
|------|---------|
| `main.py` | FastAPI app configuration |
| `routes/sessions.py` | Session endpoints |
| `routes/events.py` | Event endpoints |
| `db/models.py` | SQLAlchemy models |
| `schemas/` | Pydantic request/response schemas |

**Endpoints:**

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/v1/sessions` | POST | Create session |
| `/v1/sessions` | GET | List sessions |
| `/v1/sessions/{id}` | GET | Get session |
| `/v1/sessions/{id}/events` | POST | Create events |
| `/v1/sessions/{id}/events` | GET | List events |
| `/health` | GET | Health check |

### 3. Web UI (`packages/web`)

React/Vite frontend for viewing and analyzing sessions.

**Key Components:**

| Component | Purpose |
|-----------|---------|
| `HomePage` | Session list view |
| `SessionPage` | Session detail view |
| `Timeline` | Event timeline navigation |
| `EventDetail` | Single event details |
| `StateInspector` | Agent state viewer |

**Features:**

- Browse all sessions
- Navigate through event timeline
- Inspect LLM prompts and responses
- View tool call inputs/outputs
- Examine agent state at any point

### 4. PostgreSQL Database

Primary data store for sessions and events.

---

## Data Flow

### Recording Flow

```
┌─────────┐    ┌─────────┐    ┌─────────┐    ┌────────────┐
│  Agent  │───▶│   SDK   │───▶│   API   │───▶│ PostgreSQL │
│ (LLM)   │    │ Session │    │ Events  │    │  Storage   │
└─────────┘    └─────────┘    └─────────┘    └────────────┘
                    │
                    ▼
              Event Buffer
              (10 events)
```

1. Agent executes (LLM call, tool call, etc.)
2. SDK records event in session
3. Events are buffered locally
4. Buffer flushes to API when full or session ends
5. API stores events in PostgreSQL

### Viewing Flow

```
┌─────────┐    ┌─────────┐    ┌────────────┐
│   Web   │───▶│   API   │───▶│ PostgreSQL │
│   UI    │    │ Queries │    │  Storage   │
└─────────┘    └─────────┘    └────────────┘
```

1. User opens session in Web UI
2. UI requests session and events from API
3. API queries PostgreSQL
4. Data rendered in timeline and detail views

---

## Database Schema

### Sessions Table

```sql
CREATE TABLE sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    agent_name VARCHAR(255) NOT NULL,
    framework VARCHAR(50) NOT NULL,
    started_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    ended_at TIMESTAMP WITH TIME ZONE,
    status VARCHAR(20) NOT NULL DEFAULT 'recording',
    root_decision_id UUID,
    tags TEXT[],
    metadata JSONB NOT NULL DEFAULT '{}',
    total_decisions INTEGER NOT NULL DEFAULT 0,
    total_tokens INTEGER NOT NULL DEFAULT 0,
    total_duration_ms INTEGER
);

CREATE INDEX idx_sessions_tenant ON sessions(tenant_id);
CREATE INDEX idx_sessions_started ON sessions(started_at DESC);
```

### Decisions Table

```sql
CREATE TABLE decisions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    parent_id UUID REFERENCES decisions(id),
    sequence_number INTEGER NOT NULL,
    type VARCHAR(20) NOT NULL,
    timestamp TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    duration_ms INTEGER,
    input JSONB,
    output JSONB,
    state_snapshot_id UUID,
    state_delta_id UUID,
    llm_metadata JSONB,
    tool_metadata JSONB,
    child_ids UUID[] NOT NULL DEFAULT '{}',
    is_branch_point BOOLEAN NOT NULL DEFAULT false,
    
    UNIQUE(session_id, sequence_number)
);

CREATE INDEX idx_decisions_session ON decisions(session_id, sequence_number);
```

### Entity Relationship

```
sessions 1 ──────< decisions
    │                   │
    │                   │
    └─── total_decisions│
        total_tokens    │
        total_duration_ms
                        │
                        └─── self-referential (parent_id)
```

---

## Event Types

| Type | Description | Metadata |
|------|-------------|----------|
| `llm_call` | LLM API invocation | `llm_metadata` (model, tokens) |
| `tool_call` | Tool/function execution | `tool_metadata` (tool_name, success) |
| `state_change` | Agent state update | `input` contains state |
| `checkpoint` | Execution marker | `name` identifies checkpoint |

---

## Deployment Options

### Docker Compose (Development)

```yaml
services:
  postgres:
    image: postgres:16-alpine
    environment:
      POSTGRES_DB: agentreplay
      POSTGRES_USER: replay
      POSTGRES_PASSWORD: replay
    ports: ["5432:5432"]

  api:
    build: ./packages/api
    ports: ["3000:3000"]
    depends_on: [postgres]

  web:
    build: ./packages/web
    ports: ["5173:5173"]
    depends_on: [api]
```

### Production Considerations

1. **API Server**
   - Deploy behind a reverse proxy (nginx, Cloudflare)
   - Use Gunicorn with Uvicorn workers
   - Enable connection pooling for PostgreSQL

2. **Database**
   - Use managed PostgreSQL (RDS, Cloud SQL, Neon)
   - Enable connection pooling (PgBouncer)
   - Configure backups and replication

3. **Web UI**
   - Build static assets: `npm run build`
   - Serve from CDN or static hosting
   - Configure API endpoint via environment variable

4. **Security**
   - Add authentication layer
   - Enable TLS/SSL
   - Implement rate limiting
   - Add input validation

---

## Technology Stack

| Layer | Technology |
|-------|------------|
| SDK | Python 3.11+, httpx, Pydantic |
| API | FastAPI, SQLAlchemy, Alembic |
| Database | PostgreSQL 16 |
| Web UI | React 18, TypeScript, Vite |
| Deployment | Docker, Docker Compose |

---

## Future Enhancements

### Planned Features

1. **WebSocket Streaming** - Real-time event streaming
2. **Time-Travel Debugging** - Re-execute from any point
3. **Branching** - Explore alternative decision paths
4. **Search** - Full-text search across sessions
5. **Analytics** - Cost analysis, performance metrics
6. **Authentication** - API keys, OAuth integration

### Scalability

1. **Horizontal Scaling**
   - Stateless API servers behind load balancer
   - Session affinity not required

2. **Database Scaling**
   - Read replicas for queries
   - Partitioning by tenant or time
   - Archival for old sessions

3. **Event Streaming**
   - Replace polling with WebSocket
   - Consider Kafka for high-volume ingestion
