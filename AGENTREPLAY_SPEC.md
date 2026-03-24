# AgentReplay - Complete Project Specification

> **Time-travel debugger for AI agents** - Record, replay, and step through agent decision chains.
> 
> "Chrome DevTools for AI agents"

---

## Table of Contents

1. [Overview](#1-overview)
2. [System Architecture](#2-system-architecture)
3. [Data & Storage](#3-data--storage)
4. [APIs and Integration Points](#4-apis-and-integration-points)
5. [UX & Product Flows](#5-ux--product-flows)
6. [Infrastructure & Operations](#6-infrastructure--operations)
7. [MVP Scope & Roadmap](#7-mvp-scope--roadmap)
8. [Risks & Mitigations](#8-risks--mitigations)
9. [Parallel Subagent Work Plan](#9-parallel-subagent-work-plan)
10. [Implementation-Ready Tasks](#10-implementation-ready-tasks)
11. [Design Decisions Log](#11-design-decisions-log)

---

## 1. Overview

### Project Name
**AgentReplay**

### One-Liner
Time-travel debugger for AI agents - record sessions, replay step-by-step, and understand why your agent made every decision.

### Target Users
- **Primary**: Developers building AI agents with LangChain, AutoGPT, CrewAI, or custom frameworks
- **Secondary**: ML engineers evaluating agent behavior, QA teams testing agent reliability
- **Tertiary**: Researchers studying agent decision-making patterns

### Primary Use Cases
1. **Debug unexpected behavior** - "Why did my agent do X instead of Y?"
2. **Incident forensics** - Reconstruct what happened when an agent failed in production
3. **Compare executions** - Why did this run succeed while another failed?
4. **Create reproducible tests** - Export session as test case

### Why This Is Worth Building Now

| Signal | Evidence |
|--------|----------|
| **"Not knowing what agents did"** is #1 developer complaint | Research Phase 1 findings |
| MCP explosion (19,605 repos) shows agent tooling demand | GitHub trending |
| Multi-agent frameworks hitting complexity limits | LangGraph, CrewAI, AutoGen all growing |
| No dominant solution for session replay | LangSmith has tracing, not time-travel |
| Browser DevTools proved the mental model | Developers already understand step-through debugging |

### Success Metrics
| Metric | Target |
|--------|--------|
| Time to first insight | < 5 minutes from recording to locating decision |
| Bug reproduction rate | >80% of users find their issue |
| NPS | >30 in alpha |
| Weekly active users | 100+ in first month |

---

## 2. System Architecture

### High-Level Architecture

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                              CLIENT LAYER                                    │
│  ┌─────────────────────────────────────────────────────────────────────┐   │
│  │                     Timeline UI (React)                              │   │
│  │  [Session List] [Timeline View] [State Inspector] [Diff Viewer]     │   │
│  └─────────────────────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────────────────────┘
                                      │
                                      ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                               API GATEWAY                                    │
│                    (REST + WebSocket for live streaming)                     │
└─────────────────────────────────────────────────────────────────────────────┘
                                      │
                    ┌─────────────────┼─────────────────┐
                    ▼                 ▼                 ▼
┌──────────────────────┐  ┌──────────────────────┐  ┌──────────────────────┐
│   RECORDING SERVICE   │  │    REPLAY SERVICE    │  │   SESSION SERVICE    │
│                      │  │                      │  │                      │
│ - Intercepts agents  │  │ - Step forward/back  │  │ - CRUD sessions      │
│ - Captures decisions │  │ - State restoration  │  │ - Export/Import      │
│ - Snapshots state    │  │ - Path comparison    │  │ - Search/Filter      │
└──────────────────────┘  └──────────────────────┘  └──────────────────────┘
         │                         │                         │
         └─────────────────────────┼─────────────────────────┘
                                   ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                          STORAGE LAYER                                       │
│  ┌─────────────────┐  ┌─────────────────┐  ┌─────────────────────────────┐ │
│  │ Session Store   │  │ Decision Store  │  │    Object Store (S3/MinIO)  │ │
│  │  (PostgreSQL)   │  │ (PostgreSQL)    │  │    - Large snapshots        │ │
│  │                 │  │                 │  │    - LLM request/response   │ │
│  └─────────────────┘  └─────────────────┘  └─────────────────────────────┘ │
└─────────────────────────────────────────────────────────────────────────────┘
                                   │
                                   ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                        INSTRUMENTATION LAYER                                 │
│  ┌─────────────────────────────────────────────────────────────────────┐   │
│  │                    Agent SDK / Wrappers                              │   │
│  │  [LangChain Tracer] [AutoGPT Hook] [Custom Agent SDK] [OpenAI Proxy]│   │
│  └─────────────────────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────────────────────┘
```

### Main Components

| Component | Responsibility | Tech |
|-----------|---------------|------|
| **SDK (Python/TS)** | In-process recording, wraps agent frameworks | Python, TypeScript |
| **API Gateway** | Auth, rate limiting, routing, WebSocket | FastAPI, Fastify |
| **Session Service** | CRUD sessions, metadata management | Python, Postgres |
| **Recording Service** | Ingest events, state snapshots | Python, Redis, Postgres |
| **Replay Service** | Step navigation, state reconstruction | Python |
| **Web UI** | Timeline visualization, state inspector | React, TypeScript, Vite |
| **Object Store** | Large blobs (prompts, responses, snapshots) | S3/MinIO |

### Data Flow: Recording

```
Agent Execution → Instrumentation Layer → DecisionEvent → Recording Service
                                                              ↓
                                         ┌────────────────────┼────────────────────┐
                                         ↓                    ↓                    ↓
                                   Write Decision     Store Large Blob    Broadcast via WS
                                   (Postgres)         (Object Store)      (Live Viewers)
```

### Data Flow: Replay

```
UI → Replay API → Replay Service → Load Decision → Reconstruct State → Return to UI
                                      (Postgres)      (Snapshot + Deltas)
```

### Tech Stack

| Layer | Technology | Rationale |
|-------|------------|-----------|
| **Backend** | Python + FastAPI | Async, matches agent ecosystem, OpenAPI |
| **Database** | SQLite (dev) / PostgreSQL (prod) | JSONB, indexes, proven |
| **Object Store** | MinIO (dev) / S3 (prod) | Large blobs, cheap |
| **Cache** | Redis | Session state, replay cursors |
| **Frontend** | React + TypeScript + Vite | Fast dev, type safety |
| **Timeline Viz** | D3.js or React-chrono | Branching visualization |
| **Code Editor** | Monaco Editor | Syntax highlighting for LLM I/O |

---

## 3. Data & Storage

### Core Data Models

```sql
-- Session: One agent execution
CREATE TABLE sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  agent_name VARCHAR(255) NOT NULL,
  framework VARCHAR(50) NOT NULL,  -- langchain, autogpt, custom
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at TIMESTAMPTZ,
  status VARCHAR(20) NOT NULL DEFAULT 'recording',
  root_decision_id UUID,
  tags TEXT[],
  metadata JSONB DEFAULT '{}',
  
  -- Pre-computed stats
  total_decisions INT DEFAULT 0,
  total_tokens INT DEFAULT 0,
  total_duration_ms INT
);

-- Decision: One decision point in agent execution
CREATE TABLE decisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  parent_id UUID REFERENCES decisions(id),
  sequence_number INT NOT NULL,
  
  type VARCHAR(20) NOT NULL,  -- llm_call, tool_call, state_change, checkpoint
  timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  duration_ms INT,
  
  input JSONB,
  output JSONB,
  
  state_snapshot_id UUID,  -- Reference to full snapshot
  state_delta_id UUID,     -- Reference to delta from parent
  
  llm_metadata JSONB,      -- model, tokens, temperature
  tool_metadata JSONB,     -- tool_name, success, error
  
  child_ids UUID[] DEFAULT '{}',
  is_branch_point BOOLEAN DEFAULT FALSE,
  
  UNIQUE(session_id, sequence_number)
);

-- State Snapshot: Full agent state at a point
CREATE TABLE state_snapshots (
  id UUID PRIMARY KEY,
  decision_id UUID REFERENCES decisions(id),
  
  storage_type VARCHAR(10) NOT NULL,  -- inline, object_store
  inline_data JSONB,                  -- For small state (<1MB)
  object_key TEXT,                    -- S3 key for large state
  compressed_size INT,
  
  summary JSONB NOT NULL,  -- Quick access metadata
  content_hash TEXT NOT NULL
);

-- Indexes for performance
CREATE INDEX idx_decisions_session ON decisions(session_id, sequence_number);
CREATE INDEX idx_sessions_tenant ON sessions(tenant_id);
CREATE INDEX idx_sessions_started ON sessions(started_at DESC);
```

### Storage Decisions

| Data Type | Storage | Rationale |
|-----------|---------|-----------|
| Session metadata | PostgreSQL | Relational queries, indexing |
| Decision events | PostgreSQL + JSONB | Flexible schema, fast pagination |
| Large prompts/responses | Object Store (S3/MinIO) | Cost-effective for blobs |
| State snapshots | Hybrid: inline <1MB, object store >1MB | Balance speed vs cost |
| Search index | PostgreSQL FTS or dedicated (future) | Full-text search across sessions |

### Query Patterns

```sql
-- Timeline navigation (most common)
SELECT id, type, timestamp, duration_ms, input, output
FROM decisions
WHERE session_id = $1
ORDER BY sequence_number
LIMIT 100 OFFSET $2;

-- State at specific decision
SELECT state FROM state_snapshots WHERE decision_id = $1;

-- Session list with filters
SELECT * FROM sessions
WHERE tenant_id = $1
  AND status = 'completed'
  AND started_at > $2
ORDER BY started_at DESC
LIMIT 50;
```

### Handling Large Sessions (10K+ events)

1. **Cursor pagination** - Never load all events at once
2. **Lazy blob loading** - Load metadata first, content on demand
3. **Delta compression** - Store state deltas, not full snapshots
4. **Streaming export** - JSONL.gz for large exports

---

## 4. APIs and Integration Points

### Instrumentation SDK (Python)

```python
from agentreplay import AgentReplayClient, Session

# Initialize client
client = AgentReplayClient(
    endpoint="http://localhost:3000",
    api_key="ar_live_xxx"
)

# Start recording session
with client.session(name="customer_support_run") as session:
    
    # Record LLM call
    with session.llm_call(model="gpt-4", prompt=messages) as llm:
        response = openai.chat.completions.create(...)
        llm.resolve(response, tokens={"prompt": 100, "completion": 50})
    
    # Record tool call
    with session.tool_call("search_knowledge_base", args={"query": "..."}) as tool:
        result = knowledge_base.search(...)
        tool.resolve(result)
    
    # Record state change
    session.record_state({"memory": agent.memory, "context": agent.context})
    
    # Create checkpoint
    session.checkpoint("after_initial_query")

# Session auto-saved on context exit
```

### Core Service REST API

```
POST   /v1/sessions                    # Create session
GET    /v1/sessions                    # List sessions
GET    /v1/sessions/{id}               # Get session details
DELETE /v1/sessions/{id}               # Delete session

POST   /v1/sessions/{id}/events        # Ingest events
GET    /v1/sessions/{id}/events        # List events (paginated)
GET    /v1/events/{id}                 # Get event details

GET    /v1/sessions/{id}/timeline      # Get timeline summary
GET    /v1/sessions/{id}/state?at={id} # Get state at decision

POST   /v1/sessions/{id}/replay        # Navigate replay
GET    /v1/sessions/{id}/export        # Export session
POST   /v1/sessions/import             # Import session

WS     /v1/sessions/{id}/live          # Real-time event stream
```

### Key API Request/Response Shapes

```typescript
// Create Session
POST /v1/sessions
{
  "agentId": "customer_support_v1",
  "name": "Test refund flow",
  "tags": ["testing", "refund"],
  "metadata": {"environment": "staging"}
}

Response 201:
{
  "sessionId": "01ARZ3NDEKTSV4RRFFQ69G5FAV",
  "ingestUrl": "wss://api.agentreplay.io/v1/sessions/01AR.../events"
}

// Record Event
POST /v1/sessions/{id}/events
{
  "events": [{
    "type": "llm_call",
    "name": "generate_response",
    "timestamp": "2024-01-15T10:30:00.123456Z",
    "input": {"messages": [...]},
    "output": {"content": "..."},
    "durationMs": 1234,
    "llmMetadata": {
      "model": "gpt-4",
      "tokens": {"prompt": 100, "completion": 50}
    }
  }]
}

// Replay Navigation
POST /v1/sessions/{id}/replay
{
  "direction": "next",
  "fromEventId": "evt_123"
}

Response:
{
  "eventId": "evt_124",
  "sequence": 24,
  "event": { ... },
  "state": {"memory": [...], "context": {...}},
  "navigation": {
    "prevId": "evt_123",
    "nextId": "evt_125"
  }
}
```

### Framework Integrations

#### LangChain (Priority 1)

```python
from agentreplay.integrations.langchain import AgentReplayCallback

# Drop-in callback
tracer = AgentReplayCallback(session_name="my_agent")
agent = initialize_agent(tools, llm, callbacks=[tracer])
agent.run("What is the weather?")
```

#### OpenAI Proxy (Priority 2)

```python
from agentreplay import patch_openai

patch_openai()  # Monkey-patches openai module

# All calls now auto-captured
response = openai.ChatCompletion.create(...)
```

#### Custom Agents (Priority 3)

```python
from agentreplay import instrument, tool

@instrument(name="decision_point")
def make_decision(context):
    ...

@tool("search")
def search_tool(query):
    ...
```

---

## 5. UX & Product Flows

### Primary User Journeys

#### Journey 1: First Recording (Target: < 3 minutes)

```
1. Install SDK: pip install agentreplay
2. Add to agent: from agentreplay.integrations.langchain import AgentReplayCallback
3. Run agent: callbacks=[AgentReplayCallback()]
4. View trace: agentreplay serve trace.json
```

#### Journey 2: Debug Unexpected Behavior

```
1. Open session from list
2. Scan timeline for anomalies (errors highlighted)
3. Click suspicious decision
4. Inspect input/output/state
5. Compare with successful session
6. Identify root cause
```

#### Journey 3: Compare Executions

```
1. Select two sessions
2. Side-by-side timeline view
3. System highlights divergences
4. Inspect diff at branch point
5. Understand why paths diverged
```

### Key Screens

#### 1. Session Dashboard
```
┌─────────────────────────────────────────────────────────────────┐
│  Sessions                                                       │
│  ─────────────────────────────────────────────────────────────  │
│  ● RECORDING  customer_support • 00:42 • 12 turns               │
│                                                                 │
│  TODAY                                                          │
│  ⚠ March 24, 2:30 PM • "Wrong refund info" • 23 turns          │
│  ✓ March 24, 11:00 AM • "Normal session" • 45 turns            │
│                                                                 │
│  [▶ New Recording]  [Compare Sessions]  [Import]                │
└─────────────────────────────────────────────────────────────────┘
```

#### 2. Timeline Replay View
```
┌─────────────────────────────────────────────────────────────────┐
│  [⏮] [⏪] [▶] [⏩] [⏭]     Speed: [1x ▼]                       │
│  ━━━━━━━━━━━━━━━━●━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━  Turn 7/23    │
│                                                                 │
│  ┌─ TURNS ─────────────────────────────────────────────────┐   │
│  │ ▶ Turn 6  Agent: [TOOL] check_policy(section: "used")   │   │
│  │ ● Turn 7  Agent: ⚠ "Used items cannot be returned" ❌   │   │
│  │            └── 🔴 Confidence: 0.72 (unusually low)       │   │
│  │ ▶ Turn 8  User: "But your website says..."              │   │
│  └─────────────────────────────────────────────────────────┘   │
│                                                                 │
│  ┌─ STATE INSPECTOR ───────────────────────────────────────┐   │
│  │ memory: [...]    context: {...}    variables: {...}      │   │
│  └─────────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────────┘
```

#### 3. Decision Detail View
```
┌─────────────────────────────────────────────────────────────────┐
│  Turn 7: Agent Response                              ⚠ Review  │
│  ═══════════════════════════════════════════════════════════════│
│                                                                 │
│  INPUT CONTEXT:                                                 │
│  User Message: "Can I return used items?"                       │
│                                                                 │
│  AGENT REASONING:                                               │
│  "I found conflicting information:                             │
│   - Doc 1 says 14 days for used items                          │
│   - Doc 2 says used items cannot be returned                   │
│   I'll go with Doc 2 since it's more explicit."                │
│                                                                 │
│  ⚠ Issue: Agent chose outdated document                        │
│                                                                 │
│  OUTPUT:                                                        │
│  Response: "Used items cannot be returned"                      │
│  Confidence: 0.72 ⚠ (below threshold 0.8)                       │
└─────────────────────────────────────────────────────────────────┘
```

### UX Principles

1. **Time to value < 3 minutes** - From install to first recording
2. **Zero configuration** - Auto-detect framework, sensible defaults
3. **Visual before textual** - Timeline visualization first, details on click
4. **Highlight anomalies** - Errors and low confidence prominently marked
5. **Compare, don't just view** - Diff tools built-in

---

## 6. Infrastructure & Operations

### Deployment Options

| Mode | Components | Use Case |
|------|------------|----------|
| **Local** | SQLite + file storage | Development, single-user |
| **Self-hosted** | Docker Compose + Postgres + MinIO | Teams, privacy-focused |
| **SaaS** | Kubernetes + RDS + S3 | General availability |

### Local Development

```yaml
# docker-compose.yml
services:
  postgres:
    image: postgres:16-alpine
    environment:
      POSTGRES_DB: agentreplay
      POSTGRES_USER: replay
      POSTGRES_PASSWORD: replay
    ports: ["5432:5432"]

  minio:
    image: minio/minio
    command: server /data --console-address ":9001"
    ports: ["9000:9000", "9001:9001"]

  api:
    build: .
    ports: ["3000:3000"]
    environment:
      DATABASE_URL: postgres://replay:replay@postgres:5432/agentreplay
      S3_ENDPOINT: http://minio:9000

  web:
    build: ./packages/web
    ports: ["5173:5173"]
```

### Production Architecture

```
                    ┌─────────────┐
                    │  Cloudflare │
                    │   (CDN/DDoS)│
                    └──────┬──────┘
                           │
                    ┌──────▼──────┐
                    │  Load       │
                    │  Balancer   │
                    └──────┬──────┘
                           │
        ┌──────────────────┼──────────────────┐
        ▼                  ▼                  ▼
   ┌─────────┐       ┌─────────┐       ┌─────────┐
   │ API #1  │       │ API #2  │       │ API #3  │
   └────┬────┘       └────┬────┘       └────┬────┘
        │                  │                  │
        └──────────────────┼──────────────────┘
                           │
              ┌────────────┴────────────┐
              ▼                         ▼
       ┌─────────────┐           ┌─────────────┐
       │  Postgres   │           │     S3      │
       │  (Primary + │           │  (Sessions) │
       │   Replicas) │           │             │
       └─────────────┘           └─────────────┘
```

### CI/CD Pipeline

```yaml
# GitHub Actions
jobs:
  lint-test:
    - npm run lint
    - npm run typecheck
    - npm run test:unit
    - npm run test:integration

  build:
    - docker build -t agentreplay/api:$SHA
    - docker push ghcr.io/agentreplay/api:$SHA

  deploy-staging:
    - kubectl set image deployment/api agentreplay/api:$SHA
    - Run smoke tests

  deploy-prod:
    - Manual approval gate
    - Blue-green deployment
```

### Observability

| Layer | Tool | Purpose |
|-------|------|---------|
| Metrics | Prometheus + Grafana | Request latency, error rates, storage growth |
| Logging | Pino → Loki | Structured logs, search |
| Tracing | OpenTelemetry → Jaeger | Request flow debugging |
| Alerts | Alertmanager | Error rate spikes, storage limits |

### Key Metrics

```yaml
Business:
  - sessions_created_total
  - events_ingested_total
  - sessions_replayed_total

Technical:
  - http_request_duration_seconds{quantile="0.99"}
  - db_query_duration_seconds
  - storage_bytes_used
```

### Security Model

| Layer | Implementation |
|-------|----------------|
| **Authentication** | API keys (SDK) + JWT (web) |
| **Authorization** | RBAC: viewer, developer, admin |
| **Multi-tenancy** | Row-level security in Postgres |
| **Data isolation** | Tenant ID on all queries |
| **Encryption** | TLS in transit, AES-256 at rest |
| **PII handling** | Configurable redaction, retention policies |

---

## 7. MVP Scope & Roadmap

### v0.1 MVP (4-6 weeks)

**Scope:**
| Feature | Description |
|---------|-------------|
| LangChain recording | Callback handler captures LLM + tool calls |
| Basic replay | Step forward/backward through decisions |
| Timeline UI | Horizontal timeline with event markers |
| State viewer | JSON viewer for state at each decision |
| CLI | `agentreplay record` / `agentreplay serve` |
| Local storage | SQLite for single-user dev |

**Non-Goals for v0.1:**
- Multi-framework support (LangChain only)
- Cloud/hosted version
- Real-time streaming
- Session editing/branching
- Team collaboration
- Advanced search

### v0.2 (6-10 weeks post-MVP)

| Feature | Rationale |
|---------|-----------|
| State diff viewer | MVP will show need for comparison |
| Search/filter traces | Long traces need navigation |
| AutoGPT support | User requests |
| VS Code extension | Stay in IDE |
| Export as test | Turn trace into reproducible test |

### v1.0 (6-9 months)

| Feature | Description |
|---------|-------------|
| Multi-agent recording | Parallel agent sessions |
| Real-time streaming | Live debugging |
| Branching replay | Resume from middle with modifications |
| Mock recording | Replace external calls with recorded responses |
| Cloud version | SaaS with team management |
| SOC 2 compliance | Enterprise-ready |

### Phased Rollout

```
Weeks 1-4:   Alpha (10-20 friendly users)
Weeks 5-8:   Beta (100-200 early adopters)
Week 9+:     GA (public launch)
```

---

## 8. Risks & Mitigations

### Critical Risks

| Risk | Mitigation |
|------|------------|
| **Non-deterministic replay** - LLM outputs differ on replay | Capture exact outputs during recording; replay from cache, never re-invoke. Make this explicit: "Replay shows what happened, not what would happen." |
| **State serialization hell** - Complex agent state hard to capture | Start with LangChain only. Define explicit "recordable boundary." Fail loudly when state is unserializable. |

### High Risks

| Risk | Mitigation |
|------|------------|
| **Competitors ship first** - LangSmith, Arize could add replay | Build framework-agnostic SDK. Differentiate on UX quality, not just features. Open-source core for community trust. |
| **Integration friction** - If not drop-in, adoption drops 80% | Must be 1-2 lines of code. Auto-detect framework. Provide decorators/hooks for popular frameworks. |
| **External API calls during replay** | Build mock recording/playback as core feature. Allow marking which calls to mock. |

### Medium Risks

| Risk | Mitigation |
|------|------------|
| **Recording overhead** | Target <5% latency overhead. Async event submission. |
| **Framework API churn** | Semantic versioning. Support N-2 minor versions. Abstraction layer for framework adapters. |
| **Niche TAM** | Target high-value use cases: incident forensics, compliance audits, agent evaluation. |

### Kill Criteria

**Abandon if:**
- Can't achieve deterministic replay in 3 months
- Framework vendor ships native session replay
- Recording overhead >15% after optimization

**Pivot if (within 6 months):**
- <100 weekly active users
- >50% of support tickets are "replay doesn't match reality"
- NPS <20

---

## 9. Parallel Subagent Work Plan

### Workstream Overview

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                    PARALLEL WORKSTREAMS                                      │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                              │
│  WORKSTREAM 1        WORKSTREAM 2        WORKSTREAM 3        WORKSTREAM 4   │
│  ┌───────────┐      ┌───────────┐      ┌───────────┐      ┌───────────┐    │
│  │   SDK     │      │   API     │      │    UI     │      │   INFRA   │    │
│  │  Layer    │      │  Backend  │      │  Frontend │      │   & Ops   │    │
│  └─────┬─────┘      └─────┬─────┘      └─────┬─────┘      └─────┬─────┘    │
│        │                  │                  │                  │          │
│        └──────────────────┴──────────────────┴──────────────────┘          │
│                              │                                              │
│                              ▼                                              │
│                    ┌─────────────────┐                                     │
│                    │  INTEGRATION    │                                     │
│                    │     LAYER       │                                     │
│                    └─────────────────┘                                     │
└─────────────────────────────────────────────────────────────────────────────┘
```

### Workstream 1: SDK Layer

**Goal:** Build instrumentation SDK for recording agent sessions

**Inputs/Dependencies:** API contract from Workstream 2

**Outputs:**
- `packages/sdk-python/` - Python SDK
- `packages/sdk-typescript/` - TypeScript SDK
- LangChain integration
- Documentation

**Suggested Subagents:**
- BackendEngineer (Python SDK)
- BackendEngineer (TypeScript SDK)
- IntegrationEngineer (LangChain callback)

**Parallelizable:** SDK and API can proceed in parallel with contract-first development

---

### Workstream 2: API Backend

**Goal:** Build core services for session management and replay

**Inputs/Dependencies:** Data schema decisions

**Outputs:**
- `packages/api/` - FastAPI backend
- Database migrations
- OpenAPI spec
- Integration tests

**Suggested Subagents:**
- BackendEngineer (Session Service)
- BackendEngineer (Replay Service)
- DataEngineer (Schema/Migrations)

**Parallelizable:** Can start immediately with schema definition

---

### Workstream 3: UI Frontend

**Goal:** Build timeline visualization and state inspector

**Inputs/Dependencies:** API endpoints (can use mock data initially)

**Outputs:**
- `packages/web/` - React frontend
- Timeline component
- State inspector
- Diff viewer

**Suggested Subagents:**
- FrontendEngineer (Timeline)
- FrontendEngineer (State Inspector)
- UXEngineer (Design System)

**Parallelizable:** Can start with mock API, integrate later

---

### Workstream 4: Infrastructure & Ops

**Goal:** Build deployment, CI/CD, and observability

**Inputs/Dependencies:** Component architecture

**Outputs:**
- `docker-compose.yml` - Local development
- `k8s/` - Kubernetes manifests
- `.github/workflows/` - CI/CD
- Terraform/CDK for cloud

**Suggested Subagents:**
- InfraEngineer (Docker/Compose)
- InfraEngineer (Kubernetes)
- DevOpsEngineer (CI/CD)

**Parallelizable:** Can proceed entirely in parallel

---

### Integration Layer (Sequential)

**Goal:** Connect all workstreams and validate end-to-end

**Must Run After:** All workstreams complete

**Outputs:**
- E2E tests
- Integration documentation
- Release preparation

**Suggested Subagents:**
- QAEngineer (E2E Tests)
- TechWriter (Documentation)
- ReleaseEngineer (Deployment)

---

### Dependency Graph

```
Week 1-2:
  SDK ─────────────┐
  API ─────────────┼──► Integration (Week 5-6)
  UI ──────────────┤
  INFRA ───────────┘

Parallel Execution:
  - SDK and API define contracts together (Day 1)
  - UI uses mock API until Week 3
  - INFRA sets up base infrastructure (Week 1)
```

---

## 10. Implementation-Ready Tasks

### Backlog (Sized for Coding Agents)

#### SDK Tasks

| ID | Task | Component | Acceptance Criteria |
|----|------|-----------|---------------------|
| SDK-01 | Create Python SDK package structure | `packages/sdk-python/` | `pyproject.toml`, src layout, basic imports work |
| SDK-02 | Implement `AgentReplayClient` class | `packages/sdk-python/agentreplay/` | Client can connect to API, authenticate |
| SDK-03 | Implement `Session` class with context manager | `packages/sdk-python/agentreplay/` | `with client.session() as s:` works, auto-saves on exit |
| SDK-04 | Implement `record_decision()` method | `packages/sdk-python/agentreplay/` | Captures input/output/state, returns event ID |
| SDK-05 | Implement `llm_call()` context manager | `packages/sdk-python/agentreplay/` | Captures LLM metadata, tokens, latency |
| SDK-06 | Implement `tool_call()` context manager | `packages/sdk-python/agentreplay/` | Captures tool name, args, result |
| SDK-07 | Implement LangChain callback handler | `packages/sdk-python/agentreplay/integrations/` | `AgentReplayCallback` works with LangChain agents |
| SDK-08 | Add async support | `packages/sdk-python/agentreplay/` | All methods have async variants |

#### API Tasks

| ID | Task | Component | Acceptance Criteria |
|----|------|-----------|---------------------|
| API-01 | Create FastAPI project structure | `packages/api/` | App runs, health endpoint works |
| API-02 | Implement database connection | `packages/api/` | Postgres connection pool, migrations work |
| API-03 | Create sessions table migration | `packages/api/migrations/` | `sessions` table exists with all columns |
| API-04 | Create decisions table migration | `packages/api/migrations/` | `decisions` table with indexes |
| API-05 | Implement `POST /sessions` endpoint | `packages/api/routes/` | Creates session, returns ID |
| API-06 | Implement `GET /sessions` endpoint | `packages/api/routes/` | Lists sessions with pagination |
| API-07 | Implement `POST /sessions/:id/events` | `packages/api/routes/` | Ingests event batch, returns accepted count |
| API-08 | Implement `GET /sessions/:id/events` | `packages/api/routes/` | Lists events with pagination |
| API-09 | Implement replay navigation endpoint | `packages/api/routes/` | `POST /sessions/:id/replay` returns next/prev state |
| API-10 | Implement WebSocket event streaming | `packages/api/routes/` | Live events streamed to connected clients |

#### UI Tasks

| ID | Task | Component | Acceptance Criteria |
|----|------|-----------|---------------------|
| UI-01 | Create React + Vite project | `packages/web/` | App runs, basic routing works |
| UI-02 | Create session list component | `packages/web/src/components/` | Displays sessions, click to select |
| UI-03 | Create timeline component | `packages/web/src/components/` | Horizontal timeline, clickable events |
| UI-04 | Create state inspector component | `packages/web/src/components/` | JSON tree view, collapsible |
| UI-05 | Create event detail panel | `packages/web/src/components/` | Shows input/output/reasoning |
| UI-06 | Implement playback controls | `packages/web/src/components/` | Play/pause, step forward/back, speed |
| UI-07 | Create diff viewer component | `packages/web/src/components/` | Side-by-side state comparison |
| UI-08 | Implement session comparison view | `packages/web/src/pages/` | Compare two sessions side-by-side |

#### Infrastructure Tasks

| ID | Task | Component | Acceptance Criteria |
|----|------|-----------|---------------------|
| INFRA-01 | Create Docker Compose setup | `docker-compose.yml` | `docker compose up` runs all services |
| INFRA-02 | Create API Dockerfile | `Dockerfile.api` | Builds API image, runs on port 3000 |
| INFRA-03 | Create Web Dockerfile | `Dockerfile.web` | Builds static assets, serves on port 5173 |
| INFRA-04 | Create development database init | `init.sql` | Tables created on first run |
| INFRA-05 | Create GitHub Actions CI workflow | `.github/workflows/` | Lint, test, build on PR |
| INFRA-06 | Create GitHub Actions CD workflow | `.github/workflows/` | Deploy on merge to main |
| INFRA-07 | Create Kubernetes manifests | `k8s/` | Deploy to K8s cluster |
| INFRA-08 | Create Terraform/CDK for AWS | `terraform/` | Provision RDS, S3, EKS |

---

## 11. Design Decisions Log

| Decision | Choice | Alternatives Considered | Rationale |
|----------|--------|------------------------|-----------|
| Primary language | Python | TypeScript, Go | Matches agent ecosystem (LangChain, AutoGPT, etc.) |
| Database | PostgreSQL + SQLite | MongoDB, TimescaleDB | JSONB flexibility, SQLite for local dev, familiar |
| Object storage | S3/MinIO | Local filesystem only | Handles large blobs, scalable |
| Frontend | React + TypeScript | Vue, Svelte | Larger ecosystem, type safety |
| API style | REST + WebSocket | GraphQL, gRPC | Simpler for CRUD, WebSocket for live streaming |
| State capture | Hybrid inline + blob | Inline only, blob only | Balance speed vs storage cost |
| Framework priority | LangChain first | AutoGPT, CrewAI | Largest ecosystem, best callback system |
| Replay model | Cached outputs | Re-execute | Deterministic, no API costs |
| Deployment | Docker Compose → K8s | Serverless | Simplicity for dev, scalability for prod |
| Auth | API keys + JWT | OAuth only, mTLS | Simple for SDK, secure for web |
| Pricing model | Free tier + Pro | Usage-based only | Predictable costs for users |

---

## Summary

AgentReplay is a time-travel debugger for AI agents that captures LLM calls, tool executions, and state changes, enabling developers to step through agent decision chains and understand why their agents behave the way they do.

**Key differentiators:**
- Deterministic replay (cached outputs, not re-execution)
- Framework-agnostic SDK design
- Visual timeline navigation
- State inspection and comparison

**MVP timeline:** 4-6 weeks with 2-3 engineers

**Success criteria:** 100+ sessions recorded, >80% bug reproduction rate, NPS >30

**Main risks:** Non-determinism, framework churn, competitive response from LangSmith/Arize

**Parallel execution:** 4 independent workstreams (SDK, API, UI, Infra) with integration layer at the end

---

*Generated by multi-agent orchestration system*
*Date: 2026-03-24*
