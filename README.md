# AgentReplay

> Time-travel debugger for AI agents - Record, replay, and step through agent decision chains.

[![CI](https://github.com/agentreplay/agentreplay/actions/workflows/ci.yml/badge.svg)](https://github.com/agentreplay/agentreplay/actions/workflows/ci.yml)

## What is AgentReplay?

AgentReplay helps developers understand why their AI agents make decisions. It's like Chrome DevTools for AI agents.

### Key Features

- **Record Sessions** - Capture LLM calls, tool executions, and state changes
- **Time-Travel Replay** - Step forward and backward through decisions
- **State Inspector** - View agent memory, context, and variables at any point
- **LangChain Integration** - One-line setup for LangChain agents

## Quick Start

### Prerequisites

- Python 3.11+
- Node.js 20+ (for UI)
- Docker & Docker Compose (recommended)

### 1. Start Infrastructure

```bash
docker compose up -d postgres
```

### 2. Set Up API

```bash
cd packages/api
pip install -e ".[dev]"
alembic upgrade head
uvicorn agentreplay_api.main:app --reload
```

### 3. Set Up Web UI

```bash
cd packages/web
npm install
npm run dev
```

### 4. Record Your First Session

```python
from agentreplay import AgentReplayClient

client = AgentReplayClient(endpoint="http://localhost:3000")

with client.session(name="my_agent") as session:
    with session.llm_call(model="gpt-4", prompt=[{"role": "user", "content": "Hello"}]) as llm:
        llm.resolve(output={"content": "Hi!"}, tokens={"prompt": 5, "completion": 5})

print(f"Session ID: {session.session_id}")
```

### 5. View in Browser

Open http://localhost:5173 to see your recorded session.

## Project Structure

```
agentreplay/
├── packages/
│   ├── api/           # FastAPI backend
│   ├── web/           # React/Vite frontend
│   └── sdk-python/    # Python SDK
├── demo/              # E2E demo scripts
└── docker-compose.yml
```

## Documentation

- [Getting Started](docs/getting-started.md)
- [API Reference](docs/api-reference.md)
- [SDK Guide](docs/sdk-guide.md)
- [Architecture](docs/architecture.md)

## License

MIT
