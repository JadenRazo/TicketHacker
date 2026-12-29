const API_URL = import.meta.env.VITE_API_URL || '/api';

export interface TicketRating {
  id: string;
  ticketId: string;
  rating: number;
  comment?: string | null;
  createdAt: string;
}

export interface LoginResponse {
  accessToken: string;
  refreshToken: string;
  user: {
    id: string;
    tenantId: string;
    email: string;
    role: string;
  };
}

export interface Ticket {
  id: string;
  tenantId: string;
  subject: string;
  status: string;
  priority: string;
  channel: string;
  assigneeId?: string | null;
  teamId?: string | null;
  contactId: string;
  metadata?: Record<string, any> | null;
  tags?: string[];
  snoozedUntil?: string | null;
  mergedIntoId?: string | null;
  slaDeadline?: string | null;
  customFields?: Record<string, any> | null;
  createdAt: string;
  updatedAt: string;
  resolvedAt?: string | null;
  closedAt?: string | null;
  assignee?: {
    id: string;
    name: string;
    avatarUrl?: string | null;
  } | null;
  contact?: {
    id: string;
    name: string;
    email: string;
    avatarUrl?: string | null;
    metadata?: Record<string, any> | null;
  };
  team?: {
    id: string;
    name: string;
    description?: string | null;
  } | null;
  rating?: TicketRating | null;
  messages?: Message[];
  _count?: {
    messages: number;
  };
}

export interface AttachmentInfo {
  id: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  url: string;
}

export interface Message {
  id: string;
  tenantId: string;
  ticketId: string;
  senderId?: string | null;
  contactId?: string | null;
  direction: 'INBOUND' | 'OUTBOUND';
  contentText?: string | null;
  contentHtml?: string | null;
  messageType: 'TEXT' | 'NOTE' | 'SYSTEM' | 'AI_SUGGESTION';
  externalId?: string | null;
  metadata?: Record<string, any> | null;
  createdAt: string;
  sender?: {
    id: string;
    name: string;
    avatarUrl?: string | null;
  } | null;
  contact?: {
    id: string;
    name: string;
    email: string;
  } | null;
  attachments?: AttachmentInfo[];
}

