# AgentReplay Python SDK

Time-travel debugger for AI agents.

## Installation

```bash
pip install agentreplay
```

For LangChain integration:

```bash
pip install agentreplay[langchain]
```

## Quick Start

```python
from agentreplay import AgentReplayClient

client = AgentReplayClient(endpoint="http://localhost:3000", api_key="your-api-key")

with client.session("my-agent", framework="langchain") as session:
    # Your agent code here
    pass
```

## LangChain Integration

The SDK provides a callback handler for automatic recording of LangChain agents:

```python
from langchain.agents import initialize_agent, Tool
from langchain_openai import ChatOpenAI
from agentreplay.integrations.langchain import AgentReplayCallback

llm = ChatOpenAI(model="gpt-4")
tools = [Tool(...)]
agent = initialize_agent(tools, llm)

# Add recording with one line
tracer = AgentReplayCallback(session_name="my_agent")
result = agent.run("What is the weather?", callbacks=[tracer])

# Session saved automatically
print(f"Session ID: {tracer.session_id}")
```

### Using as Context Manager

```python
with AgentReplayCallback(session_name="my_agent") as tracer:
    result = agent.run("What is the weather?", callbacks=[tracer])
    print(f"Session ID: {tracer.session_id}")
```

### Custom Configuration

```python
tracer = AgentReplayCallback(
    session_name="production_agent",
    agent_id="weather-bot-v1",
    framework="langchain",
    tags=["production", "weather"],
    metadata={"version": "1.0.0"},
    endpoint="https://api.agentreplay.io",
    api_key="your-api-key"
)
```
