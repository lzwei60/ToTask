import { createTask, type AppDocument, type Project } from './model';
export function addDemo(doc: AppDocument): AppDocument {
  const now = new Date();
  const at = (day: number, hour: number) => {
    const d = new Date(now);
    d.setDate(d.getDate() + day);
    d.setHours(hour, 0, 0, 0);
    return d.toISOString();
  };
  const names = ['个人工作台', '生活里的小事', '学习与成长'];
  const colors = ['violet', 'green', 'blue'] as const;
  const projects: Project[] = names.map((name, i) => ({
    id: crypto.randomUUID(),
    name,
    color: colors[i],
    description: [
      '把想法变成作品，一次专注一件事。',
      '认真生活，也给自己留一点空白。',
      '每天进步一点点。',
    ][i],
    status: 'active',
    startAt: null,
    dueAt: null,
    createdAt: now.toISOString(),
    remindersFrom: now.toISOString(),
  }));
  const make = (title: string, pi: number, day: number, hour: number, high = false) => ({
    ...createTask(title, projects[pi].id, doc.settings),
    dueAt: at(day, hour),
    priority: high ? ('high' as const) : ('normal' as const),
    // Example tasks never generate system notifications until the user enables them.
    remindStart: false,
    remindDue: false,
    remindBefore: 0,
  });
  const design = make('梳理桌面应用的第一版需求', 0, 0, 17, true);
  const sub = {
    ...createTask('确认项目、任务与子任务的关系', projects[0].id, doc.settings, design.id),
    completedAt: now.toISOString(),
    remindStart: false,
    remindDue: false,
    remindBefore: 0,
  };
  const tasks = [
    design,
    sub,
    createTask('整理提醒机制的边界场景', projects[0].id, doc.settings, design.id),
    make('留半小时，读几页喜欢的书', 2, 0, 21),
    make('下班后去散步', 1, 0, 19),
    make('整理下周的学习计划', 2, 1, 20),
    { ...make('给桌面做一次小整理', 1, 0, 10), completedAt: now.toISOString() },
  ];
  return { ...doc, projects: [...doc.projects, ...projects], tasks: [...doc.tasks, ...tasks] };
}
