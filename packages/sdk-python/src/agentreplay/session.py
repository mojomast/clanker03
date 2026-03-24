from __future__ import annotations

import uuid
import time
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, TYPE_CHECKING
from contextlib import contextmanager, asynccontextmanager
from contextvars import ContextVar

if TYPE_CHECKING:
    from agentreplay.client import AgentReplayClient


_current_session: ContextVar[Optional[Session]] = ContextVar("current_session", default=None)


class LLMCallContext:
    def __init__(
        self,
        session: Session,
        model: str,
        prompt: Any,
        name: Optional[str] = None,
        metadata: Optional[Dict[str, Any]] = None
    ):
        self._session = session
        self._model = model
        self._prompt = prompt
        self._name = name
        self._metadata = metadata or {}
        self._start_time = time.time()
        self._output: Any = None
        self._tokens: Dict[str, int] = {}
        self._error: Optional[str] = None
        self._resolved = False

    def resolve(
        self,
        output: Any,
        tokens: Optional[Dict[str, int]] = None,
        metadata: Optional[Dict[str, Any]] = None,
    ):
        self._output = output
        self._tokens = tokens or {}
        if metadata:
            self._metadata.update(metadata)
        self._resolved = True

    def _finalize(self):
        duration_ms = int((time.time() - self._start_time) * 1000)
        self._session._add_decision({
            "id": str(uuid.uuid4()),
            "type": "llm_call",
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "duration_ms": duration_ms,
            "name": self._name,
            "input": {"prompt": self._prompt, "model": self._model},
            "output": self._output,
            "llm_metadata": {
                "model": self._model,
                "tokens": self._tokens,
                "temperature": self._metadata.get("temperature"),
            },
            "tool_metadata": None,
            "metadata": self._metadata,
        })


class ToolCallContext:
    def __init__(
        self,
        session: Session,
        tool_name: str,
        args: Optional[Dict[str, Any]] = None,
        name: Optional[str] = None
    ):
        self._session = session
        self._tool_name = tool_name
        self._args = args or {}
        self._name = name
        self._start_time = time.time()
        self._result: Any = None
        self._error: Optional[str] = None
        self._resolved = False

    def resolve(self, result: Any = None, error: Optional[str] = None):
        self._result = result
        self._error = error
        self._resolved = True

    def _finalize(self):
        duration_ms = int((time.time() - self._start_time) * 1000)
        self._session._add_decision({
            "id": str(uuid.uuid4()),
            "type": "tool_call",
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "duration_ms": duration_ms,
            "name": self._name,
            "input": {"args": self._args, "tool_name": self._tool_name},
            "output": {"result": self._result, "error": self._error},
            "llm_metadata": None,
            "tool_metadata": {
                "tool_name": self._tool_name,
                "success": self._error is None,
                "error": self._error,
            },
        })


class AsyncLLMCallContext:
    def __init__(
        self,
        session: AsyncSession,
        model: str,
        prompt: Any,
        name: Optional[str] = None,
        metadata: Optional[Dict[str, Any]] = None
    ):
        self._session = session
        self._model = model
        self._prompt = prompt
        self._name = name
        self._metadata = metadata or {}
        self._start_time = time.time()
        self._output: Any = None
        self._tokens: Dict[str, int] = {}
        self._error: Optional[str] = None
        self._resolved = False

    def resolve(
        self,
        output: Any,
        tokens: Optional[Dict[str, int]] = None,
        metadata: Optional[Dict[str, Any]] = None,
    ):
        self._output = output
        self._tokens = tokens or {}
        if metadata:
            self._metadata.update(metadata)
        self._resolved = True

    def _finalize(self):
        duration_ms = int((time.time() - self._start_time) * 1000)
        self._session._add_decision({
            "id": str(uuid.uuid4()),
            "type": "llm_call",
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "duration_ms": duration_ms,
            "name": self._name,
            "input": {"prompt": self._prompt, "model": self._model},
            "output": self._output,
            "llm_metadata": {
                "model": self._model,
                "tokens": self._tokens,
                "temperature": self._metadata.get("temperature"),
            },
            "tool_metadata": None,
            "metadata": self._metadata,
        })


class AsyncToolCallContext:
    def __init__(
        self,
        session: AsyncSession,
        tool_name: str,
        args: Optional[Dict[str, Any]] = None,
        name: Optional[str] = None
    ):
        self._session = session
        self._tool_name = tool_name
        self._args = args or {}
        self._name = name
        self._start_time = time.time()
        self._result: Any = None
        self._error: Optional[str] = None
        self._resolved = False

    def resolve(self, result: Any = None, error: Optional[str] = None):
        self._result = result
        self._error = error
        self._resolved = True

    def _finalize(self):
        duration_ms = int((time.time() - self._start_time) * 1000)
        self._session._add_decision({
            "id": str(uuid.uuid4()),
            "type": "tool_call",
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "duration_ms": duration_ms,
            "name": self._name,
            "input": {"args": self._args, "tool_name": self._tool_name},
            "output": {"result": self._result, "error": self._error},
            "llm_metadata": None,
            "tool_metadata": {
                "tool_name": self._tool_name,
                "success": self._error is None,
                "error": self._error,
            },
        })


