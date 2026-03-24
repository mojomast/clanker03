# Getting Started Guide

This guide will help you set up AgentReplay and record your first agent session.

## Prerequisites

| Requirement | Version | Purpose |
|-------------|---------|---------|
| Python | 3.11+ | SDK and API |
| Node.js | 20+ | Web UI |
| Docker | Latest | PostgreSQL database |
| PostgreSQL | 16+ | Data storage (via Docker) |

## Installation Options

### Option 1: Docker Compose (Recommended)

The easiest way to run all services:

```bash
# Clone the repository
git clone https://github.com/agentreplay/agentreplay.git
cd agentreplay

# Start all services
docker compose up -d

# Check status
docker compose ps
```

Services will be available at:
- **API**: http://localhost:3000
- **Web UI**: http://localhost:5173
- **PostgreSQL**: localhost:5432

### Option 2: Manual Setup

#### Step 1: Start PostgreSQL

```bash
docker compose up -d postgres
```

#### Step 2: Set Up the API

```bash
cd packages/api

# Install dependencies
pip install -e ".[dev]"

# Create .env file (optional)
cat > .env << EOF
DATABASE_URL=postgresql+asyncpg://replay:replay@localhost:5432/agentreplay
EOF

# Run migrations
alembic upgrade head

# Start the server
uvicorn agentreplay_api.main:app --reload --port 3000
```

#### Step 3: Set Up the Web UI

```bash
cd packages/web

# Install dependencies
npm install

# Start development server
npm run dev
```

## Your First Recording

### Using the Python SDK

```python
from agentreplay import AgentReplayClient

# Create a client
client = AgentReplayClient(endpoint="http://localhost:3000")

# Start a recording session
with client.session(
    name="my_first_agent",
    agent_id="demo-agent",
    framework="custom",
    tags=["tutorial"]
) as session:
    
    # Record an LLM call
    with session.llm_call(
        model="gpt-4",
        prompt=[{"role": "user", "content": "What is 2 + 2?"}],
        name="math_question"
    ) as llm:
        llm.resolve(
            output={"content": "2 + 2 equals 4"},
            tokens={"prompt": 10, "completion": 8}
        )
    
    # Record a tool call
    with session.tool_call(
        tool_name="calculator",
        args={"expression": "2 + 2"}
    ) as tool:
        tool.resolve(result=4)
    
    # Record state
    session.record_state({
        "context": "math problem solved",
        "confidence": 1.0
    })
    
    # Add a checkpoint
    session.checkpoint("calculation_complete")
    
    print(f"Session ID: {session.session_id}")
```

### With LangChain Integration

```python
from langchain.agents import initialize_agent, Tool
from langchain_openai import ChatOpenAI
from agentreplay.integrations.langchain import AgentReplayCallback

# Set up your agent
llm = ChatOpenAI(model="gpt-4")

tools = [
    Tool(
        name="Calculator",
        func=lambda x: str(eval(x)),
        description="Useful for math"
    )
]

agent = initialize_agent(tools, llm, agent="zero-shot-react-description")

# Record with one line
with AgentReplayCallback(session_name="langchain_demo") as tracer:
    result = agent.run("What is 25 * 4?")
    print(f"Session ID: {tracer.session_id}")
```

## Viewing Sessions

### In the Web UI

1. Open http://localhost:5173
2. Click on a session from the list
3. Use the timeline to navigate through decisions
4. Click on events to see details
5. Use the State tab to inspect agent memory

### Via API

```bash
# List sessions
curl http://localhost:3000/v1/sessions

# Get a specific session
curl http://localhost:3000/v1/sessions/{session_id}

# Get events for a session
curl http://localhost:3000/v1/sessions/{session_id}/events
```

## Running the Demo

The project includes a demo script that creates a sample customer support agent session:

```bash
# Ensure API is running
cd packages/api && uvicorn agentreplay_api.main:app --reload --port 3000

# In another terminal, run the demo
cd demo
python run_demo.py
```

The demo creates:
- 2 LLM calls (intent understanding, response generation)
- 2 Tool calls (get_order, check_return_policy)
- 1 State snapshot
- 1 Checkpoint

## Troubleshooting

### Database Connection Errors

```bash
# Check if PostgreSQL is running
docker compose ps postgres

# Check logs
docker compose logs postgres

# Restart PostgreSQL
docker compose restart postgres
```

### API Not Starting

```bash
# Check if migrations ran
cd packages/api
alembic current

# Re-run migrations
alembic downgrade base
alembic upgrade head
```

### Session Not Appearing in UI

1. Verify API is accessible: `curl http://localhost:3000/health`
2. Check CORS settings in `packages/api/src/agentreplay_api/main.py`
3. Verify session was created: `curl http://localhost:3000/v1/sessions`

### SDK Connection Errors

```python
# Test connection
import httpx
response = httpx.get("http://localhost:3000/health")
print(response.json())
```

## Next Steps

- [API Reference](api-reference.md) - Complete API documentation
- [SDK Guide](sdk-guide.md) - Detailed SDK usage
- [Architecture](architecture.md) - How AgentReplay works
