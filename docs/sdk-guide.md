# SDK Guide

The AgentReplay Python SDK provides a simple API for recording AI agent sessions.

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

client = AgentReplayClient(endpoint="http://localhost:3000")

with client.session(name="my_agent") as session:
    # Your agent code here
    pass
```

---

## Client Configuration

### AgentReplayClient

The main entry point for the SDK.

```python
from agentreplay import AgentReplayClient

client = AgentReplayClient(
    endpoint="http://localhost:3000",  # API endpoint
    api_key=None,                       # Optional API key
    tenant_id="default"                 # Optional tenant ID
)
```

**Parameters**

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `endpoint` | string | `"http://localhost:3000"` | API server URL |
| `api_key` | string | None | API key for authentication |
| `tenant_id` | string | `"default"` | Tenant identifier |

**Context Manager Usage**

```python
with AgentReplayClient(endpoint="http://localhost:3000") as client:
    # Client is automatically closed on exit
    pass
```

---

## Session Management

### Creating a Session

```python
with client.session(
    name="customer_support",
    agent_id="support-v1",
    framework="langchain",
    tags=["production", "v2"],
    metadata={"version": "2.0.0"}
) as session:
    print(f"Session ID: {session.session_id}")
    print(f"Status: {session.status}")
```

**Session Parameters**

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `name` | string | Required | Session name |
| `agent_id` | string | `"default"` | Agent identifier |
| `framework` | string | `"custom"` | Framework name |
| `tags` | list | `[]` | Tags for filtering |
| `metadata` | dict | `{}` | Additional metadata |

### Session Properties

| Property | Type | Description |
|----------|------|-------------|
| `session_id` | str | Unique session identifier |
| `status` | str | Current status (`pending`, `recording`, `completed`, `error`) |

### Async Sessions

```python
async with await client.asession(name="async_agent") as session:
    # Async operations
    pass
```

---

## Recording LLM Calls

### Basic Usage

```python
with client.session(name="llm_demo") as session:
    with session.llm_call(
        model="gpt-4",
        prompt=[{"role": "user", "content": "Hello"}]
    ) as llm:
        # Make your LLM call here
        response = your_llm_client.chat(...)
        
        # Record the result
        llm.resolve(
            output={"content": response.content},
            tokens={"prompt": 10, "completion": 20}
        )
```

### LLM Call Parameters

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `model` | string | Yes | Model name |
| `prompt` | any | Yes | Input prompt (messages, string, etc.) |
| `name` | string | No | Human-readable name |
| `metadata` | dict | No | Additional metadata |

### Resolve Parameters

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `output` | any | Yes | LLM response |
| `tokens` | dict | No | Token counts `{"prompt": N, "completion": N}` |
| `metadata` | dict | No | Additional metadata |

### OpenAI Example

```python
from openai import OpenAI
from agentreplay import AgentReplayClient

openai_client = OpenAI()
replay_client = AgentReplayClient()

with replay_client.session(name="openai_agent") as session:
    messages = [{"role": "user", "content": "What is Python?"}]
    
    with session.llm_call(model="gpt-4", prompt=messages) as llm:
        response = openai_client.chat.completions.create(
            model="gpt-4",
            messages=messages
        )
        
        llm.resolve(
            output={"content": response.choices[0].message.content},
            tokens={
                "prompt": response.usage.prompt_tokens,
                "completion": response.usage.completion_tokens
            }
        )
```

---

## Recording Tool Calls

### Basic Usage

```python
with client.session(name="tool_demo") as session:
    with session.tool_call(
        tool_name="search_web",
        args={"query": "Python tutorials"}
    ) as tool:
        # Execute your tool
        result = search_web("Python tutorials")
        
        # Record the result
        tool.resolve(result=result)
```

### Tool Call Parameters

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `tool_name` | string | Yes | Tool/function name |
| `args` | dict | No | Tool arguments |
| `name` | string | No | Human-readable name |

### Resolve Parameters

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `result` | any | No | Tool result |
| `error` | string | No | Error message if failed |

### Error Handling

```python
with session.tool_call(tool_name="risky_operation", args={"x": 1}) as tool:
    try:
        result = risky_operation(1)
        tool.resolve(result=result)
    except Exception as e:
        tool.resolve(result=None, error=str(e))
