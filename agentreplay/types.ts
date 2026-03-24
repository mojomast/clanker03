export type EventType = 
  | 'llm_call'
  | 'tool_call' 
  | 'state_transition'
  | 'decision_point'
  | 'error'
  | 'checkpoint';

export type SessionStatus = 
  | 'active' 
  | 'completed' 
  | 'failed' 
  | 'cancelled';

export type EventStatus = 
  | 'pending' 
  | 'running' 
  | 'completed' 
  | 'failed';

export type BlobType = 
  | 'prompt'
  | 'response'
  | 'tool_input'
  | 'tool_output'
  | 'state_before'
  | 'state_after'
  | 'reasoning'
  | 'attachment';

export type DecisionType = 
  | 'tool_selection'
  | 'action_choice'
  | 'branching'
  | 'error_recovery'
  | 'user_input';

export interface Session {
  id: string;
  name: string | null;
  description: string | null;
  agentType: string;
  agentVersion: string | null;
  startedAt: number;
  endedAt: number | null;
  durationMs: number | null;
  totalEvents: number;
  totalTokens: number;
  totalCostMicros: number;
  status: SessionStatus;
  errorMessage: string | null;
  tags: string[];
  metadata: Record<string, unknown>;
  createdAt: number;
  updatedAt: number;
}

export interface Event {
  id: string;
  sessionId: string;
  eventType: EventType;
  sequenceNum: number;
  timestamp: number;
  wallClockTime: number;
  parentEventId: string | null;
  name: string | null;
  summary: string | null;
  data: Record<string, unknown>;
  inputTokens: number;
  outputTokens: number;
  durationMs: number | null;
  status: EventStatus;
  error: string | null;
}

export interface EventBlob {
  id: string;
  eventId: string;
  blobType: BlobType;
  contentCompressed: boolean;
  content: string;
  contentSizeBytes: number;
  mimeType: string;
  encoding: string;
  checksum: string | null;
}

export interface StateSnapshot {
  id: string;
  sessionId: string;
  eventId: string | null;
  sequenceNum: number;
  stateType: string;
  stateData: Record<string, unknown>;
  stateHash: string;
  baseSnapshotId: string | null;
  isDelta: boolean;
  dataSizeBytes: number;
  createdAt: number;
}

export interface DecisionPoint {
  id: string;
  eventId: string;
  sessionId: string;
  decisionType: DecisionType;
  options: DecisionOption[];
  selectedOption: string | null;
  selectionReason: string | null;
  confidenceScore: number | null;
  confidenceReasoning: string | null;
  outcomeEventIds: string[];
  createdAt: number;
}

export interface DecisionOption {
  id: string;
  label: string;
  data?: unknown;
}

export interface SessionBookmark {
  id: string;
  sessionId: string;
  eventId: string;
  sequenceNum: number;
  name: string;
  description: string | null;
  color: string;
  createdBy: string | null;
  createdAt: number;
}

export interface SessionSummary {
  sessionId: string;
  tokenUsageByModel: Record<string, number>;
  eventCounts: Record<EventType, number>;
  decisionCount: number;
  toolCallsCount: number;
  llmCallsCount: number;
  errorCount: number;
  firstLlmCallEventId: string | null;
  firstToolCallEventId: string | null;
  firstDecisionEventId: string | null;
  avgEventDurationMs: number | null;
  totalIdleTimeMs: number;
  computedAt: number;
}

export interface LLMCallEvent extends Event {
  eventType: 'llm_call';
  data: {
    model: string;
    temperature?: number;
    maxTokens?: number;
    systemPrompt?: string;
    stopSequences?: string[];
  };
}

export interface ToolCallEvent extends Event {
  eventType: 'tool_call';
  data: {
    toolName: string;
    toolVersion?: string;
    timeout?: number;
    retries?: number;
  };
}

export interface StateTransitionEvent extends Event {
  eventType: 'state_transition';
  data: {
    transitionType: 'memory_update' | 'context_switch' | 'variable_change';
    affectedKeys: string[];
  };
}

export interface DecisionPointEvent extends Event {
  eventType: 'decision_point';
  data: {
    contextSummary: string;
    alternativesConsidered: number;
    timeToDecisionMs: number;
  };
}

export interface TimelineEvent extends Event {
  blobs?: Map<BlobType, string>;
  children?: Event[];
}

export interface SessionQuery {
  sessionId: string;
  eventTypes?: EventType[];
  afterSequence?: number;
  beforeSequence?: number;
  limit?: number;
}

export interface SearchQuery {
  sessionId?: string;
  text: string;
  eventTypes?: EventType[];
  limit?: number;
}

export interface ComparisonResult {
  sequenceNum: number;
  session1Event: Event | null;
  session2Event: Event | null;
  matchType: 'exact' | 'type_match' | 'mismatch' | 'gap';
}

export interface StorageStats {
  sessionCount: number;
  totalEvents: number;
  totalBlobBytes: number;
  blobCount: number;
  oldestSession: number | null;
  newestSession: number | null;
}

export interface RetentionPolicy {
  id: string;
  agentType: string | null;
  sessionStatus: SessionStatus | null;
  retentionDays: number;
  archiveAfterDays: number | null;
  deleteBlobsAfterDays: number | null;
  compressAfterDays: number;
  name: string;
  description: string | null;
  isDefault: boolean;
}

export interface ArchiveInfo {
  id: string;
  sessionId: string;
  archivePath: string;
  archiveFormat: string;
  archiveSizeBytes: number | null;
  archivedAt: number;
  archiveReason: string | null;
  sessionName: string | null;
  sessionStartedAt: number;
  totalEvents: number;
  agentType: string;
}
