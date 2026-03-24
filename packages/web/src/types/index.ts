export interface Session {
  id: string;
  agent_name: string;
  framework: string;
  started_at: string;
  ended_at?: string;
  status: 'recording' | 'completed' | 'error';
  tags: string[];
  metadata: Record<string, unknown>;
  total_decisions: number;
  total_tokens: number;
  total_duration_ms?: number;
}

export interface Decision {
  id: string;
  session_id: string;
  parent_id?: string;
  sequence_number: number;
  type: 'llm_call' | 'tool_call' | 'state_change' | 'checkpoint';
  timestamp: string;
  duration_ms?: number;
  input?: Record<string, unknown>;
  output?: Record<string, unknown>;
  llm_metadata?: {
    model?: string;
    tokens?: { prompt: number; completion: number };
  };
  tool_metadata?: {
    tool_name?: string;
    args?: Record<string, unknown>;
  };
}

export interface SessionListResponse {
  sessions: Session[];
  total: number;
  limit: number;
  offset: number;
}

export interface EventListResponse {
  events: Decision[];
  total: number;
  limit: number;
  offset: number;
}
