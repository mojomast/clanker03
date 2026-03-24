from typing import Any, Dict, List, Optional
import time
import threading

from agentreplay.client import AgentReplayClient
from agentreplay.session import Session

try:
    from langchain_core.callbacks import BaseCallbackHandler
    from langchain_core.outputs import LLMResult
    LANGCHAIN_AVAILABLE = True
except ImportError:
    LANGCHAIN_AVAILABLE = False
    BaseCallbackHandler = object
    LLMResult = None


class AgentReplayCallback(BaseCallbackHandler):
    """
    LangChain callback handler that automatically records agent sessions.
    
    Usage:
        from agentreplay.integrations.langchain import AgentReplayCallback
        
        tracer = AgentReplayCallback(session_name="my_agent")
        agent = initialize_agent(tools, llm, callbacks=[tracer])
        agent.run("What is the weather?")
        
        # Session is automatically recorded
        print(f"Session ID: {tracer.session_id}")
    """
    
    def __init__(
        self,
        session_name: str = "langchain_agent",
        agent_id: str = "default",
        framework: str = "langchain",
        tags: Optional[List[str]] = None,
        metadata: Optional[Dict[str, Any]] = None,
        client: Optional[AgentReplayClient] = None,
        endpoint: str = "http://localhost:3000",
        api_key: Optional[str] = None,
    ):
        """
        Initialize the callback handler.
        
        Args:
            session_name: Name for this recording session
            agent_id: Identifier for the agent
            framework: Framework name (default: "langchain")
            tags: Tags to attach to the session
            metadata: Additional metadata
            client: Existing AgentReplayClient (optional)
            endpoint: API endpoint if creating new client
            api_key: API key if required
        """
        if not LANGCHAIN_AVAILABLE:
            raise ImportError(
                "langchain-core is required for LangChain integration. "
                "Install with: pip install agentreplay[langchain]"
            )
        
        self._session_name = session_name
        self._agent_id = agent_id
        self._framework = framework
        self._tags = tags or []
        self._metadata = metadata or {}
        self._client = client or AgentReplayClient(endpoint=endpoint, api_key=api_key)
        self._session: Optional[Session] = None
        self._current_llm_start: Optional[float] = None
        self._current_tool_start: Optional[float] = None
        self._current_chain_start: Optional[float] = None
        self._thread_local = threading.local()
    
    @property
    def session_id(self) -> Optional[str]:
        """Get the current session ID."""
        return self._session.session_id if self._session else None
    
    def _ensure_session(self):
        """Ensure we have an active session."""
        if self._session is None:
            self._session = self._client.session(
                name=self._session_name,
                agent_id=self._agent_id,
                framework=self._framework,
                tags=self._tags,
                metadata=self._metadata
            )
            self._session._start()
    
    def on_llm_start(
        self,
        serialized: Dict[str, Any],
        prompts: List[str],
        **kwargs: Any,
    ) -> None:
        """Called when LLM starts running."""
        self._ensure_session()
        self._current_llm_start = time.time()
        
        model = kwargs.get("invocation_params", {}).get("model_name", "unknown")
        
        self._thread_local.llm_context = {
            "model": model,
            "prompts": prompts,
            "serialized": serialized,
        }
    
    def on_llm_end(
        self,
        response: LLMResult,
        **kwargs: Any,
    ) -> None:
        """Called when LLM ends running."""
        if self._session and self._current_llm_start:
            context = getattr(self._thread_local, "llm_context", {})
            
            tokens = {}
            if response.llm_output and "token_usage" in response.llm_output:
                usage = response.llm_output["token_usage"]
                tokens = {
                    "prompt": usage.get("prompt_tokens", 0),
                    "completion": usage.get("completion_tokens", 0),
                }
            
            output_texts = []
            if response.generations:
                for gen in response.generations[0]:
                    output_texts.append(getattr(gen, "text", str(gen)))
            
            with self._session.llm_call(
                model=context.get("model", "unknown"),
                prompt=context.get("prompts", []),
            ) as llm:
                llm.resolve(
                    output=output_texts,
                    tokens=tokens,
                )
            
            self._current_llm_start = None
    
    def on_llm_error(
        self,
        error: Exception,
        **kwargs: Any,
    ) -> None:
        """Called when LLM errors."""
        if self._session and self._current_llm_start:
            context = getattr(self._thread_local, "llm_context", {})
            
            with self._session.llm_call(
                model=context.get("model", "unknown"),
                prompt=context.get("prompts", []),
            ) as llm:
                llm.resolve(
                    output={"error": str(error)},
                    metadata={"error": True, "error_type": type(error).__name__},
                )
            
            self._current_llm_start = None
    
    def on_tool_start(
        self,
        serialized: Dict[str, Any],
        input_str: str,
        **kwargs: Any,
    ) -> None:
        """Called when a tool starts running."""
        self._ensure_session()
        self._current_tool_start = time.time()
        
        tool_name = serialized.get("name", kwargs.get("name", "unknown"))
        
        self._thread_local.tool_context = {
            "tool_name": tool_name,
            "input": input_str,
        }
    
    def on_tool_end(
        self,
        output: str,
        **kwargs: Any,
    ) -> None:
        """Called when a tool ends running."""
        if self._session and self._current_tool_start:
            context = getattr(self._thread_local, "tool_context", {})
            
            with self._session.tool_call(
                tool_name=context.get("tool_name", "unknown"),
                args={"input": context.get("input")},
            ) as tool:
                tool.resolve(result=output)
            
            self._current_tool_start = None
    
    def on_tool_error(
        self,
        error: Exception,
        **kwargs: Any,
    ) -> None:
        """Called when a tool errors."""
        if self._session and self._current_tool_start:
            context = getattr(self._thread_local, "tool_context", {})
            
            with self._session.tool_call(
                tool_name=context.get("tool_name", "unknown"),
                args={"input": context.get("input")},
            ) as tool:
                tool.resolve(result=None, error=str(error))
            
            self._current_tool_start = None
    
    def on_chain_start(
        self,
        serialized: Dict[str, Any],
        inputs: Dict[str, Any],
        **kwargs: Any,
    ) -> None:
        """Called when a chain starts running."""
        self._ensure_session()
        self._current_chain_start = time.time()
        self._thread_local.chain_inputs = inputs
    
    def on_chain_end(
        self,
        outputs: Dict[str, Any],
        **kwargs: Any,
    ) -> None:
        """Called when a chain ends running."""
        if self._session:
            self._session.record_state({
                "chain_inputs": getattr(self._thread_local, "chain_inputs", {}),
                "chain_outputs": outputs,
            })
        self._current_chain_start = None
    
    def on_chain_error(
        self,
        error: Exception,
        **kwargs: Any,
    ) -> None:
        """Called when a chain errors."""
        self._current_chain_start = None
    
    def close(self):
        """Close the session and upload recording."""
        if self._session:
            self._session._end(error=False)
            self._session = None
    
    def __enter__(self):
        return self
    
    def __exit__(self, exc_type, exc_val, exc_tb):
        self.close()
        return False
