from __future__ import annotations

import httpx
from typing import Optional, TYPE_CHECKING

if TYPE_CHECKING:
    from agentreplay.session import Session, AsyncSession


class AgentReplayClient:
    def __init__(
        self,
        endpoint: str = "http://localhost:3000",
        api_key: Optional[str] = None,
        tenant_id: Optional[str] = None
    ):
        self.endpoint = endpoint.rstrip("/")
        self.api_key = api_key
        self.tenant_id = tenant_id or "default"
        self._client = httpx.Client(base_url=f"{self.endpoint}/v1")
        self._async_client: Optional[httpx.AsyncClient] = None

    def session(
        self,
        name: str,
        agent_id: str = "default",
        framework: str = "custom",
        tags: Optional[list[str]] = None,
        metadata: Optional[dict] = None
    ) -> Session:
        from agentreplay.session import Session
        return Session(
            client=self,
            name=name,
            agent_id=agent_id,
            framework=framework,
            tags=tags or [],
            metadata=metadata or {}
        )

    async def asession(
        self,
        name: str,
        agent_id: str = "default",
        framework: str = "custom",
        tags: Optional[list[str]] = None,
        metadata: Optional[dict] = None
    ) -> AsyncSession:
        from agentreplay.session import AsyncSession
        return AsyncSession(
            client=self,
            name=name,
            agent_id=agent_id,
            framework=framework,
            tags=tags or [],
            metadata=metadata or {}
        )

    def close(self):
        if self._client:
            self._client.close()

    async def aclose(self):
        if self._async_client:
            await self._async_client.aclose()

    @property
    def async_client(self) -> httpx.AsyncClient:
        if self._async_client is None:
            self._async_client = httpx.AsyncClient(base_url=f"{self.endpoint}/v1")
        return self._async_client

    def __enter__(self) -> AgentReplayClient:
        return self

    def __exit__(self, *args):
        self.close()
        return False

    async def __aenter__(self) -> AgentReplayClient:
        return self

    async def __aexit__(self, *args):
        await self.aclose()
        return False
