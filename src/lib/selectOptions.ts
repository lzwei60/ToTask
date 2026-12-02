import type { Project, Task } from './model';

export const priorityOptions: { value: Task['priority']; label: string }[] = [
  { value: 'normal', label: '普通' },
  { value: 'high', label: '高优先级' },
  { value: 'low', label: '低优先级' },
];

export function projectOptions(projects: Project[]) {
  return [
    { value: '', label: '收集箱' },
    ...projects.map((p) => ({
      value: p.id,
      label: p.status === 'active' ? p.name : `${p.name}（非进行中）`,
    })),
  ];
}

export function reminderOptions(current: number) {
  return [...new Set([0, 5, 15, 30, 60, 1440, current])]
    .sort((a, b) => a - b)
    .map((minutes) => ({
      value: minutes,
      label: minutes === 0 ? '不提前提醒' : minutes === 1440 ? '提前 1 天' : `提前 ${minutes} 分钟`,
    }));
}
