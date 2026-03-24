from datetime import datetime
from typing import Any, Optional
from uuid import UUID

from pydantic import BaseModel, Field


class SessionCreate(BaseModel):
    agentId: str = Field(..., alias="agentId", min_length=1, max_length=255)
    name: Optional[str] = Field(None, max_length=255)
    framework: str = Field(default="custom", max_length=50)
    tags: list[str] = Field(default_factory=list)
    metadata: dict[str, Any] = Field(default_factory=dict)

    model_config = {"populate_by_name": True}


class SessionResponse(BaseModel):
    sessionId: UUID = Field(..., alias="sessionId")
    ingestUrl: str = Field(..., alias="ingestUrl")

    model_config = {"populate_by_name": True, "from_attributes": True}


class SessionListItem(BaseModel):
    id: UUID
    agent_name: str
    framework: str
    started_at: datetime
    ended_at: Optional[datetime]
    status: str
    tags: list[str]
    session_metadata: dict[str, Any] = Field(alias="metadata")
    total_decisions: int
    total_tokens: int
    total_duration_ms: Optional[int]

    model_config = {"from_attributes": True, "populate_by_name": True}


class SessionList(BaseModel):
    sessions: list[SessionListItem]
    total: int
    limit: int
    offset: int

    model_config = {"from_attributes": True}
