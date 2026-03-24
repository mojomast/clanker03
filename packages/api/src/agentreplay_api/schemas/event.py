from datetime import datetime
from typing import Any, Optional
from uuid import UUID

from pydantic import BaseModel, Field


class LlmMetadata(BaseModel):
    model: Optional[str] = None
    tokens: Optional[dict[str, int]] = None


class ToolMetadata(BaseModel):
    tool_name: Optional[str] = None
    args: Optional[dict[str, Any]] = None


class EventCreate(BaseModel):
    type: str = Field(..., min_length=1, max_length=20)
    name: Optional[str] = Field(None, max_length=255)
    timestamp: datetime
    input: Optional[dict[str, Any]] = None
    output: Optional[dict[str, Any]] = None
    durationMs: Optional[int] = Field(None, alias="durationMs", ge=0)
    llmMetadata: Optional[LlmMetadata] = Field(None, alias="llmMetadata")
    toolMetadata: Optional[ToolMetadata] = Field(None, alias="toolMetadata")

    model_config = {"populate_by_name": True}


class EventBatch(BaseModel):
    events: list[EventCreate] = Field(..., min_length=1)


class EventBatchResponse(BaseModel):
    accepted: int
    eventIds: list[UUID] = Field(..., alias="eventIds")

    model_config = {"populate_by_name": True}


class EventResponse(BaseModel):
    id: UUID
    session_id: UUID
    parent_id: Optional[UUID]
    sequence_number: int
    type: str
    timestamp: datetime
    duration_ms: Optional[int]
    input: Optional[dict[str, Any]]
    output: Optional[dict[str, Any]]
    llm_metadata: Optional[dict[str, Any]]
    tool_metadata: Optional[dict[str, Any]]

    model_config = {"from_attributes": True}


class EventList(BaseModel):
    events: list[EventResponse]
    total: int
    limit: int
    offset: int

    model_config = {"from_attributes": True}
