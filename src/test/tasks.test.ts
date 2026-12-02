import { describe, expect, it } from 'vitest';
import { createTask, documentSchema, emptyDocument, type Project } from '../lib/model';
import {
  deleteTask,
  fromLocalInput,
  isOverdue,
  projectProgress,
  sortTasks,
  tasksForView,
  toLocalInput,
  toggleTask,
  updateTask,
} from '../lib/tasks';
import { parseBackup } from '../lib/repository';
const now = new Date('2026-12-02T10:00:00+08:00');
const project = (id = 'p1'): Project => ({
  id,
  name: '测试项目',
  description: '',
  color: 'violet',
  status: 'active',
  startAt: null,
  dueAt: null,
  createdAt: now.toISOString(),
  remindersFrom: null,
});
const task = (id = 't1') => ({
  ...createTask('测试任务', 'p1', emptyDocument().settings),
  id,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: now.toISOString(),
});
function fixture() {
  return { ...emptyDocument(), projects: [project()], tasks: [task()] };
}

describe('task lifecycle', () => {
  it('creates a local inbox task without requiring a date', () => {
    const t = createTask('  想法  ', null, emptyDocument().settings);
    expect(t.title).toBe('想法');
    expect(t.projectId).toBeNull();
    expect(t.dueAt).toBeNull();
  });
  it('completes and reopens a task', () => {
    const completed = toggleTask(fixture(), 't1');
    expect(completed.tasks[0].completedAt).not.toBeNull();
    expect(toggleTask(completed, 't1').tasks[0].completedAt).toBeNull();
  });
  it('completes children together when explicitly requested', () => {
    const doc = fixture();
    doc.tasks.push({ ...task('child'), parentId: 't1' });
    expect(toggleTask(doc, 't1', true).tasks.every((t) => !!t.completedAt)).toBe(true);
  });
  it('reopening a child reopens the parent', () => {
    const doc = fixture();
    doc.tasks.push({ ...task('child'), parentId: 't1' });
    const next = toggleTask(toggleTask(doc, 't1', true), 'child');
    expect(next.tasks.every((t) => !t.completedAt)).toBe(true);
    expect(documentSchema.safeParse(next).success).toBe(true);
  });
  it('moves children with their parent', () => {
    const doc = fixture();
    doc.projects.push(project('p2'));
    doc.tasks.push({ ...task('child'), parentId: 't1' });
    const moved = updateTask(doc, { ...doc.tasks[0], projectId: 'p2' });
    expect(moved.tasks.every((t) => t.projectId === 'p2')).toBe(true);
  });
  it('deletes children with their parent', () => {
    const doc = fixture();
    doc.tasks.push({ ...task('child'), parentId: 't1' });
    expect(deleteTask(doc, 't1').tasks).toHaveLength(0);
  });
  it('does not count subtasks twice in project progress', () => {
    const doc = fixture();
    doc.tasks.push({ ...task('child'), parentId: 't1', completedAt: now.toISOString() });
    expect(projectProgress(doc, 'p1')).toEqual({ total: 1, done: 0, percent: 0 });
  });
  it('handles an empty project without NaN', () =>
    expect(projectProgress(emptyDocument(), 'none').percent).toBe(0));
});
describe('views and dates', () => {
  it('calculates overdue only for unfinished timed tasks', () => {
    const t = { ...task(), dueAt: '2026-12-02T01:00:00.000Z' };
    expect(isOverdue(t, now.getTime())).toBe(true);
    expect(isOverdue({ ...t, completedAt: now.toISOString() }, now.getTime())).toBe(false);
    expect(isOverdue(task(), now.getTime())).toBe(false);
  });
  it('omits archived and completed projects from daily views', () => {
    const doc = fixture();
    doc.tasks[0].dueAt = now.toISOString();
    doc.projects[0].status = 'archived';
    expect(tasksForView(doc, 'all', now)).toHaveLength(0);
    expect(tasksForView(doc, 'project:p1', now)).toHaveLength(1);
  });
  it('shows inbox tasks without project records', () => {
    const doc = emptyDocument();
    doc.tasks.push({ ...task(), projectId: null });
    expect(tasksForView(doc, 'inbox', now)).toHaveLength(1);
  });
  it('does not duplicate children in aggregate views', () => {
    const doc = fixture();
    doc.tasks.push({ ...task('child'), parentId: 't1' });
    expect(tasksForView(doc, 'all', now)).toHaveLength(1);
  });
  it('upcoming includes future deadlines and excludes overdue', () => {
    const doc = fixture();
    doc.tasks[0].dueAt = '2026-12-03T02:00:00.000Z';
    doc.tasks.push({ ...task('past'), dueAt: '2026-12-01T02:00:00.000Z' });
    expect(tasksForView(doc, 'upcoming', now).map((t) => t.id)).toEqual(['t1']);
  });
  it('sorts dated tasks before undated ones without mutating input', () => {
    const tasks = [task('undated'), { ...task('dated'), dueAt: now.toISOString() }];
    expect(sortTasks(tasks, 'due')[0].id).toBe('dated');
    expect(tasks[0].id).toBe('undated');
  });
  it('sorts high priorities first', () => {
    expect(
      sortTasks([task('normal'), { ...task('high'), priority: 'high' }], 'priority')[0].id,
    ).toBe('high');
  });
  it('round-trips local datetime inputs without time-zone drift', () => {
    const input = '2026-12-02T18:30';
    expect(toLocalInput(fromLocalInput(input))).toBe(input);
    expect(fromLocalInput('')).toBeNull();
    expect(toLocalInput(null)).toBe('');
  });
});
describe('backup and data validation', () => {
  it('round-trips a valid backup', () =>
    expect(parseBackup(JSON.stringify(fixture()))).toEqual(fixture()));
  it('rejects unknown backup versions', () =>
    expect(documentSchema.safeParse({ ...fixture(), schemaVersion: 2 }).success).toBe(false));
  it('rejects duplicate IDs', () => {
    const doc = fixture();
    doc.tasks.push(task());
    expect(documentSchema.safeParse(doc).success).toBe(false);
  });
  it('rejects orphan tasks', () => {
    const doc = fixture();
    doc.tasks[0].projectId = 'missing';
    expect(documentSchema.safeParse(doc).success).toBe(false);
  });
  it('rejects grandchildren', () => {
    const doc = fixture();
    doc.tasks.push(
      { ...task('child'), parentId: 't1' },
      { ...task('grandchild'), parentId: 'child' },
    );
    expect(documentSchema.safeParse(doc).success).toBe(false);
  });
  it('rejects mismatched child project', () => {
    const doc = fixture();
    doc.tasks.push({ ...task('child'), parentId: 't1', projectId: null });
    expect(documentSchema.safeParse(doc).success).toBe(false);
  });
  it('rejects inverted time ranges', () => {
    const doc = fixture();
    doc.tasks[0].startAt = '2026-12-03T00:00:00Z';
    doc.tasks[0].dueAt = '2026-12-02T00:00:00Z';
    expect(documentSchema.safeParse(doc).success).toBe(false);
  });
  it('rejects invalid quiet time', () => {
    const doc = fixture();
    doc.settings.quietStart = '25:80';
    expect(documentSchema.safeParse(doc).success).toBe(false);
  });
  it('rejects completed parents with open children', () => {
    const doc = fixture();
    doc.tasks[0].completedAt = now.toISOString();
    doc.tasks.push({ ...task('child'), parentId: 't1' });
    expect(documentSchema.safeParse(doc).success).toBe(false);
  });
});
