import { z } from 'zod';

const timestamp = z.string().datetime({ offset: true });
const id = z.string().min(1).max(80);
export const projectSchema = z.object({
  id,
  name: z.string().trim().min(1).max(100),
  description: z.string().max(5000),
  color: z.enum(['violet', 'blue', 'green', 'orange', 'pink']),
  status: z.enum(['active', 'completed', 'archived']),
  startAt: timestamp.nullable(),
  dueAt: timestamp.nullable(),
  createdAt: timestamp,
  remindersFrom: timestamp.nullable(),
});
export const taskSchema = z.object({
  id,
  projectId: id.nullable(),
  parentId: id.nullable(),
  title: z.string().trim().min(1).max(200),
  notes: z.string().max(20000),
  startAt: timestamp.nullable(),
  dueAt: timestamp.nullable(),
  priority: z.enum(['low', 'normal', 'high']),
  completedAt: timestamp.nullable(),
  createdAt: timestamp,
  updatedAt: timestamp,
  remindStart: z.boolean(),
  remindDue: z.boolean(),
  remindBefore: z.number().int().min(0).max(10080),
  snoozedUntil: timestamp.nullable(),
});
export const settingsSchema = z.object({
  closeToTray: z.boolean(),
  autostart: z.boolean(),
  sound: z.boolean(),
  defaultRemindBefore: z.number().int().min(0).max(10080),
  quietEnabled: z.boolean(),
  quietStart: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  quietEnd: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
});
const baseSchema = z.object({
  schemaVersion: z.literal(1),
  revision: z.number().int().nonnegative(),
  projects: z.array(projectSchema).max(10000),
  tasks: z.array(taskSchema).max(100000),
  settings: settingsSchema,
});
export const documentSchema = baseSchema.superRefine((data, ctx) => {
  const projects = new Set<string>();
  const tasks = new Map<string, z.infer<typeof taskSchema>>();
  const fail = (message: string) => ctx.addIssue({ code: z.ZodIssueCode.custom, message });
  for (const p of data.projects) {
    if (projects.has(p.id)) fail('项目 ID 重复');
    projects.add(p.id);
    if (p.startAt && p.dueAt && Date.parse(p.dueAt) < Date.parse(p.startAt))
      fail('项目截止时间不能早于开始时间');
  }
  for (const t of data.tasks) {
    if (tasks.has(t.id)) fail('任务 ID 重复');
    tasks.set(t.id, t);
    if (t.projectId && !projects.has(t.projectId)) fail('任务所属项目不存在');
    if (t.startAt && t.dueAt && Date.parse(t.dueAt) < Date.parse(t.startAt))
      fail('截止时间不能早于开始时间');
  }
  for (const t of data.tasks) {
    if (!t.parentId) continue;
    const parent = tasks.get(t.parentId);
    if (!parent || parent.parentId || parent.id === t.id) fail('无效的子任务层级');
    if (parent && parent.projectId !== t.projectId) fail('子任务必须与主任务属于同一项目');
    if (parent?.completedAt && !t.completedAt) fail('已完成主任务不能包含未完成子任务');
  }
});
export type Project = z.infer<typeof projectSchema>;
export type Task = z.infer<typeof taskSchema>;
export type Settings = z.infer<typeof settingsSchema>;
export type AppDocument = z.infer<typeof documentSchema>;
export type View =
  | 'today'
  | 'all'
  | 'inbox'
  | 'upcoming'
  | 'overdue'
  | 'completed'
  | 'archived'
  | `project:${string}`;
export const COLORS = ['violet', 'blue', 'green', 'orange', 'pink'] as const;
export const DEFAULT_SETTINGS: Settings = {
  closeToTray: true,
  autostart: false,
  sound: true,
  defaultRemindBefore: 15,
  quietEnabled: false,
  quietStart: '22:00',
  quietEnd: '08:00',
};
export function emptyDocument(): AppDocument {
  return {
    schemaVersion: 1,
    revision: 0,
    projects: [],
    tasks: [],
    settings: { ...DEFAULT_SETTINGS },
  };
}
export function createTask(
  title: string,
  projectId: string | null,
  settings: Settings,
  parentId: string | null = null,
): Task {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    title: title.trim(),
    notes: '',
    projectId,
    parentId,
    startAt: null,
    dueAt: null,
    priority: 'normal',
    completedAt: null,
    createdAt: now,
    updatedAt: now,
    remindStart: true,
    remindDue: true,
    remindBefore: settings.defaultRemindBefore,
    snoozedUntil: null,
  };
}
