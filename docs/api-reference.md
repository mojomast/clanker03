# API Reference

AgentReplay provides a RESTful API for recording and querying agent sessions.

## Base URL

```
http://localhost:3000/v1
```

## Authentication

Currently, authentication is optional. Future versions will support API keys via the `Authorization` header:

```
Authorization: Bearer your-api-key
```

Tenant identification is via the `X-Tenant-ID` header.

---

## Sessions

### Create Session

Create a new recording session.

**Request**

```http
POST /v1/sessions
Content-Type: application/json

{
  "agentId": "my-agent",
  "name": "Customer Support Bot",
  "framework": "langchain",
  "tags": ["production", "v2"],
  "metadata": {
    "version": "2.0.0",
    "environment": "production"
  }
}
```

**Parameters**

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `agentId` | string | Yes | Unique identifier for the agent |
| `name` | string | No | Human-readable session name |
| `framework` | string | No | Framework name (default: "custom") |
| `tags` | string[] | No | Tags for filtering |
| `metadata` | object | No | Additional metadata |

**Response** `201 Created`

```json
{
  "sessionId": "550e8400-e29b-41d4-a716-446655440000",
  "ingestUrl": "wss://api.agentreplay.io/v1/sessions/550e8400-e29b-41d4-a716-446655440000/events"
}
```

---

### List Sessions

List all sessions with pagination and filtering.

**Request**

```http
GET /v1/sessions?limit=20&offset=0&status=completed&framework=langchain
```

**Query Parameters**

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `limit` | integer | 20 | Max results (1-100) |
| `offset` | integer | 0 | Pagination offset |
| `status` | string | null | Filter by status |
| `framework` | string | null | Filter by framework |

**Response** `200 OK`

```json
{
  "sessions": [
    {
      "id": "550e8400-e29b-41d4-a716-446655440000",
      "agent_name": "Customer Support Bot",
      "framework": "langchain",
      "started_at": "2024-01-15T10:30:00Z",
      "ended_at": "2024-01-15T10:31:00Z",
      "status": "completed",
      "tags": ["production", "v2"],
      "metadata": {
        "version": "2.0.0"
      },
      "total_decisions": 15,
      "total_tokens": 1250,
      "total_duration_ms": 45000
    }
  ],
  "total": 42,
  "limit": 20,
  "offset": 0
}
```

---

### Get Session

Retrieve a specific session by ID.

**Request**

```http
GET /v1/sessions/{session_id}
```

**Response** `200 OK`

```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "agent_name": "Customer Support Bot",
  "framework": "langchain",
  "started_at": "2024-01-15T10:30:00Z",
  "ended_at": "2024-01-15T10:31:00Z",
  "status": "completed",
  "tags": ["production"],
  "metadata": {},
  "total_decisions": 15,
  "total_tokens": 1250,
  "total_duration_ms": 45000
}
```

**Error Response** `404 Not Found`

```json
{
  "detail": "Session not found"
}
```

---

## Events

### Create Events (Batch)

Record multiple events in a single request.

**Request**

```http
POST /v1/sessions/{session_id}/events
Content-Type: application/json

{
  "events": [
    {
      "type": "llm_call",
      "name": "understand_intent",
      "timestamp": "2024-01-15T10:30:01Z",
      "durationMs": 1500,
      "input": {
        "prompt": [{"role": "user", "content": "Hello"}],
        "model": "gpt-4"
      },
      "output": {
        "content": "Hi there!"
      },
      "llmMetadata": {
        "model": "gpt-4",
        "tokens": {
          "prompt": 10,
          "completion": 5
        }
      }
    },
    {
      "type": "tool_call",
      "name": "fetch_data",
      "timestamp": "2024-01-15T10:30:03Z",
      "durationMs": 200,
      "input": {
        "tool_name": "api_client",
        "args": {"endpoint": "/users/1"}
      },
      "output": {
        "result": {"id": 1, "name": "John"}
      },
      "toolMetadata": {
        "tool_name": "api_client",
        "args": {"endpoint": "/users/1"}
      }
    }
  ]
}
```

**Event Types**

| Type | Description | Required Fields |
|------|-------------|-----------------|
| `llm_call` | LLM API call | `llmMetadata` |
| `tool_call` | Tool/function execution | `toolMetadata` |
| `state_change` | Agent state update | `input` |
| `checkpoint` | Execution marker | `name` |

**Event Schema**

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `type` | string | Yes | Event type |
| `name` | string | No | Human-readable name |
| `timestamp` | datetime | Yes | ISO 8601 timestamp |
| `durationMs` | integer | No | Duration in milliseconds |
| `input` | object | No | Input data |
| `output` | object | No | Output data |
| `llmMetadata` | object | No | LLM-specific metadata |
| `toolMetadata` | object | No | Tool-specific metadata |

**Response** `200 OK`

```json
{
  "accepted": 2,
  "eventIds": [
    "660e8400-e29b-41d4-a716-446655440001",
    "660e8400-e29b-41d4-a716-446655440002"
  ]
}
```

**Error Responses**

| Status | Description |
|--------|-------------|
| 404 | Session not found |
| 400 | Session is completed |

---

### List Events

Retrieve all events for a session.

**Request**

```http
GET /v1/sessions/{session_id}/events?limit=50&offset=0
```

**Query Parameters**

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `limit` | integer | 50 | Max results (1-200) |
| `offset` | integer | 0 | Pagination offset |

**Response** `200 OK`

```json
{
  "events": [
    {
      "id": "660e8400-e29b-41d4-a716-446655440001",
      "session_id": "550e8400-e29b-41d4-a716-446655440000",
      "parent_id": null,
      "sequence_number": 1,
      "type": "llm_call",
      "timestamp": "2024-01-15T10:30:01Z",
      "duration_ms": 1500,
      "input": {
        "prompt": [{"role": "user", "content": "Hello"}],
        "model": "gpt-4"
      },
      "output": {
        "content": "Hi there!"
      },
      "llm_metadata": {
        "model": "gpt-4",
        "tokens": {
          "prompt": 10,
          "completion": 5
        }
      },
      "tool_metadata": null
    }
  ],
  "total": 15,
  "limit": 50,
  "offset": 0
}
```

---

## Health Check

### Check API Health

**Request**

```http
GET /health
```

**Response** `200 OK`

```json
{
  "status": "healthy"
}
```

---

## Error Codes

| Status Code | Description |
|-------------|-------------|
| 200 | Success |
| 201 | Created |
| 400 | Bad Request - Invalid input |
| 404 | Not Found - Resource doesn't exist |
| 422 | Unprocessable Entity - Validation error |
| 500 | Internal Server Error |

---

## Rate Limits

Current implementation has no rate limits. Production deployments should implement:

- 100 requests/minute per tenant
- 1000 events/minute per session
- 10MB max request body

---

## OpenAPI Specification

Access the interactive API documentation at:

- Swagger UI: http://localhost:3000/docs
- ReDoc: http://localhost:3000/redoc
- OpenAPI JSON: http://localhost:3000/openapi.json
