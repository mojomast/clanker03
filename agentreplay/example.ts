import { createStore, AgentReplayStore } from './store';
import { v4 as uuid } from 'uuid';

async function example() {
  const store = createStore('./agentreplay.db');

  const sessionId = uuid();
  await store.createSession({
    id: sessionId,
    name: 'Code Review Session',
    agentType: 'code-assistant',
    agentVersion: '1.0.0'
  });

  const llmEventId = uuid();
  await store.recordEvent({
    id: llmEventId,
    sessionId,
    eventType: 'llm_call',
    name: 'Analyze code structure',
    summary: 'Initial code analysis request',
    data: { model: 'gpt-4', temperature: 0.7 },
    inputTokens: 150,
    outputTokens: 200
  });

  await store.storeBlob({
    id: uuid(),
    eventId: llmEventId,
    blobType: 'prompt',
    content: 'Analyze this codebase and identify potential improvements:\n\n```typescript\ninterface User {\n  id: string;\n  name: string;\n}\n```'
  });

  await store.storeBlob({
    id: uuid(),
    eventId: llmEventId,
    blobType: 'response',
    content: 'Based on my analysis, here are the improvements:\n\n1. Add email validation\n2. Consider adding timestamps\n3. Add a role field for permissions'
  });

  const toolEventId = uuid();
  await store.recordEvent({
    id: toolEventId,
    sessionId,
    eventType: 'tool_call',
    name: 'read_file',
    summary: 'Reading src/index.ts',
    data: { toolName: 'read_file', path: 'src/index.ts' },
    parentEventId: llmEventId,
    durationMs: 45
  });

  await store.storeBlob({
    id: uuid(),
    eventId: toolEventId,
    blobType: 'tool_input',
    content: JSON.stringify({ path: 'src/index.ts' })
  });

  await store.storeBlob({
    id: uuid(),
    eventId: toolEventId,
    blobType: 'tool_output',
    content: 'export interface Config {\n  apiKey: string;\n}\n\nexport function init(config: Config) {\n  return { apiKey: config.apiKey };\n}'
  });

  const decisionEventId = uuid();
  await store.recordEvent({
    id: decisionEventId,
    sessionId,
    eventType: 'decision_point',
    name: 'Choose refactoring approach',
    summary: 'Deciding between incremental vs. wholesale refactor',
    data: { alternativesConsidered: 2, timeToDecisionMs: 1200 }
  });

  await store.recordDecision({
    id: uuid(),
    eventId: decisionEventId,
    sessionId,
    decisionType: 'action_choice',
    options: [
      { id: 'opt-1', label: 'Incremental refactor', data: { estimatedTime: '2 days' } },
      { id: 'opt-2', label: 'Wholesale rewrite', data: { estimatedTime: '1 week' } }
    ],
    selectedOption: 'opt-1',
    selectionReason: 'Lower risk and faster time to value',
    confidenceScore: 0.85
  });

  await store.createSnapshot({
    id: uuid(),
    sessionId,
    sequenceNum: 3,
    stateType: 'memory',
    stateData: {
      filesAnalyzed: ['src/index.ts'],
      pendingTasks: ['Add email validation', 'Add timestamps'],
      contextWindow: 2500
    }
  });

  await store.endSession(sessionId, 'completed');

  const events = store.getEventsPaginated(sessionId, 0, 10);
  console.log(`Session has ${events.length} events`);

  const prompt = await store.getBlob(llmEventId, 'prompt');
  console.log('LLM Prompt:', prompt?.substring(0, 100) + '...');

  const decisions = store.getDecisions(sessionId);
  console.log(`Found ${decisions.length} decisions`);

  const state = store.getStateAtSequence(sessionId, 5);
  console.log('State at sequence 5:', state);

  const stats = store.getStorageStats();
  console.log('Storage stats:', stats);
}

example().catch(console.error);
