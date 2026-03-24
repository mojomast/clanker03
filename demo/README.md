# AgentReplay Demo

## Quick Start

### 1. Start the Infrastructure

```bash
# From project root
docker compose up -d postgres

# Run database migrations
cd packages/api
pip install -e .
alembic upgrade head

# Start the API
uvicorn agentreplay_api.main:app --reload --port 3000
```

### 2. Start the Web UI

```bash
cd packages/web
npm install
npm run dev
```

### 3. Run the Demo

```bash
cd demo
python run_demo.py
```

### 4. View in Browser

Open http://localhost:5173 and click on the demo session.

## What the Demo Shows

1. **Session Creation**: Creates a named session with metadata
2. **LLM Calls**: Records prompts, responses, and token counts
3. **Tool Calls**: Records tool invocations and results
4. **State Snapshots**: Records agent state at key points
5. **Checkpoints**: Marks important execution points
6. **Timeline View**: Navigate through the agent's decision chain
7. **State Inspector**: View agent memory and context

## Architecture

```
Demo Script -> SDK -> API -> Database
                          |
UI <- API <- Database ----+
```
