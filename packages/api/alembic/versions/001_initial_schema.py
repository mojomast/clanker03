"""Initial schema with sessions and decisions tables

Revision ID: 001
Revises: 
Create Date: 2024-01-15

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "001"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("CREATE EXTENSION IF NOT EXISTS \"uuid-ossp\"")
    
    op.create_table(
        "sessions",
        sa.Column("id", postgresql.UUID(as_uuid=True), server_default=sa.text("gen_random_uuid()"), primary_key=True),
        sa.Column("tenant_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("agent_name", sa.String(255), nullable=False),
        sa.Column("framework", sa.String(50), nullable=False),
        sa.Column("started_at", sa.TIMESTAMP(timezone=True), nullable=False, server_default=sa.text("NOW()")),
        sa.Column("ended_at", sa.TIMESTAMP(timezone=True), nullable=True),
        sa.Column("status", sa.String(20), nullable=False, server_default="recording"),
        sa.Column("root_decision_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("tags", postgresql.ARRAY(sa.Text), nullable=True),
        sa.Column("metadata", postgresql.JSONB, nullable=False, server_default=sa.text("'{}'::jsonb")),
        sa.Column("total_decisions", sa.Integer, nullable=False, server_default="0"),
        sa.Column("total_tokens", sa.Integer, nullable=False, server_default="0"),
        sa.Column("total_duration_ms", sa.Integer, nullable=True),
    )
    
    op.create_index("idx_sessions_tenant", "sessions", ["tenant_id"])
    op.create_index("idx_sessions_started", "sessions", [sa.text("started_at DESC")])
    
    op.create_table(
        "decisions",
        sa.Column("id", postgresql.UUID(as_uuid=True), server_default=sa.text("gen_random_uuid()"), primary_key=True),
        sa.Column("session_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("parent_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("sequence_number", sa.Integer, nullable=False),
        sa.Column("type", sa.String(20), nullable=False),
        sa.Column("timestamp", sa.TIMESTAMP(timezone=True), nullable=False, server_default=sa.text("NOW()")),
        sa.Column("duration_ms", sa.Integer, nullable=True),
        sa.Column("input", postgresql.JSONB, nullable=True),
        sa.Column("output", postgresql.JSONB, nullable=True),
        sa.Column("state_snapshot_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("state_delta_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("llm_metadata", postgresql.JSONB, nullable=True),
        sa.Column("tool_metadata", postgresql.JSONB, nullable=True),
        sa.Column("child_ids", postgresql.ARRAY(postgresql.UUID(as_uuid=True)), nullable=False, server_default=sa.text("'{}'::uuid[]")),
        sa.Column("is_branch_point", sa.Boolean, nullable=False, server_default="false"),
        sa.ForeignKeyConstraint(["session_id"], ["sessions.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["parent_id"], ["decisions.id"], ondelete="NO ACTION"),
        sa.UniqueConstraint("session_id", "sequence_number", name="uq_decisions_session_sequence"),
    )
    
    op.create_index("idx_decisions_session", "decisions", ["session_id", "sequence_number"])


def downgrade() -> None:
    op.drop_index("idx_decisions_session", table_name="decisions")
    op.drop_table("decisions")
    op.drop_index("idx_sessions_started", table_name="sessions")
    op.drop_index("idx_sessions_tenant", table_name="sessions")
    op.drop_table("sessions")