class Session:
    def __init__(
        self,
        client: AgentReplayClient,
        name: str,
        agent_id: str = "default",
        framework: str = "custom",
        tags: Optional[List[str]] = None,
        metadata: Optional[Dict[str, Any]] = None,
    ):
        self._client = client
        self._name = name
        self._agent_id = agent_id
        self._framework = framework
        self._tags = tags or []
        self._metadata = metadata or {}
        self._session_id: Optional[str] = None
        self._started_at: Optional[datetime] = None
        self._ended_at: Optional[datetime] = None
        self._status: str = "pending"
        self._decisions: List[Dict[str, Any]] = []
        self._states: List[Dict[str, Any]] = []
        self._event_buffer: List[Dict[str, Any]] = []
        self._flush_threshold = 10

    @property
    def session_id(self) -> Optional[str]:
        return self._session_id

    @property
    def status(self) -> str:
        return self._status

    def _get_headers(self) -> Dict[str, str]:
        headers = {"Content-Type": "application/json", "X-Tenant-ID": self._client.tenant_id}
        if self._client.api_key:
            headers["Authorization"] = f"Bearer {self._client.api_key}"
        return headers

    def _start(self) -> Session:
        self._started_at = datetime.now(timezone.utc)
        try:
            response = self._client._client.post(
                "/sessions",
                json={
                    "agentId": self._agent_id,
                    "name": self._name,
                    "tags": self._tags,
                    "metadata": self._metadata,
                },
                headers=self._get_headers(),
            )
            response.raise_for_status()
            data = response.json()
            self._session_id = data.get("sessionId", str(uuid.uuid4()))
        except Exception:
            self._session_id = str(uuid.uuid4())
        self._status = "recording"
        _current_session.set(self)
        return self

    def _end(self, error: bool = False) -> None:
        self._flush_events()
        self._ended_at = datetime.now(timezone.utc)
        self._status = "error" if error else "completed"
        if self._session_id:
            try:
                self._client._client.post(
                    f"/sessions/{self._session_id}/end",
                    json={"status": self._status},
                    headers=self._get_headers(),
                )
            except Exception:
                pass
        _current_session.set(None)

    def _add_decision(self, decision: Dict[str, Any]) -> None:
        decision["session_id"] = self._session_id
        decision["parent_id"] = None
        decision["sequence_number"] = len(self._decisions)
        self._decisions.append(decision)
        self._queue_event(decision)

    def _queue_event(self, event: Dict[str, Any]) -> None:
        self._event_buffer.append(event)
        if len(self._event_buffer) >= self._flush_threshold:
            self._flush_events()

    def _flush_events(self) -> None:
        if not self._event_buffer or not self._session_id:
            return
        try:
            response = self._client._client.post(
                f"/sessions/{self._session_id}/events",
                json={"events": self._event_buffer},
                headers=self._get_headers(),
            )
            response.raise_for_status()
            self._event_buffer = []
        except Exception:
            pass

    @contextmanager
    def llm_call(
        self,
        model: str,
        prompt: Any,
        name: Optional[str] = None,
        metadata: Optional[Dict[str, Any]] = None
    ):
        ctx = LLMCallContext(self, model, prompt, name, metadata)
        try:
            yield ctx
        finally:
            ctx._finalize()

    @contextmanager
    def tool_call(
        self,
        tool_name: str,
        args: Optional[Dict[str, Any]] = None,
        name: Optional[str] = None
    ):
        ctx = ToolCallContext(self, tool_name, args, name)
        try:
            yield ctx
        finally:
            ctx._finalize()

    def record_decision(
        self,
        decision_type: str,
        input_data: Any,
        output_data: Any,
        metadata: Optional[Dict[str, Any]] = None
    ) -> None:
        self._add_decision({
            "id": str(uuid.uuid4()),
            "type": decision_type,
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "input": input_data,
            "output": output_data,
            "metadata": metadata or {},
            "llm_metadata": None,
            "tool_metadata": None,
        })

    def record_state(self, state: Dict[str, Any], name: Optional[str] = None) -> None:
        event = {
            "id": str(uuid.uuid4()),
            "session_id": self._session_id,
            "type": "state_change",
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "name": name,
            "input": state,
            "output": None,
        }
        self._states.append(event)
        self._queue_event(event)

    def checkpoint(self, name: str) -> None:
        event = {
            "id": str(uuid.uuid4()),
            "session_id": self._session_id,
            "type": "checkpoint",
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "name": name,
        }
        self._queue_event(event)

    def __enter__(self) -> Session:
        return self._start()

    def __exit__(self, exc_type, exc_val, exc_tb):
        self._end(error=exc_val is not None)
        return False


