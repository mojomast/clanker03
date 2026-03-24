from datetime import datetime, timezone
from typing import Any, Optional
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from agentreplay_api.db.database import async_session_maker
from agentreplay_api.db.models import Session
from agentreplay_api.schemas.session import SessionCreate, SessionList, SessionListItem, SessionResponse

router = APIRouter(prefix="/sessions", tags=["sessions"])


async def get_db() -> Any:
    async with async_session_maker() as session:
        yield session


def get_tenant_id() -> UUID:
    return UUID("00000000-0000-0000-0000-000000000001")


def generate_ingest_url(session_id: UUID) -> str:
    return f"wss://api.agentreplay.io/v1/sessions/{session_id}/events"


@router.post("", response_model=SessionResponse, status_code=201)
async def create_session(
    data: SessionCreate,
    db: AsyncSession = Depends(get_db),
    tenant_id: UUID = Depends(lambda: get_tenant_id()),
) -> SessionResponse:
    session = Session(
        id=uuid4(),
        tenant_id=tenant_id,
        agent_name=data.name or data.agentId,
        framework=data.framework,
        started_at=datetime.now(timezone.utc),
        status="recording",
        tags=data.tags,
        session_metadata=data.metadata,
    )
    db.add(session)
    await db.commit()
    await db.refresh(session)
    
    return SessionResponse(
        sessionId=session.id,
        ingestUrl=generate_ingest_url(session.id),
    )


@router.get("", response_model=SessionList)
async def list_sessions(
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    status: Optional[str] = Query(default=None),
    framework: Optional[str] = Query(default=None),
    db: AsyncSession = Depends(get_db),
    tenant_id: UUID = Depends(lambda: get_tenant_id()),
) -> SessionList:
    query = select(Session).where(Session.tenant_id == tenant_id)
    
    if status:
        query = query.where(Session.status == status)
    if framework:
        query = query.where(Session.framework == framework)
    
    count_query = select(func.count()).select_from(query.subquery())
    total_result = await db.execute(count_query)
    total = total_result.scalar() or 0
    
    query = query.order_by(Session.started_at.desc()).offset(offset).limit(limit)
    result = await db.execute(query)
    sessions = result.scalars().all()
    
    return SessionList(
        sessions=[SessionListItem.model_validate(s) for s in sessions],
        total=total,
        limit=limit,
        offset=offset,
    )


@router.get("/{session_id}", response_model=SessionListItem)
async def get_session(
    session_id: UUID,
    db: AsyncSession = Depends(get_db),
    tenant_id: UUID = Depends(lambda: get_tenant_id()),
) -> SessionListItem:
    result = await db.execute(
        select(Session).where(Session.id == session_id, Session.tenant_id == tenant_id)
    )
    session = result.scalar_one_or_none()
    
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
    
    return SessionListItem.model_validate(session)
