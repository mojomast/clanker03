import pytest
from agentreplay import AgentReplayClient


def test_sdk_smoke():
    client = AgentReplayClient(endpoint="http://localhost:3000")
    
    session = client.session(name="smoke_test", agent_id="test", framework="test")
    session._start()
    
    assert session._session_id is not None
    print(f"\nCreated session: {session._session_id}")
    
    with session.llm_call(model="gpt-4", prompt=[{"role": "user", "content": "test"}]) as llm:
        llm.resolve(output={"content": "response"}, tokens={"prompt": 5, "completion": 5})
    
    print(f"Recorded LLM call")
    
    session._end()
    print(f"Session ended")
    
    client.close()
