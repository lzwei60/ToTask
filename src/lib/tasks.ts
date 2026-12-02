import type { AppDocument, Task, View } from './model';

export function isOverdue(task: Task, now = Date.now()): boolean {
  return !task.completedAt && !!task.dueAt && Date.parse(task.dueAt) < now;
}
export function sameDay(a: string, b: Date): boolean {
  return new Date(a).toDateString() === b.toDateString();
}
export function isActiveTask(task: Task, doc: AppDocument): boolean {
  return (
    !task.projectId || doc.projects.some((p) => p.id === task.projectId && p.status === 'active')
  );
}
export function tasksForView(doc: AppDocument, view: View, now = new Date()): Task[] {
  const activeProjects = new Set(
    doc.projects.filter((p) => p.status === 'active').map((p) => p.id),
  );
  const active = (task: Task) => !task.projectId || activeProjects.has(task.projectId);
  const end = new Date(now);
  end.setHours(23, 59, 59, 999);
  end.setDate(end.getDate() + 6);
  return doc.tasks.filter((task) => {
    if (task.parentId) return false;
    if (view.startsWith('project:')) return task.projectId === view.slice(8);
    if (view === 'completed') return !!task.completedAt && active(task);
    if (!active(task) || task.completedAt) return false;
    switch (view) {
      case 'all':
        return true;
      case 'inbox':
        return task.projectId === null;
      case 'today':
        return !!(
          (task.startAt && sameDay(task.startAt, now)) ||
          (task.dueAt && sameDay(task.dueAt, now))
        );
      case 'upcoming':
        return (
          !!task.dueAt &&
          Date.parse(task.dueAt) >= now.getTime() &&
          Date.parse(task.dueAt) <= end.getTime()
        );
      case 'overdue':
        return isOverdue(task, now.getTime());
      default:
        return false;
    }
  });
}
export function sortTasks(tasks: Task[], sort: 'due' | 'priority' | 'created'): Task[] {
  const weights = { high: 0, normal: 1, low: 2 };
  return [...tasks].sort((a, b) => {
    if (sort === 'priority')
      return weights[a.priority] - weights[b.priority] || a.createdAt.localeCompare(b.createdAt);
    if (sort === 'created') return b.createdAt.localeCompare(a.createdAt);
    return (
      Number(!!a.completedAt) - Number(!!b.completedAt) ||
      (a.dueAt ? Date.parse(a.dueAt) : Infinity) - (b.dueAt ? Date.parse(b.dueAt) : Infinity) ||
      a.createdAt.localeCompare(b.createdAt)
    );
  });
}
export function toggleTask(doc: AppDocument, id: string, completeChildren = false): AppDocument {
  const task = doc.tasks.find((t) => t.id === id);
  if (!task) return doc;
  const now = new Date().toISOString();
  const completing = !task.completedAt;
  return {
    ...doc,
    tasks: doc.tasks.map((t) => {
      if (t.id === id || (completeChildren && t.parentId === id)) {
        return { ...t, completedAt: completing ? now : null, snoozedUntil: null, updatedAt: now };
      }
      // Reopening a child also reopens its parent to preserve the hierarchy invariant.
      if (!completing && task.parentId === t.id) return { ...t, completedAt: null, updatedAt: now };
      return t;
    }),
  };
}
export function updateTask(doc: AppDocument, next: Task): AppDocument {
  return {
    ...doc,
    tasks: doc.tasks.map((t) => {
      if (t.id === next.id) return { ...next, updatedAt: new Date().toISOString() };
      if (t.parentId === next.id) return { ...t, projectId: next.projectId };
      return t;
    }),
  };
}
export function deleteTask(doc: AppDocument, id: string): AppDocument {
  return { ...doc, tasks: doc.tasks.filter((t) => t.id !== id && t.parentId !== id) };
}
export function projectProgress(
  doc: AppDocument,
  projectId: string,
): { total: number; done: number; percent: number } {
  const tasks = doc.tasks.filter((t) => t.projectId === projectId && !t.parentId);
  const done = tasks.filter((t) => t.completedAt).length;
  return {
    total: tasks.length,
    done,
    percent: tasks.length ? Math.round((done / tasks.length) * 100) : 0,
  };
}
export function toLocalInput(value: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  const shifted = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return shifted.toISOString().slice(0, 16);
}
export function fromLocalInput(value: string): string | null {
  return value ? new Date(value).toISOString() : null;
}
export function displayTime(value: string | null): string {
  if (!value) return '未设置时间';
  const date = new Date(value);
  const today = new Date();
  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);
  const prefix = sameDay(value, today)
    ? '今天'
    : sameDay(value, tomorrow)
      ? '明天'
      : `${date.getMonth() + 1}月${date.getDate()}日`;
  return `${prefix} ${date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })}`;
}
