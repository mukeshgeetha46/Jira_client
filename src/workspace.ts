import { useOutletContext } from 'react-router';
import type { CreateIssueOptions } from './create-dialogs';
import type { Project } from './types';

export type WorkspaceActions = { createIssue: (initial?: CreateIssueOptions) => void; createProject: () => void };
export const useWorkspace = () => useOutletContext<WorkspaceActions>();
export type ProjectWorkspace = WorkspaceActions & { project: Project; writable: boolean; admin: boolean };
export const useProjectWorkspace = () => useOutletContext<ProjectWorkspace>();