class AsyncSession:
    def __init__(
        self,
        client: AgentReplayClient,
        name: str,
        agent_id: str = "default",
        framework: str = "custom",
        tags: Optional[List[str]] = None,
        metadata: Optional[Dict[str, Any]] = None,
    ):
        self._client = client
        self._name = name
        self._agent_id = agent_id
        self._framework = framework
        self._tags = tags or []
        self._metadata = metadata or {}
        self._session_id: Optional[str] = None
        self._started_at: Optional[datetime] = None
        self._ended_at: Optional[datetime] = None
        self._status: str = "pending"
        self._decisions: List[Dict[str, Any]] = []
        self._states: List[Dict[str, Any]] = []
        self._event_buffer: List[Dict[str, Any]] = []
        self._flush_threshold = 10

    @property
    def session_id(self) -> Optional[str]:
        return self._session_id

    @property
    def status(self) -> str:
        return self._status

    def _get_headers(self) -> Dict[str, str]:
        headers = {"Content-Type": "application/json", "X-Tenant-ID": self._client.tenant_id}
        if self._client.api_key:
            headers["Authorization"] = f"Bearer {self._client.api_key}"
        return headers

    async def _start(self) -> AsyncSession:
        self._started_at = datetime.now(timezone.utc)
        try:
            response = await self._client.async_client.post(
                "/sessions",
                json={
                    "agentId": self._agent_id,
                    "name": self._name,
                    "tags": self._tags,
                    "metadata": self._metadata,
                },
                headers=self._get_headers(),
            )
            response.raise_for_status()
            data = response.json()
            self._session_id = data.get("sessionId", str(uuid.uuid4()))
        except Exception:
            self._session_id = str(uuid.uuid4())
        self._status = "recording"
        return self

    async def _end(self, error: bool = False) -> None:
        await self._flush_events()
        self._ended_at = datetime.now(timezone.utc)
        self._status = "error" if error else "completed"
        if self._session_id:
            try:
                await self._client.async_client.post(
                    f"/sessions/{self._session_id}/end",
                    json={"status": self._status},
                    headers=self._get_headers(),
                )
            except Exception:
                pass

    def _add_decision(self, decision: Dict[str, Any]) -> None:
        decision["session_id"] = self._session_id
        decision["parent_id"] = None
        decision["sequence_number"] = len(self._decisions)
        self._decisions.append(decision)
        self._event_buffer.append(decision)

    async def _flush_events(self) -> None:
        if not self._event_buffer or not self._session_id:
            return
        try:
            response = await self._client.async_client.post(
                f"/sessions/{self._session_id}/events",
                json={"events": self._event_buffer},
                headers=self._get_headers(),
            )
            response.raise_for_status()
            self._event_buffer = []
        except Exception:
            pass

    @asynccontextmanager
    async def llm_call(
        self,
        model: str,
        prompt: Any,
        name: Optional[str] = None,
        metadata: Optional[Dict[str, Any]] = None
    ):
        ctx = AsyncLLMCallContext(self, model, prompt, name, metadata)
        try:
            yield ctx
        finally:
            ctx._finalize()
            if len(self._event_buffer) >= self._flush_threshold:
                await self._flush_events()

    @asynccontextmanager
    async def tool_call(
        self,
        tool_name: str,
        args: Optional[Dict[str, Any]] = None,
        name: Optional[str] = None
    ):
        ctx = AsyncToolCallContext(self, tool_name, args, name)
        try:
            yield ctx
        finally:
            ctx._finalize()
            if len(self._event_buffer) >= self._flush_threshold:
                await self._flush_events()

    async def record_decision(
        self,
        decision_type: str,
        input_data: Any,
        output_data: Any,
        metadata: Optional[Dict[str, Any]] = None
    ) -> None:
        self._add_decision({
            "id": str(uuid.uuid4()),
            "type": decision_type,
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "input": input_data,
            "output": output_data,
            "metadata": metadata or {},
            "llm_metadata": None,
            "tool_metadata": None,
        })
        if len(self._event_buffer) >= self._flush_threshold:
            await self._flush_events()

    async def record_state(self, state: Dict[str, Any], name: Optional[str] = None) -> None:
        event = {
            "id": str(uuid.uuid4()),
            "session_id": self._session_id,
            "type": "state_change",
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "name": name,
            "input": state,
            "output": None,
        }
        self._states.append(event)
        self._event_buffer.append(event)
        if len(self._event_buffer) >= self._flush_threshold:
            await self._flush_events()

    async def checkpoint(self, name: str) -> None:
        event = {
            "id": str(uuid.uuid4()),
            "session_id": self._session_id,
            "type": "checkpoint",
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "name": name,
        }
        self._event_buffer.append(event)
        if len(self._event_buffer) >= self._flush_threshold:
            await self._flush_events()

    async def __aenter__(self) -> AsyncSession:
        return await self._start()

    async def __aexit__(self, exc_type, exc_val, exc_tb):
        await self._end(error=exc_val is not None)
        return False


def get_current_session() -> Optional[Session]:
    return _current_session.get()