```

---

## State Management

### Recording State

```python
with client.session(name="state_demo") as session:
    # Initial state
    session.record_state({
        "context": "User wants to book a flight",
        "entities": {"origin": "NYC", "destination": "LAX"}
    })
    
    # After processing
    session.record_state({
        "context": "Searching for flights",
        "entities": {"origin": "NYC", "destination": "LAX", "date": "2024-02-15"}
    }, name="search_started")
```

### Checkpoints

```python
with client.session(name="checkpoint_demo") as session:
    # ... agent processing ...
    
    session.checkpoint("intent_understood")
    
    # ... more processing ...
    
    session.checkpoint("tools_executed")
    
    # ... final processing ...
    
    session.checkpoint("response_generated")
```

---

## Custom Decisions

Record arbitrary decision points:

```python
with client.session(name="custom_demo") as session:
    session.record_decision(
        decision_type="routing",
        input_data={"query": "What's the weather?"},
        output_data={"route": "weather_agent"},
        metadata={"confidence": 0.95}
    )
```

---

## LangChain Integration

### Automatic Recording

```python
from langchain.agents import initialize_agent, Tool
from langchain_openai import ChatOpenAI
from agentreplay.integrations.langchain import AgentReplayCallback

llm = ChatOpenAI(model="gpt-4")

tools = [
    Tool(
        name="Calculator",
        func=lambda x: str(eval(x)),
        description="Use for math calculations"
    )
]

agent = initialize_agent(tools, llm, agent="zero-shot-react-description")

# Automatic recording
tracer = AgentReplayCallback(
    session_name="my_agent",
    agent_id="calc-agent",
    tags=["demo"]
)

result = agent.run("What is 25 * 4?", callbacks=[tracer])
print(f"Session ID: {tracer.session_id}")

# Close when done
tracer.close()
```

### Context Manager Pattern

```python
with AgentReplayCallback(session_name="my_agent") as tracer:
    result = agent.run("Calculate 100 / 5", callbacks=[tracer])
    # Session automatically closed
```

### Callback Configuration

```python
tracer = AgentReplayCallback(
    session_name="production_agent",
    agent_id="support-bot-v1",
    framework="langchain",
    tags=["production", "support"],
    metadata={"version": "1.0.0"},
    endpoint="https://api.agentreplay.io",
    api_key="your-api-key"
)
```

### What Gets Recorded

| Event | Recorded |
|-------|----------|
| LLM calls | Prompts, responses, tokens, duration |
| Tool calls | Tool name, args, result, duration |
| Chain runs | Chain inputs and outputs |
| Errors | Error messages and types |

---

## Advanced Patterns

### Nested Contexts

```python
with client.session(name="nested_demo") as session:
    with session.llm_call(model="gpt-4", prompt="Analyze this") as llm1:
        llm1.resolve(output={"analysis": "..."}])
        
        with session.tool_call(tool_name="database", args={"query": "SELECT..."}) as tool:
            tool.resolve(result={"rows": [...]})
            
        with session.llm_call(model="gpt-4", prompt="Summarize") as llm2:
            llm2.resolve(output={"summary": "..."})
```

### Access Current Session

```python
from agentreplay import get_current_session

def helper_function():
    session = get_current_session()
    if session:
        session.checkpoint("helper_executed")

with client.session(name="global_access") as session:
    helper_function()  # Uses current session automatically
```

### Error Handling

```python
with client.session(name="error_demo") as session:
    try:
        with session.llm_call(model="gpt-4", prompt="Hello") as llm:
            raise ValueError("Something went wrong")
            llm.resolve(output={"content": "Hi"})
    except ValueError:
        pass  # Session status will be "error"
    
    # Session ID still available
    print(f"Session ID: {session.session_id}")
```

---

## Best Practices

1. **Always use context managers** - Ensures proper session cleanup
2. **Record meaningful names** - Helps with debugging later
3. **Include token counts** - Enables cost analysis
4. **Use checkpoints** - Mark important execution milestones
5. **Record state at key points** - Helps understand agent decisions
6. **Handle errors gracefully** - Sessions still save on errors

---

## API Reference

### Session Methods

| Method | Description |
|--------|-------------|
| `llm_call(model, prompt, name?, metadata?)` | Record an LLM call |
| `tool_call(tool_name, args?, name?)` | Record a tool call |
| `record_state(state, name?)` | Record agent state |
| `checkpoint(name)` | Add a checkpoint |
| `record_decision(type, input, output, metadata?)` | Record custom decision |

### Context Methods

| Method | Description |
|--------|-------------|
| `resolve(output, tokens?, metadata?)` | Complete an LLM call |
| `resolve(result?, error?)` | Complete a tool call |