export interface User {
  id: string;
  tenantId: string;
  email: string;
  name: string;
  role: string;
  avatarUrl?: string | null;
  isActive: boolean;
  lastSeenAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Contact {
  id: string;
  externalId?: string | null;
  name: string;
  email: string;
  avatarUrl?: string | null;
  channel: string;
  satisfactionRating?: number | null;
  createdAt: string;
  updatedAt: string;
  _count?: {
    tickets: number;
  };
}

export interface CannedResponse {
  id: string;
  tenantId: string;
  title: string;
  content: string;
  shortcut?: string | null;
  scope: string;
  ownerId?: string | null;
  teamId?: string | null;
  usageCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface SavedView {
  id: string;
  name: string;
  filters: Record<string, any>;
}

export interface AutomationRule {
  id: string;
  tenantId: string;
  name: string;
  conditions: Record<string, any>;
  actions: Record<string, any>;
  isActive: boolean;
  priority: number;
  createdAt: string;
}

export interface Macro {
  id: string;
  tenantId: string;
  name: string;
  description?: string | null;
  actions: Array<{ type: string; value: any }>;
  scope: string;
  ownerId?: string | null;
  teamId?: string | null;
  usageCount: number;
  createdAt: string;
}

export interface CustomFieldDefinition {
  id: string;
  tenantId: string;
  name: string;
  fieldType: 'TEXT' | 'NUMBER' | 'DROPDOWN' | 'DATE' | 'BOOLEAN';
  options?: Record<string, any> | null;
  isRequired: boolean;
  createdAt: string;
}

export interface Tenant {
  id: string;
  name: string;
  slug: string;
  plan: string;
  settings?: Record<string, any> | null;
  createdAt: string;
  updatedAt: string;
}

const SORT_MAP: Record<string, string> = {
  newest: 'createdAt:desc',
  oldest: 'createdAt:asc',
  priority: 'priority:desc',
  sla: 'slaDeadline:asc',
};

let isRefreshing = false;
let refreshQueue: Array<() => void> = [];

async function refreshToken(): Promise<boolean> {
  const refreshToken = localStorage.getItem('refreshToken');
  if (!refreshToken) {
    return false;
  }

  if (isRefreshing) {
    return new Promise((resolve) => {
      refreshQueue.push(() => resolve(true));
    });
  }

  isRefreshing = true;

  try {
    const response = await fetch(`${API_URL}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });

    if (!response.ok) {
      localStorage.removeItem('accessToken');
      localStorage.removeItem('refreshToken');
      return false;
    }

    const data = await response.json();
    localStorage.setItem('accessToken', data.accessToken);
    if (data.refreshToken) {
      localStorage.setItem('refreshToken', data.refreshToken);
    }

    refreshQueue.forEach((callback) => callback());
    refreshQueue = [];
    return true;
  } catch (error) {
    localStorage.removeItem('accessToken');
    localStorage.removeItem('refreshToken');
    return false;
  } finally {
    isRefreshing = false;
  }
}

async function fetchAPI<T>(
  endpoint: string,
  options: RequestInit = {},
  retry = true
): Promise<T> {
  const token = localStorage.getItem('accessToken');
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(`${API_URL}${endpoint}`, {
    ...options,
    headers,
  });

  if (response.status === 401 && retry) {
    const refreshed = await refreshToken();
    if (refreshed) {
      return fetchAPI<T>(endpoint, options, false);
    }
  }

  if (!response.ok) {
    const error = await response.json().catch(() => ({ message: response.statusText }));
    throw new Error(error.message || `HTTP ${response.status}`);
  }

  // Webhook delete and retry answer 204 without a body.
  if (response.status === 204) return undefined as T;

  return response.json();
}

export async function login(email: string, password: string): Promise<LoginResponse> {
  const response = await fetchAPI<LoginResponse>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  }, false);

  localStorage.setItem('accessToken', response.accessToken);
  localStorage.setItem('refreshToken', response.refreshToken);

  return response;
}

export async function getTickets(params?: {
  status?: string[];
  priority?: string[];
  channel?: string[];
  assigneeId?: string;
  search?: string;
  sortBy?: string;
  cursor?: string;
  limit?: number;
}): Promise<{ tickets: Ticket[]; nextCursor?: string | null }> {
  const query = new URLSearchParams();

  if (params) {
    if (params.status) query.append('status', params.status.join(','));
    if (params.priority) query.append('priority', params.priority.join(','));
    if (params.channel) query.append('channel', params.channel.join(','));
    if (params.assigneeId) query.append('assigneeId', params.assigneeId);
    if (params.search) query.append('search', params.search);
    if (params.sortBy) {
      const mapped = SORT_MAP[params.sortBy];
      if (mapped) {
        const [sortBy, sortOrder] = mapped.split(':');
        query.append('sortBy', sortBy);
        query.append('sortOrder', sortOrder);
      } else {
        query.append('sortBy', params.sortBy);
      }
    }
    if (params.cursor) query.append('cursor', params.cursor);
    if (params.limit) query.append('limit', params.limit.toString());
  }

  const result = await fetchAPI<{ data: Ticket[]; nextCursor: string | null }>(
    `/tickets?${query.toString()}`
  );

  return {
    tickets: result.data,
    nextCursor: result.nextCursor ?? undefined
  };
}

export async function getTicket(id: string): Promise<Ticket> {
  return fetchAPI<Ticket>(`/tickets/${id}`);
}

export async function updateTicket(
  id: string,
  data: Partial<Omit<Ticket, 'id' | 'tenantId' | 'createdAt' | 'updatedAt' | 'assignee' | 'contact' | 'team' | 'messages' | '_count'>>
): Promise<Ticket> {
  return fetchAPI<Ticket>(`/tickets/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
}

export async function snoozeTicket(id: string, until: string): Promise<Ticket> {
  return fetchAPI<Ticket>(`/tickets/${id}/snooze`, {
    method: 'POST',
    body: JSON.stringify({ until }),
  });
}

export async function mergeTickets(ticketId: string, targetTicketId: string): Promise<Ticket> {
  return fetchAPI<Ticket>(`/tickets/${ticketId}/merge`, {
    method: 'POST',
    body: JSON.stringify({ targetTicketId }),
  });
}

export async function getMessages(ticketId: string, params?: {
  cursor?: string;
  limit?: number;
}): Promise<{ messages: Message[]; nextCursor?: string | null }> {
  const query = new URLSearchParams();
  if (params?.cursor) query.append('cursor', params.cursor);
  if (params?.limit) query.append('limit', params.limit.toString());

  const result = await fetchAPI<{ data: Message[]; nextCursor: string | null }>(
    `/tickets/${ticketId}/messages?${query.toString()}`
  );

  return {
    messages: result.data,
    nextCursor: result.nextCursor ?? undefined
  };
}

export async function createMessage(
  ticketId: string,
  data: {
    contentText: string;
    contentHtml?: string;
    messageType: 'TEXT' | 'NOTE' | 'SYSTEM' | 'AI_SUGGESTION';
    attachmentIds?: string[];
  }
): Promise<Message> {
  return fetchAPI<Message>(`/tickets/${ticketId}/messages`, {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

/**
 * Uploads a file to the API and returns the created Attachment record.
 * Does not set Content-Type — the browser sets it automatically with the
 * correct multipart boundary when sending FormData.
 */
export async function uploadFile(file: File, messageId?: string): Promise<AttachmentInfo> {
  const formData = new FormData();
  formData.append('file', file);
  if (messageId) formData.append('messageId', messageId);

  const token = localStorage.getItem('accessToken');
  const response = await fetch(`${API_URL}/uploads`, {
    method: 'POST',
    headers: {
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: formData,
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({ message: response.statusText }));
    throw new Error(error.message || `HTTP ${response.status}`);
  }

  return response.json();
}

export async function bulkUpdateTickets(
  ticketIds: string[],
  updates: {
    status?: string;
    priority?: string;
    assigneeId?: string | null;
    tags?: string[];
  }
): Promise<{ updated: number }> {
  return fetchAPI<{ updated: number }>('/tickets/bulk', {
    method: 'POST',
    body: JSON.stringify({ ticketIds, updates }),
  });
}

export async function getUsers(params?: {
  search?: string;
  cursor?: string;
  limit?: number;
}): Promise<{ users: User[]; nextCursor?: string | null }> {
  const query = new URLSearchParams();
  if (params?.search) query.append('search', params.search);
  if (params?.cursor) query.append('cursor', params.cursor);
  if (params?.limit) query.append('limit', params.limit.toString());

  const result = await fetchAPI<{ data: User[]; nextCursor: string | null }>(
    `/users?${query.toString()}`
  );

  return {
    users: result.data,
    nextCursor: result.nextCursor ?? undefined
  };
}

export async function getContacts(params?: {
  search?: string;
  cursor?: string;
  limit?: number;
}): Promise<{ contacts: Contact[]; nextCursor?: string | null }> {
  const query = new URLSearchParams();
  if (params?.search) query.append('search', params.search);
  if (params?.cursor) query.append('cursor', params.cursor);
  if (params?.limit) query.append('limit', params.limit.toString());

  const result = await fetchAPI<{ data: Contact[]; nextCursor: string | null }>(
    `/contacts?${query.toString()}`
  );

  return {
    contacts: result.data,
    nextCursor: result.nextCursor ?? undefined
  };
}

export async function getCannedResponses(): Promise<CannedResponse[]> {
  return fetchAPI<CannedResponse[]>('/canned-responses');
}

export async function createCannedResponse(data: {
  title: string;
  content: string;
  shortcut?: string;
  scope: string;
}): Promise<CannedResponse> {
  return fetchAPI<CannedResponse>('/canned-responses', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function updateCannedResponse(
  id: string,
  data: Partial<{
    title: string;
    content: string;
    shortcut: string | null;
    scope: string;
  }>
): Promise<CannedResponse> {
  return fetchAPI<CannedResponse>(`/canned-responses/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
}

export async function deleteCannedResponse(id: string): Promise<void> {
  return fetchAPI<void>(`/canned-responses/${id}`, {
    method: 'DELETE',
  });
}

export async function getSavedViews(): Promise<SavedView[]> {
  return fetchAPI<SavedView[]>('/saved-views');
}

export async function getMacros(): Promise<Macro[]> {
  return fetchAPI<Macro[]>('/macros');
}

export async function executeMacro(macroId: string, ticketId: string): Promise<Ticket> {
  return fetchAPI<Ticket>(`/macros/${macroId}/execute`, {
    method: 'POST',
    body: JSON.stringify({ ticketId }),
  });
}

export async function getCustomFieldDefinitions(): Promise<CustomFieldDefinition[]> {
  return fetchAPI<CustomFieldDefinition[]>('/custom-fields');
}

export async function getTenant(): Promise<Tenant> {
  return fetchAPI<Tenant>('/tenant');
}

export async function updateTenant(
  data: Partial<Omit<Tenant, 'id' | 'createdAt' | 'updatedAt'>>
): Promise<Tenant> {
  return fetchAPI<Tenant>('/tenant', {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
}

export interface OpenClawStatus {
  connected: boolean;
  url: string;
  error?: string;
  tenantConfig: {
    openclawEnabled: boolean;
    openclawAgentMode: string;
    openclawWidgetAgent: boolean;
    openclawAutoTriage: boolean;
  };
}

export interface AgentResult {
  action: 'drafted' | 'summarized' | 'triaged' | 'escalated' | 'needs_human' | 'superseded' | 'uncertain';
  operationId?: string;
  delivery?: 'not_sent';
  notification?: 'best_effort';
  confidence: number;
  summary: string;
  toolCalls: Array<{ tool: string; args: any; result: any }>;
  draftReply?: string;
  sentiment?: string;
  suggestedTags?: string[];
}

export async function getOpenClawStatus(): Promise<OpenClawStatus> {
  return fetchAPI<OpenClawStatus>('/openclaw/status');
}

export async function aiTriageTicket(
  ticketId: string,
  model?: string,
): Promise<{ result: AgentResult }> {
  return fetchAPI<{ result: AgentResult }>(`/openclaw/agent/triage/${ticketId}`, {
    method: 'POST',
    body: JSON.stringify({ model }),
  });
}

export async function aiDraftReply(
  ticketId: string,
  model?: string,
): Promise<{ result: AgentResult }> {
  return fetchAPI<{ result: AgentResult }>(`/openclaw/agent/reply/${ticketId}`, {
    method: 'POST',
    body: JSON.stringify({ model }),
  });
}

export async function aiResolveTicket(
  ticketId: string,
  model?: string,
): Promise<{ result: AgentResult }> {
  return fetchAPI<{ result: AgentResult }>(`/openclaw/agent/resolve/${ticketId}`, {
    method: 'POST',
    body: JSON.stringify({ model }),
  });
}

export async function aiSummarizeTicket(
  ticketId: string,
  model?: string,
): Promise<{ result: AgentResult }> {
  return fetchAPI<{ result: AgentResult }>(`/openclaw/agent/summarize/${ticketId}`, {
    method: 'POST',
    body: JSON.stringify({ model }),
  });
}

export async function aiSubmitFeedback(
  ticketId: string,
  data: { action: string; rating: 'positive' | 'negative' }
): Promise<void> {
  return fetchAPI<void>(`/openclaw/agent/feedback/${ticketId}`, {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function getAutomationRules(): Promise<AutomationRule[]> {
  return fetchAPI<AutomationRule[]>('/automations');
}

export async function createAutomationRule(
  data: Pick<AutomationRule, 'name' | 'conditions' | 'actions'> & {
    isActive?: boolean;
    priority?: number;
  }
): Promise<AutomationRule> {
  return fetchAPI<AutomationRule>('/automations', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function updateAutomationRule(
  id: string,
  data: Partial<Pick<AutomationRule, 'name' | 'conditions' | 'actions' | 'isActive' | 'priority'>>
): Promise<AutomationRule> {
  return fetchAPI<AutomationRule>(`/automations/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
}

export async function deleteAutomationRule(id: string): Promise<{ message: string }> {
  return fetchAPI<{ message: string }>(`/automations/${id}`, {
    method: 'DELETE',
  });
}

export async function updateCurrentUser(data: { name?: string }): Promise<User> {
  return fetchAPI<User>('/users/me', {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
}

export interface AnalyticsOverview {
  ticketVolume: {
    total: number;
    open: number;
    pending: number;
    resolved: number;
    closed: number;
  };
  avgResolutionTimeHours: number;
  avgFirstResponseTimeMinutes: number;
  slaComplianceRate: number;
  csatAverage: number;
  ticketsByChannel: Record<string, number>;
  ticketsByPriority: Record<string, number>;
}

export interface AnalyticsTrends {
  labels: string[];
  created: number[];
  resolved: number[];
  avgResolutionHours: number[];
}

export interface AgentStat {
  id: string;
  name: string;
  ticketsAssigned: number;
  ticketsResolved: number;
  avgResolutionHours: number;
  avgFirstResponseMinutes: number;
}

export interface AnalyticsAgents {
  agents: AgentStat[];
}

export interface TagStat {
  tag: string;
  count: number;
}

export interface AnalyticsTags {
  tags: TagStat[];
}

export async function getAnalyticsOverview(period = '30d'): Promise<AnalyticsOverview> {
  return fetchAPI<AnalyticsOverview>(`/analytics/overview?period=${period}`);
}

export async function getAnalyticsTrends(period = '30d', interval = 'day'): Promise<AnalyticsTrends> {
  return fetchAPI<AnalyticsTrends>(`/analytics/trends?period=${period}&interval=${interval}`);
}

export async function getAnalyticsAgents(period = '30d'): Promise<AnalyticsAgents> {
  return fetchAPI<AnalyticsAgents>(`/analytics/agents?period=${period}`);
}

export async function getAnalyticsTags(period = '30d', limit = 20): Promise<AnalyticsTags> {
  return fetchAPI<AnalyticsTags>(`/analytics/tags?period=${period}&limit=${limit}`);
}

// ---------------------------------------------------------------------------
// Knowledge Base
// ---------------------------------------------------------------------------

export interface Article {
  id: string;
  tenantId: string;
  title: string;
  content: string;
  slug: string;
  status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  category?: string | null;
  tags: string[];
  viewCount: number;
  helpfulCount: number;
  notHelpfulCount: number;
  authorId?: string | null;
  createdAt: string;
  updatedAt: string;
  author?: {
    id: string;
    name: string;
    avatarUrl?: string | null;
  } | null;
}

export async function getArticles(params?: {
  status?: string;
  category?: string;
  search?: string;
}): Promise<Article[]> {
  const query = new URLSearchParams();
  if (params?.status) query.append('status', params.status);
  if (params?.category) query.append('category', params.category);
  if (params?.search) query.append('search', params.search);
  const qs = query.toString();
  return fetchAPI<Article[]>(`/knowledge-base/articles${qs ? `?${qs}` : ''}`);
}

export async function createArticle(data: {
  title: string;
  content: string;
  category?: string;
  tags?: string[];
}): Promise<Article> {
  return fetchAPI<Article>('/knowledge-base/articles', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function getArticle(id: string): Promise<Article> {
  return fetchAPI<Article>(`/knowledge-base/articles/${id}`);
}

export async function updateArticle(
  id: string,
  data: Partial<Pick<Article, 'title' | 'content' | 'category' | 'tags' | 'status'>>,
): Promise<Article> {
  return fetchAPI<Article>(`/knowledge-base/articles/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
}

export async function deleteArticle(id: string): Promise<void> {
  return fetchAPI<void>(`/knowledge-base/articles/${id}`, {
    method: 'DELETE',
  });
}

export async function publishArticle(id: string): Promise<Article> {
  return fetchAPI<Article>(`/knowledge-base/articles/${id}/publish`, {
    method: 'POST',
  });
}

export async function archiveArticle(id: string): Promise<Article> {
  return fetchAPI<Article>(`/knowledge-base/articles/${id}/archive`, {
    method: 'POST',
  });
}

// ---------------------------------------------------------------------------
// Contact Health Scoring
// ---------------------------------------------------------------------------

export interface HealthScore {
  score: number;
  level: 'healthy' | 'at_risk' | 'critical';
  factors: Record<string, { score: number; detail: string }>;
  lastUpdated: string;
}

export interface HealthSummary {
  total: number;
  healthy: number;
  atRisk: number;
  critical: number;
  avgScore: number;
}

export async function getContactHealth(contactId: string): Promise<HealthScore> {
  return fetchAPI<HealthScore>(`/contacts/${contactId}/health`);
}

export async function getContactHealthSummary(): Promise<HealthSummary> {
  return fetchAPI<HealthSummary>('/contacts/health-summary');
}

// ---------------------------------------------------------------------------
// Ticket Routing
// ---------------------------------------------------------------------------

export interface RoutingRule {
  conditions: {
    channel?: string;
    priority?: string;
    tags?: string[];
  };
  teamId?: string;
  assigneeId?: string;
}

export interface RoutingConfig {
  routingEnabled: boolean;
  routingRules: RoutingRule[];
}

export interface AgentLoad {
  id: string;
  name: string;
  email: string;
  openTickets: number;
}

export async function getRoutingConfig(): Promise<RoutingConfig> {
  return fetchAPI<RoutingConfig>('/routing/config');
}

export async function updateRoutingConfig(
  data: Partial<RoutingConfig>,
): Promise<RoutingConfig> {
  return fetchAPI<RoutingConfig>('/routing/config', {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
}

export async function getRoutingAgents(): Promise<AgentLoad[]> {
  return fetchAPI<AgentLoad[]>('/routing/agents');
}

// --- Notifications ---

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string;
  ticketId?: string | null;
  isRead: boolean;
  createdAt: string;
}

export async function getNotifications(params?: {
  unreadOnly?: boolean;
  limit?: number;
  cursor?: string;
}): Promise<{ notifications: NotificationItem[]; nextCursor?: string }> {
  const query = new URLSearchParams();
  if (params?.unreadOnly) query.set('unreadOnly', 'true');
  if (params?.limit) query.set('limit', params.limit.toString());
  if (params?.cursor) query.set('cursor', params.cursor);
  return fetchAPI<{ notifications: NotificationItem[]; nextCursor?: string }>(
    `/notifications?${query.toString()}`,
  );
}

export async function getUnreadNotificationCount(): Promise<{ count: number }> {
  return fetchAPI<{ count: number }>('/notifications/unread-count');
}

export async function markNotificationRead(id: string): Promise<void> {
  return fetchAPI<void>(`/notifications/${id}/read`, { method: 'PATCH' });
}

export async function markAllNotificationsRead(): Promise<void> {
  return fetchAPI<void>('/notifications/mark-all-read', { method: 'POST' });
}

// ---------------------------------------------------------------------------
// CSAT
// ---------------------------------------------------------------------------

export interface CsatSummary {
  average: number;
  total: number;
  distribution: Record<string, number>;
  trend: Array<{ date: string; average: number; count: number }>;
}

export async function getCsatSummary(period = '30d'): Promise<CsatSummary> {
  return fetchAPI<CsatSummary>(`/csat/summary?period=${period}`);
}

export async function getCsatRatings(period = '30d'): Promise<TicketRating[]> {
  return fetchAPI<TicketRating[]>(`/csat/ratings?period=${period}`);
}

export async function getCsatRatingByTicket(ticketId: string): Promise<TicketRating | null> {
  return fetchAPI<TicketRating | null>(`/csat/ratings/${ticketId}`);
}

// ----------------------------------------------------------------
// Portal API – customer-facing endpoints using a separate token
// ----------------------------------------------------------------

export interface PortalContact {
  id: string;
  name: string;
  email: string;
  channel: string;
}

export interface PortalTicket {
  id: string;
  subject: string;
  status: string;
  priority: string;
  channel: string;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
  _count?: { messages: number };
}

export interface PortalMessage {
  id: string;
  direction: 'INBOUND' | 'OUTBOUND';
  contentText: string | null;
  contentHtml: string | null;
  messageType: string;
  createdAt: string;
}

export interface PortalTicketDetail extends PortalTicket {
  messages: PortalMessage[];
}

function portalFetch<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const token = localStorage.getItem('portalToken');
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  return fetch(`${API_URL}${endpoint}`, { ...options, headers }).then(async (res) => {
    if (!res.ok) {
      const err = await res.json().catch(() => ({ message: res.statusText }));
      throw new Error(err.message || `HTTP ${res.status}`);
    }
    return res.json() as Promise<T>;
  });
}

export async function portalRequestLogin(
  tenantSlug: string,
  email: string,
): Promise<{ message: string }> {
  const res = await fetch(`${API_URL}/portal/${tenantSlug}/auth/request`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  });
  if (!res.ok) throw new Error('Failed to send login link');
  return res.json();
}

export async function portalVerifyToken(
  tenantSlug: string,
  token: string,
): Promise<{ contact: PortalContact; sessionToken: string }> {
  const res = await fetch(`${API_URL}/portal/${tenantSlug}/auth/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ message: res.statusText }));
    throw new Error(err.message || 'Failed to verify login link');
  }
  return res.json();
}

export async function portalGetTickets(): Promise<PortalTicket[]> {
  return portalFetch<PortalTicket[]>('/portal/tickets');
}

export async function portalGetTicket(ticketId: string): Promise<PortalTicketDetail> {
  return portalFetch<PortalTicketDetail>(`/portal/tickets/${ticketId}`);
}

export async function portalReplyToTicket(
  ticketId: string,
  content: string,
): Promise<PortalMessage> {
  return portalFetch<PortalMessage>(`/portal/tickets/${ticketId}/reply`, {
    method: 'POST',
    body: JSON.stringify({ content }),
  });
}

// ---------------------------------------------------------------------------
// Webhooks
// ---------------------------------------------------------------------------

export interface WebhookEndpoint {
  id: string;
  url: string;
  secret: string;
  events: string[];
  isActive: boolean;
  description?: string | null;
  createdAt: string;
}

export interface WebhookDeliveryItem {
  id: string;
  event: string;
  statusCode?: number | null;
  responseBody?: string | null;
  success: boolean;
  attempt: number;
  deliveredAt: string;
}

export async function getWebhookEndpoints(): Promise<WebhookEndpoint[]> {
  return fetchAPI<WebhookEndpoint[]>('/webhooks');
}

export async function createWebhookEndpoint(data: {
  url: string;
  events: string[];
  description?: string;
}): Promise<WebhookEndpoint> {
  return fetchAPI<WebhookEndpoint>('/webhooks', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function updateWebhookEndpoint(
  id: string,
  data: Partial<Pick<WebhookEndpoint, 'url' | 'events' | 'isActive' | 'description'>>,
): Promise<WebhookEndpoint> {
  return fetchAPI<WebhookEndpoint>(`/webhooks/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
}

export async function deleteWebhookEndpoint(id: string): Promise<void> {
  return fetchAPI<void>(`/webhooks/${id}`, {
    method: 'DELETE',
  });
}

export async function getWebhookDeliveries(
  endpointId: string,
): Promise<WebhookDeliveryItem[]> {
  return fetchAPI<WebhookDeliveryItem[]>(`/webhooks/${endpointId}/deliveries?limit=10`);
}

export async function retryWebhookDelivery(deliveryId: string): Promise<void> {
  return fetchAPI<void>(`/webhooks/deliveries/${deliveryId}/retry`, {
    method: 'POST',
  });
}
