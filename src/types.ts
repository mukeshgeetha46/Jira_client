export type Priority = 'lowest' | 'low' | 'medium' | 'high' | 'highest';
export type Category = 'todo' | 'in_progress' | 'done';
export type Kind = 'epic' | 'standard' | 'subtask';
export type ProjectRole = 'admin' | 'member' | 'viewer';

export interface User {
  id: string; name: string; email: string; avatarUrl: string | null; globalRole: 'admin' | 'user'; isActive: boolean; createdAt: string;
}

export interface Member {
  id: string; name: string; email: string; avatarUrl: string | null; role: ProjectRole; isActive: boolean;
}

export interface Project {
  id: string; name: string; key: string; description: string; leadId: string | null;
  isArchived: boolean; role: ProjectRole | null; createdAt: string; updatedAt: string;
}

export interface IssueType { id: string; key: string; name: string; kind: Kind }
export interface Status { id: string; workflowId: string; name: string; category: Category; position: number }
export interface Label { id: string; name: string; color: string }
export interface Workflow { id: string; name: string; isDefault: boolean; statuses: Status[] }
export interface ProjectSettings { issueTypes: IssueType[]; workflows: Workflow[]; labels: Label[] }

export interface Sprint {
  id: string; projectId: string; name: string; goal: string; startDate: string | null; endDate: string | null;
  state: 'planned' | 'active' | 'completed'; startedAt: string | null; completedAt: string | null;
  committedPoints: number | null; completedPoints: number | null; issueCount: number; scopePoints: number; remainingPoints: number;
}

export interface Burndown {
  sprint: Sprint;
  points: { date: string; scopePoints: number; remainingPoints: number; remainingIssues: number; idealRemainingPoints: number | null }[];
}

export interface Velocity { id: string; name: string; completedAt: string; committedPoints: number; completedPoints: number }

export interface IssueSummary {
  id: string; issueKey: string; projectKey: string; title: string; priority: Priority;
  statusId: string; statusName: string; statusCategory: Category; assigneeId: string | null;
  dueDate: string | null; storyPoints: number | null; updatedAt: string;
}

export interface Issue extends IssueSummary {
  projectId: string; description: string; typeId: string; typeName: string; typeKind: Kind; workflowId: string;
  assigneeName: string | null; reporterId: string | null; reporterName: string | null; parentId: string | null;
  parentKey: string | null; sprintId: string | null; sprintName: string | null; startDate: string | null;
  rank: string; resolution: string | null; resolvedAt: string | null; labels: Label[]; isWatching: boolean; createdAt: string;
}

export type IssueEdits = Partial<Pick<Issue, 'title' | 'description' | 'typeId' | 'statusId' | 'priority' | 'assigneeId' | 'parentId' | 'sprintId' | 'storyPoints' | 'startDate' | 'dueDate' | 'rank' | 'resolution'>> & { labelIds?: string[] };

export interface IssueSearch {
  project?: string; status?: string; type?: string; priority?: Priority; assignee?: string; reporter?: string;
  label?: string; sprint?: string; epic?: string; dueFrom?: string; dueTo?: string; q?: string;
  sort?: 'created' | 'updated' | 'priority' | 'due' | 'rank' | 'key' | 'title'; direction?: 'asc' | 'desc'; page?: number; limit?: number;
}

export interface Page<T> { data: T[]; pagination: { page: number; limit: number; total: number; totalPages: number } }
export interface SavedFilter { id: string; name: string; query: IssueSearch; createdAt: string }
export interface Comment { id: string; issueId: string; authorId: string | null; authorName: string | null; body: string; editedAt: string | null; createdAt: string }
export interface Attachment { id: string; issueId: string; uploaderId: string | null; fileName: string; mimeType: string; size: number; createdAt: string }
export interface ProjectAttachment extends Attachment { issueKey: string; issueTitle: string; uploaderName: string | null }
export interface AttachmentSearch { q?: string; uploader?: string; kind?: 'image' | 'pdf' | 'text'; from?: string; to?: string; page: number; limit: number }
export interface ProjectForm { id: string; name: string; description: string; typeId: string | null; typeName: string | null; questions: string[]; isActive: boolean; submissionCount: number }
export interface FormSubmission { issueKey: string; title: string; statusName: string; statusCategory: Category; createdAt: string }
export interface ProjectGoal { id: string; name: string; description: string; targetDate: string | null; progress: number; issueIds: string[]; completedCount: number; issueCount: number }
export interface ProjectComponent { id: string; name: string; description: string; leadId: string | null; leadName: string | null; issueIds: string[]; issueCount: number }
export type LinkType = 'blocks' | 'is blocked by' | 'relates to' | 'duplicates';
export interface IssueLink { id: string; issueId: string; issueKey: string; title: string; linkType: LinkType; direction: 'incoming' | 'outgoing'; createdAt: string }
export interface Worklog { id: string; issueId: string; userId: string | null; userName: string | null; minutes: number; description: string; loggedAt: string; createdAt: string }
export interface HistoryEvent { id: string; userId: string | null; userName: string | null; field: string; oldValue: unknown; newValue: unknown; oldLabel?: string | null; newLabel?: string | null; createdAt: string; issueKey?: string; title?: string }
export interface Notification { id: string; type: string; message: string; issueId: string | null; issueKey: string | null; isRead: boolean; createdAt: string }
export interface Report {
  byStatus: { statusId: string; projectKey: string; name: string; category: Category; count: number }[];
  byAssignee: { userId: string | null; name: string; count: number }[];
  byPriority: { priority: Priority; count: number }[];
  createdVsResolved: { date: string; created: number; resolved: number }[];
}
export interface Dashboard extends Report {
  myOpenIssues: IssueSummary[];
  recentlyViewed: (IssueSummary & { viewedAt: string })[];
  recentActivity: HistoryEvent[];
}
