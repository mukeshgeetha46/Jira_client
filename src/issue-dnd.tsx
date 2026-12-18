import { useRef, useState, type ReactNode } from 'react';
import { DndContext, DragOverlay, KeyboardSensor, PointerSensor, closestCenter, pointerWithin, useDroppable, useSensor, useSensors, type CollisionDetection, type DragEndEvent, type KeyboardCoordinateGetter } from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { getData, errorMessage } from './api';
import { invalidateIssue, projectIssueQuery, queries } from './queries';
import type { Issue, Member, Sprint, Status } from './types';
import { Avatar, Icon, IssueAnchor, PriorityMark, StatusBadge, useToast } from './ui';

export interface DragGroup {
  id: string; lane: string; title: string; issues: Issue[]; status?: Status; sprint?: Sprint | null; disabled?: boolean;
}

type DragData = { groupId: string; issue?: Issue };
type Move = { issue: Issue; group: DragGroup; beforeKey?: string; afterKey?: string };

function IssueFace({ issue, member, compact = false, overlay = false }: { issue: Issue; member?: Member; compact?: boolean; overlay?: boolean }) {
  const type = issue.typeName.toLowerCase();
  return <><div className="drag-card-body"><div className="drag-card-key"><span className={`issue-type-icon ${type}`}><Icon name={type === 'epic' ? 'layers' : 'check'} size={12}/></span>{issue.issueKey}{compact && <StatusBadge status={issue.statusName} category={issue.statusCategory}/>}</div>
    {overlay ? <strong className="drag-card-title">{issue.title}</strong> : <IssueAnchor issueKey={issue.issueKey} className="drag-card-title">{issue.title}</IssueAnchor>}
    {!compact && !!issue.labels.length && <div className="drag-card-labels">{issue.labels.map((label) => <span key={label.id} className="issue-label"><i style={{ background: label.color }}/>{label.name}</span>)}</div>}
  </div><div className="drag-card-footer"><PriorityMark priority={issue.priority}/><span className="drag-card-points" title="Story points">{issue.storyPoints ?? '—'}</span><Avatar size="small" name={member?.name ?? issue.assigneeName} url={member?.avatarUrl}/></div></>;
}

function SortableIssue({ issue, group, member, compact, disabled }: { issue: Issue; group: DragGroup; member?: Member; compact: boolean; disabled: boolean }) {
  const sortable = useSortable({ id: issue.id, data: { groupId: group.id, issue } satisfies DragData, disabled });
  const style = { transform: CSS.Transform.toString(sortable.transform), transition: sortable.transition, opacity: sortable.isDragging ? 0.35 : undefined };
  return <article ref={sortable.setNodeRef} style={style} className={`drag-card ${compact ? 'backlog-card' : 'board-card'} ${sortable.isOver ? 'drag-card-over' : ''}`} data-issue-key={issue.issueKey}>
    {!disabled && <button ref={sortable.setActivatorNodeRef} type="button" className="drag-handle" {...sortable.attributes} {...sortable.listeners} aria-label={`Drag ${issue.issueKey}`} title={`Drag ${issue.issueKey}`}><Icon name="grip" size={16}/></button>}
    <IssueFace issue={issue} member={member} compact={compact}/>
  </article>;
}

export function IssueDropGroup({ group, members, compact = false, disabled }: { group: DragGroup; members: Member[]; compact?: boolean; disabled: boolean }) {
  const locked = disabled || !!group.disabled;
  const drop = useDroppable({ id: group.id, data: { groupId: group.id } satisfies DragData, disabled: locked });
  return <div ref={drop.setNodeRef} className={`issue-drop-group ${compact ? 'compact-drop' : ''} ${drop.isOver ? 'drop-over' : ''}`} data-drop-group={group.id} aria-label={`${group.title} issues`}>
    <SortableContext id={group.id} items={group.issues.map((issue) => issue.id)} strategy={verticalListSortingStrategy}>
      {group.issues.map((issue) => <SortableIssue key={issue.id} issue={issue} group={group} member={members.find((member) => member.id === issue.assigneeId)} compact={compact} disabled={locked}/>)}
    </SortableContext>
    {!group.issues.length && <div className="drop-empty">{locked ? 'No issues' : 'Drop an issue here'}</div>}
  </div>;
}

