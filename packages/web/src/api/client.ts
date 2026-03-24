import type { Session, SessionListResponse, EventListResponse } from '../types';
import { config } from '../config';

export interface GetSessionsParams {
  limit?: number;
  offset?: number;
  status?: Session['status'];
  framework?: string;
}

export interface GetEventsParams {
  limit?: number;
  offset?: number;
}

async function apiRequest<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...options?.headers,
    },
    ...options,
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`API Error ${response.status}: ${errorText || response.statusText}`);
  }

  return response.json();
}

export async function getSessions(params: GetSessionsParams = {}): Promise<SessionListResponse> {
  const searchParams = new URLSearchParams();
  if (params.limit) searchParams.set('limit', String(params.limit));
  if (params.offset) searchParams.set('offset', String(params.offset));
  if (params.status) searchParams.set('status', params.status);
  if (params.framework) searchParams.set('framework', params.framework);

  const url = `${config.apiBase}/sessions${searchParams.toString() ? `?${searchParams}` : ''}`;
  return apiRequest<SessionListResponse>(url);
}

export async function getSession(id: string): Promise<Session> {
  const url = `${config.apiBase}/sessions/${id}`;
  return apiRequest<Session>(url);
}

export async function getSessionEvents(
  sessionId: string,
  params: GetEventsParams = {}
): Promise<EventListResponse> {
  const searchParams = new URLSearchParams();
  if (params.limit) searchParams.set('limit', String(params.limit));
  if (params.offset) searchParams.set('offset', String(params.offset));

  const url = `${config.apiBase}/sessions/${sessionId}/events${searchParams.toString() ? `?${searchParams}` : ''}`;
  return apiRequest<EventListResponse>(url);
}

export async function createSession(data: {
  agentId: string;
  name?: string;
  framework?: string;
  tags?: string[];
  metadata?: Record<string, unknown>;
}): Promise<{ sessionId: string; ingestUrl: string }> {
  const url = `${config.apiBase}/sessions`;
  return apiRequest(url, {
    method: 'POST',
    body: JSON.stringify(data),
  });
}
