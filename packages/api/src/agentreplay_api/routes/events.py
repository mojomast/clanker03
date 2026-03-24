from typing import Any, Optional
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from agentreplay_api.db.database import async_session_maker
from agentreplay_api.db.models import Decision, Session
from agentreplay_api.schemas.event import EventBatch, EventBatchResponse, EventList, EventResponse

router = APIRouter(tags=["events"])


async def get_db() -> Any:
    async with async_session_maker() as session:
        yield session


def get_tenant_id() -> UUID:
    return UUID("00000000-0000-0000-0000-000000000001")


@router.post("/{session_id}/events", response_model=EventBatchResponse, status_code=200)
async def create_events(
    session_id: UUID,
    data: EventBatch,
    db: AsyncSession = Depends(get_db),
    tenant_id: UUID = Depends(lambda: get_tenant_id()),
) -> EventBatchResponse:
    session_result = await db.execute(
        select(Session).where(Session.id == session_id, Session.tenant_id == tenant_id)
    )
    session = session_result.scalar_one_or_none()
    
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
    
    if session.status == "completed":
        raise HTTPException(status_code=400, detail="Session is completed")
    
    count_result = await db.execute(
        select(func.count()).where(Decision.session_id == session_id)
    )
    current_count = count_result.scalar() or 0
    
    event_ids: list[UUID] = []
    total_tokens = 0
    total_duration = 0
    
    for idx, event in enumerate(data.events):
        event_id = uuid4()
        event_ids.append(event_id)
        
        llm_metadata = None
        if event.llmMetadata:
            llm_metadata = event.llmMetadata.model_dump(exclude_none=True)
            if event.llmMetadata.tokens:
                total_tokens += event.llmMetadata.tokens.get("prompt", 0)
                total_tokens += event.llmMetadata.tokens.get("completion", 0)
        
        tool_metadata = None
        if event.toolMetadata:
            tool_metadata = event.toolMetadata.model_dump(exclude_none=True)
        
        event_input = event.input or {}
        if event.name:
            event_input["_event_name"] = event.name
        
        duration_ms = event.durationMs
        if duration_ms:
            total_duration += duration_ms
        
        decision = Decision(
            id=event_id,
            session_id=session_id,
            parent_id=None,
            sequence_number=current_count + idx + 1,
            type=event.type,
            timestamp=event.timestamp,
            duration_ms=duration_ms,
            input=event_input,
            output=event.output,
            llm_metadata=llm_metadata,
            tool_metadata=tool_metadata,
            child_ids=[],
            is_branch_point=False,
        )
        db.add(decision)
    
    session.total_decisions += len(data.events)
    session.total_tokens += total_tokens
    if session.total_duration_ms is None:
        session.total_duration_ms = total_duration
    else:
        session.total_duration_ms += total_duration
    
    await db.commit()
    
    return EventBatchResponse(
        accepted=len(event_ids),
        eventIds=event_ids,
    )


@router.get("/{session_id}/events", response_model=EventList)
async def list_events(
    session_id: UUID,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    db: AsyncSession = Depends(get_db),
    tenant_id: UUID = Depends(lambda: get_tenant_id()),
) -> EventList:
    session_result = await db.execute(
        select(Session).where(Session.id == session_id, Session.tenant_id == tenant_id)
    )
    session = session_result.scalar_one_or_none()
    
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
    
    count_query = select(func.count()).where(Decision.session_id == session_id)
    total_result = await db.execute(count_query)
    total = total_result.scalar() or 0
    
    query = (
        select(Decision)
        .where(Decision.session_id == session_id)
        .order_by(Decision.sequence_number)
        .offset(offset)
        .limit(limit)
    )
    result = await db.execute(query)
    events = result.scalars().all()
    
    return EventList(
        events=[EventResponse.model_validate(e) for e in events],
        total=total,
        limit=limit,
        offset=offset,
    )