function optimisticIssues(previous: Issue[], move: Move) {
  const { issue, group, beforeKey, afterKey } = move;
  const updated = { ...issue };
  if (group.status) {
    updated.statusId = group.status.id; updated.statusName = group.status.name; updated.statusCategory = group.status.category;
  }
  if ('sprint' in group) { updated.sprintId = group.sprint?.id ?? null; updated.sprintName = group.sprint?.name ?? null; }
  const result = previous.filter((item) => item.id !== issue.id);
  const anchor = beforeKey || afterKey;
  const at = anchor ? result.findIndex((item) => item.issueKey === anchor) : -1;
  result.splice(at < 0 ? result.length : at + (afterKey ? 1 : 0), 0, updated);
  return result;
}

export function IssueDragWorkspace({ projectKey, groups, members, writable, mode, children }: {
  projectKey: string; groups: DragGroup[]; members: Member[]; writable: boolean; mode: 'board' | 'backlog'; children: (moving: boolean) => ReactNode;
}) {
  const client = useQueryClient();
  const toast = useToast();
  const cacheKey = projectIssueQuery(projectKey).queryKey;
  const [activeIssue, setActiveIssue] = useState<Issue | null>(null);
  const keyboardTarget = useRef<string | null>(null);
  const mutation = useMutation({
    mutationFn: ({ issue, group, beforeKey, afterKey }: Move) => getData<Issue>(`/issues/${issue.issueKey}/rank`, { method: 'PATCH', body: {
      ...(group.status && { statusId: group.status.id }), ...('sprint' in group && { sprintId: group.sprint?.id ?? null }),
      ...(beforeKey && { beforeKey }), ...(afterKey && { afterKey }),
    } }),
    onMutate: async (move) => {
      await client.cancelQueries({ queryKey: cacheKey });
      const previous = client.getQueryData<Issue[]>(cacheKey);
      if (previous) client.setQueryData(cacheKey, optimisticIssues(previous, move));
      return previous;
    },
    onError: (error, _move, previous) => { if (previous) client.setQueryData(cacheKey, previous); toast(errorMessage(error), 'error'); },
    onSuccess: (updated) => {
      client.setQueryData<Issue[]>(cacheKey, (items) => items?.map((item) => item.id === updated.id ? updated : item));
      client.setQueryData(queries.issue(updated.issueKey).queryKey, updated);
      toast(`${updated.issueKey} moved`);
    },
    onSettled: (_data, _error, move) => invalidateIssue(client, move.issue.issueKey, []),
  });

  const findGroup = (id?: string) => groups.find((group) => group.id === id);
  const dropGroup = (data: DragData | undefined) => findGroup(data?.groupId);
  const isAllowed = (source: DragGroup | undefined, target: DragGroup | undefined) => !!source && !!target && source.lane === target.lane && !target.disabled;

  const coordinateGetter: KeyboardCoordinateGetter = (event, { active, context, currentCoordinates }) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.code)) return;
    event.preventDefault();
    const source = dropGroup(context.active?.data.current as DragData | undefined) ?? groups.find((group) => group.issues.some((issue) => issue.id === String(active)));
    const focused = keyboardTarget.current || String(active);
    const current = groups.find((group) => group.id === focused || group.issues.some((issue) => issue.id === focused)) ?? source;
    if (!current || !source) return;
    const eligible = groups.filter((group) => isAllowed(source, group));
    const adjacent = event.code === 'ArrowRight' || event.code === 'ArrowDown' ? 1 : -1;
    const horizontal = event.code === 'ArrowLeft' || event.code === 'ArrowRight';
    const available = current.issues.filter((issue) => issue.id !== String(active));
    let next: string | undefined;
    if (!horizontal) {
      const index = current.issues.findIndex((issue) => issue.id === focused);
      const target = current.issues[index + adjacent];
      if (target && target.id !== String(active)) next = target.id;
      else if (target?.id === String(active)) next = current.issues[index + adjacent * 2]?.id;
      else if (focused === current.id && available.length) next = adjacent > 0 ? available[0].id : available.at(-1)?.id;
    }
    if (!next && (horizontal || mode === 'backlog')) {
      const target = eligible[eligible.findIndex((group) => group.id === current.id) + adjacent];
      if (target) next = target.issues.length ? (adjacent > 0 ? target.issues[0].id : target.issues.at(-1)!.id) : target.id;
    }
    if (!next) return;
    keyboardTarget.current = next;
    const rectangle = context.droppableRects.get(next) ?? context.droppableContainers.get(next)?.node.current?.getBoundingClientRect();
    if (!rectangle) return currentCoordinates;
    const size = context.collisionRect;
    return { x: rectangle.left + (rectangle.width - (size?.width ?? rectangle.width)) / 2, y: rectangle.top + Math.max(0, (rectangle.height - (size?.height ?? rectangle.height)) / 2) };
  };
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor, { coordinateGetter }));
  const collision: CollisionDetection = (args) => {
    const source = dropGroup(args.active.data.current as DragData | undefined);
    const containers = args.droppableContainers.filter((container) => container.id !== args.active.id && isAllowed(source, dropGroup(container.data.current as DragData | undefined)));
    if (keyboardTarget.current) {
      const target = containers.find((container) => container.id === keyboardTarget.current);
      return target ? [{ id: target.id }] : [];
    }
    const candidates = { ...args, droppableContainers: containers };
    if (!args.pointerCoordinates) return closestCenter(candidates);
    const hits = pointerWithin(candidates);
    const cardHits = hits.filter((hit) => (containers.find((container) => container.id === hit.id)?.data.current as DragData | undefined)?.issue);
    return cardHits.length ? cardHits : hits;
  };

  function finish(event: DragEndEvent) {
    const target = keyboardTarget.current;
    keyboardTarget.current = null;
    setActiveIssue(null);
    const from = event.active.data.current as DragData | undefined;
    const targetGroup = target ? groups.find((entry) => entry.id === target || entry.issues.some((item) => item.id === target)) : undefined;
    const over: DragData | undefined = targetGroup ? { groupId: targetGroup.id, issue: targetGroup.issues.find((item) => item.id === target) } : event.over?.data.current as DragData | undefined;
    const source = dropGroup(from);
    const group = dropGroup(over);
    const issue = from?.issue;
    if (!writable || mutation.isPending || !issue || !group || !source || !isAllowed(source, group) || (event.activatorEvent.type === 'keydown' && !target)) return;
    const original = group.issues.filter((item) => item.id !== issue.id);
    const targetIssue = over?.issue;
    const sourcePosition = source.issues.findIndex((item) => item.id === issue.id);
    let index = original.length;
    if (targetIssue && targetIssue.id !== issue.id) {
      const targetPosition = group.issues.findIndex((item) => item.id === targetIssue.id);
      const translated = event.active.rect.current.translated;
      const destination = event.over?.rect;
      const after = source.id === group.id ? sourcePosition < targetPosition : event.activatorEvent.type !== 'keydown' && !!translated && !!destination && translated.top + translated.height / 2 > destination.top + destination.height / 2;
      index = original.findIndex((item) => item.id === targetIssue.id) + (after ? 1 : 0);
    }
    if (source.id === group.id && index === sourcePosition) return;
    const beforeKey = original[index]?.issueKey;
    const afterKey = !beforeKey && index > 0 ? original[index - 1]?.issueKey : undefined;
    mutation.mutate({ issue, group, beforeKey, afterKey });
  }

  return <DndContext sensors={sensors} collisionDetection={collision} autoScroll={{ acceleration: 4, interval: 10, threshold: { x: .12, y: .15 } }} onDragStart={(event) => { keyboardTarget.current = null; setActiveIssue((event.active.data.current as DragData | undefined)?.issue ?? null); }} onDragCancel={() => { keyboardTarget.current = null; setActiveIssue(null); }} onDragEnd={finish}>
    {children(mutation.isPending)}
    <DragOverlay dropAnimation={null}>{activeIssue && <div className={`drag-card drag-overlay ${mode === 'backlog' ? 'backlog-card' : 'board-card'}`}><IssueFace issue={activeIssue} member={members.find((member) => member.id === activeIssue.assigneeId)} compact={mode === 'backlog'} overlay/></div>}</DragOverlay>
  </DndContext>;
}

