import pytest
from agentreplay import AgentReplayClient, Session


pytestmark = pytest.mark.integration


@pytest.fixture
def client():
    return AgentReplayClient(endpoint="http://localhost:3000")


def test_create_session(client):
    with client.session(
        name="test_session",
        agent_id="test_agent",
        framework="test"
    ) as session:
        assert session._session_id is not None
        print(f"Created session: {session._session_id}")


def test_record_llm_call(client):
    with client.session(name="llm_test") as session:
        with session.llm_call(
            model="gpt-4",
            prompt=[{"role": "user", "content": "Hello"}]
        ) as llm:
            llm.resolve(
                output={"content": "Hi there!"},
                tokens={"prompt": 5, "completion": 10}
            )
        
        assert len(session._decisions) >= 1


def test_record_tool_call(client):
    with client.session(name="tool_test") as session:
        with session.tool_call(
            tool_name="search",
            args={"query": "test"}
        ) as tool:
            tool.resolve(result={"results": ["a", "b"]})
        
        assert len(session._decisions) >= 1


def test_record_state(client):
    with client.session(name="state_test") as session:
        session.record_state({
            "memory": [{"role": "user", "content": "test"}],
            "context": {"step": 1}
        })
        
        assert len(session._states) >= 1


def test_checkpoint(client):
    with client.session(name="checkpoint_test") as session:
        session.checkpoint("after_init")
        
        assert len(session._event_buffer) >= 1


def test_full_agent_flow(client):
    with client.session(
        name="full_flow",
        agent_id="support_agent",
        framework="langchain",
        tags=["test", "integration"]
    ) as session:
        with session.llm_call(
            model="gpt-4",
            prompt=[{"role": "user", "content": "What's the weather?"}]
        ) as llm:
            llm.resolve(
                output={"content": "I need to check the weather API."},
                tokens={"prompt": 10, "completion": 15}
            )
        
        with session.tool_call("weather_api", args={"location": "SF"}) as tool:
            tool.resolve(result={"temp": 72, "condition": "sunny"})
        
        with session.llm_call(
            model="gpt-4",
            prompt=[{"role": "user", "content": "What's the weather?"}]
        ) as llm:
            llm.resolve(
                output={"content": "It's 72F and sunny in SF."},
                tokens={"prompt": 25, "completion": 10}
            )
        
        session.checkpoint("complete")
        
        assert len(session._decisions) == 3


@pytest.mark.asyncio
async def test_async_session():
    client = AgentReplayClient(endpoint="http://localhost:3000")
    async with client.asession(name="async_test") as session:
        async with session.llm_call(
            model="gpt-4",
            prompt=[{"role": "user", "content": "Async test"}]
        ) as llm:
            llm.resolve(
                output={"content": "Async response"},
                tokens={"prompt": 5, "completion": 5}
            )
    
    await client.aclose()
