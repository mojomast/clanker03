#!/usr/bin/env python3
"""
AgentReplay E2E Demo Script

This script demonstrates:
1. Recording a LangChain agent session
2. Storing events in the database
3. Viewing the session in the UI

Prerequisites:
- API server running at http://localhost:3000
- Database migrations applied

Usage:
    python demo/run_demo.py
"""

import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent / "packages" / "sdk-python" / "src"))

from agentreplay import AgentReplayClient

def create_mock_langchain_session():
    client = AgentReplayClient(endpoint="http://localhost:3000")
    
    print("=" * 60)
    print("AgentReplay E2E Demo")
    print("=" * 60)
    
    print("\n1. Creating session...")
    with client.session(
        name="demo_customer_support",
        agent_id="support_agent_v1",
        framework="langchain",
        tags=["demo", "customer_support"],
        metadata={"environment": "demo"}
    ) as session:
        print(f"   Session ID: {session._session_id}")
        
        print("\n2. Recording agent execution...")
        
        print("   [User] I want to return my order #12345")
        
        with session.llm_call(
            model="gpt-4",
            prompt=[
                {"role": "system", "content": "You are a customer support agent."},
                {"role": "user", "content": "I want to return my order #12345"}
            ],
            name="understand_intent"
        ) as llm:
            llm.resolve(
                output={"content": "Customer wants to return order #12345. I should check the return policy."},
                tokens={"prompt": 25, "completion": 18}
            )
        print("   [Agent] Understanding intent...")
        
        with session.tool_call(
            tool_name="get_order",
            args={"order_id": "12345"}
        ) as tool:
            tool.resolve({
                "order_id": "12345",
                "status": "delivered",
                "items": [{"name": "Widget", "price": 29.99}],
                "delivery_date": "2024-01-15"
            })
        print("   [Tool] get_order(order_id=12345)")
        
        with session.tool_call(
            tool_name="check_return_policy",
            args={"order_id": "12345"}
        ) as tool:
            tool.resolve({
                "returnable": True,
                "deadline": "2024-01-29",
                "reason": "Within 14-day window"
            })
        print("   [Tool] check_return_policy(order_id=12345)")
        
        session.record_state({
            "order": {"id": "12345", "returnable": True},
            "context": {"intent": "return", "deadline": "2024-01-29"}
        })
        print("   [State] Recorded agent state")
        
        with session.llm_call(
            model="gpt-4",
            prompt=[
                {"role": "system", "content": "You are a customer support agent."},
                {"role": "user", "content": "I want to return my order #12345"},
                {"role": "assistant", "content": "Order #12345 is returnable until 2024-01-29."},
                {"role": "user", "content": "Great, how do I start the return?"}
            ],
            name="generate_response"
        ) as llm:
            llm.resolve(
                output={"content": "To start your return, please visit returns.example.com and enter your order number. You have until January 29th to complete the return."},
                tokens={"prompt": 45, "completion": 32}
            )
        print("   [Agent] Generating response...")
        
        session.checkpoint("response_complete")
        print("   [Checkpoint] response_complete")
        
        session_id = session._session_id
    
    print("\n3. Session completed!")
    print(f"   Session ID: {session_id}")
    
    print("\n4. Verifying session in database...")
    import httpx
    response = httpx.get(f"http://localhost:3000/v1/sessions/{session_id}")
    if response.status_code == 200:
        data = response.json()
        print(f"   Session found: {data.get('agent_name', data.get('name', 'N/A'))}")
        print(f"   Total decisions: {data.get('total_decisions', 'N/A')}")
        print(f"   Total tokens: {data.get('total_tokens', 'N/A')}")
    else:
        print(f"   Failed to retrieve session: {response.status_code}")
        return False
    
    response = httpx.get(f"http://localhost:3000/v1/sessions/{session_id}/events")
    if response.status_code == 200:
        data = response.json()
        print(f"   Events found: {len(data.get('events', []))}")
    else:
        print(f"   Failed to retrieve events: {response.status_code}")
        return False
    
    print("\n" + "=" * 60)
    print("Demo complete!")
    print("=" * 60)
    print(f"\nTo view this session in the UI:")
    print(f"  1. Start the web app: cd packages/web && npm run dev")
    print(f"  2. Open: http://localhost:5173")
    print(f"  3. Click on session: {session_id}")
    print(f"\nOr directly navigate to:")
    print(f"  http://localhost:5173/sessions/{session_id}")
    print()
    
    return True


def main():
    try:
        success = create_mock_langchain_session()
        sys.exit(0 if success else 1)
    except Exception as e:
        print(f"\nDemo failed: {e}")
        import traceback
        traceback.print_exc()
        sys.exit(1)


if __name__ == "__main__":
    main()
