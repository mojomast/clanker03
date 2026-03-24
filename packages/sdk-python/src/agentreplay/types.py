from pydantic import BaseModel
from typing import Optional, Literal
from datetime import datetime


class LLMMetadata(BaseModel):
    model: str
    tokens: dict[str, int]
    temperature: Optional[float] = None


class ToolMetadata(BaseModel):
    tool_name: str
    success: bool
    error: Optional[str] = None


class Decision(BaseModel):
    id: str
    session_id: str
    parent_id: Optional[str]
    sequence_number: int
    type: Literal["llm_call", "tool_call", "state_change", "checkpoint"]
    timestamp: datetime
    duration_ms: Optional[int]
    input: Optional[dict]
    output: Optional[dict]
    llm_metadata: Optional[LLMMetadata]
    tool_metadata: Optional[ToolMetadata]


class Session(BaseModel):
    id: str
    tenant_id: str
    agent_name: str
    framework: str
    started_at: datetime
    ended_at: Optional[datetime]
    status: Literal["recording", "completed", "error"]
    tags: list[str]
    metadata: dict
    total_decisions: int
    total_tokens: int
    total_duration_ms: Optional[int]
