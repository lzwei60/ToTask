import Dropdown from 'antd/es/dropdown';
import Button from 'antd/es/button';
import Select from 'antd/es/select';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Archive,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Bell,
  CalendarDays,
  Check,
  CheckCheck,
  ChevronRight,
  CircleHelp,
  Clock3,
  Coffee,
  Ellipsis,
  Flag,
  Folder,
  FolderPlus,
  Inbox,
  LayoutGrid,
  Leaf,
  ListTodo,
  LoaderCircle,
  Moon,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
  Target,
  Trash2,
} from 'lucide-react';
import type { AppDocument, Project, Task, View } from './lib/model';
import { createTask } from './lib/model';
import { useDocument } from './lib/useDocument';
import {
  deleteTask,
  displayTime,
  isOverdue,
  projectProgress,
  sortTasks,
  tasksForView,
  toggleTask,
  updateTask,
} from './lib/tasks';
import { desktop } from './lib/repository';
import { addDemo } from './lib/demo';
import Modal from './components/Modal';
import ProjectForm from './components/ProjectForm';
import TaskForm from './components/TaskForm';
import TaskDetail from './components/TaskDetail';
import SettingsPanel from './components/SettingsPanel';

type Confirmation = { message: string; resolve: (value: boolean) => void };
const TITLES: Record<string, [string, string, string]> = {
  today: ['我的一天', '把注意力，留给今天真正重要的事。', 'MY DAY'],
  all: ['全部任务', '所有待办，一目了然。', 'ALL TASKS'],
  inbox: ['收集箱', '先捕捉想法，再慢慢安排。', 'INBOX'],
  upcoming: ['即将截止', '提前一点准备，多一点从容。', 'UPCOMING'],
  overdue: ['已逾期', '重新安排，也是一种向前。', 'OVERDUE'],
  completed: ['已完成', '每一个小小的完成，都值得被看见。', 'COMPLETED'],
  archived: ['项目档案', '把完成的篇章，好好收起来。', 'PROJECT ARCHIVE'],
};
export default function App({
  isDark,
  onToggleScheme,
}: {
  isDark: boolean;
  onToggleScheme: () => void;
}) {
  const { document: doc, error, saving, mutate } = useDocument();
  const [view, setView] = useState<View>('today');
  const [query, setQuery] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(100);
  useEffect(() => setVisibleLimit(100), [view, query]);
  const [sort, setSort] = useState<'due' | 'priority' | 'created'>('due');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detailEpoch, setDetailEpoch] = useState(0);
  const [detailDirty, setDetailDirty] = useState(false);
  const [projectModal, setProjectModal] = useState<Project | 'new' | null>(null);
  const [taskModal, setTaskModal] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const confirmationRef = useRef(false);
  const [toast, setToast] = useState('');
  const [now, setNow] = useState(() => new Date());
  const [quickTitle, setQuickTitle] = useState('');
  const [quickBusy, setQuickBusy] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const notify = useCallback((message: string) => {
    setToast(message);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 5000);
  }, []);
  const confirm = useCallback((message: string): Promise<boolean> => {
    if (confirmationRef.current) return Promise.resolve(false);
    confirmationRef.current = true;
    return new Promise((resolve) => setConfirmation({ message, resolve }));
  }, []);
  const resolveConfirm = (value: boolean) => {
    confirmation?.resolve(value);
    confirmationRef.current = false;
    setConfirmation(null);
  };
  const discard = () => confirm('有尚未保存的内容，确定放弃修改吗？');
  const guard = async (action: () => void) => {
    if (detailDirty) {
      if (!(await discard())) return;
      setDetailEpoch((n) => n + 1);
    }
    setDetailDirty(false);
    action();
  };
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => {
      clearInterval(timer);
      clearTimeout(toastTimer.current);
    };
  }, []);
  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        search.current?.focus();
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'n') {
        event.preventDefault();
        setTaskModal(true);
      }
    };
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);
  useEffect(() => {
    if (!desktop) return;
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void import('@tauri-apps/api/event')
      .then(({ listen }) => listen('quick-create', () => setTaskModal(true)))
      .then((fn) => {
        if (disposed) fn();
        else unlisten = fn;
      });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);
  const run = async (action: () => Promise<void>, success?: string) => {
    try {
      await action();
      if (success) notify(success);
    } catch (err) {
      notify(`操作未完成：${err instanceof Error ? err.message : String(err)}`);
    }
  };
  if (error)
    return (
      <div className="fatal-screen">
        <ShieldCheck size={36} />
        <h1>暂时无法读取本地数据</h1>
        <p>为保护已有任务，没有创建新数据或覆盖原文件。</p>
        <pre>{error}</pre>
        <Button type="primary" onClick={() => location.reload()}>
          重新加载
        </Button>
      </div>
    );
  if (!doc)
    return (
      <div className="loading-screen">
        <div className="brand-symbol">
          <Check size={26} strokeWidth={3} />
        </div>
        <p>正在打开你的工作台…</p>
        <LoaderCircle className="spin" size={18} />
      </div>
    );
  const projectsById = new Map(doc.projects.map((p) => [p.id, p]));
  const childrenByParent = new Map<string, Task[]>();
  for (const t of doc.tasks) {
    if (t.parentId) {
      const list = childrenByParent.get(t.parentId) ?? [];
      list.push(t);
      childrenByParent.set(t.parentId, list);
    }
  }
  const currentProject = view.startsWith('project:')
    ? doc.projects.find((p) => p.id === view.slice(8))
    : undefined;
  const title = currentProject?.name ?? TITLES[view]?.[0] ?? '全部任务';
  const subtitle = currentProject?.description || TITLES[view]?.[1] || '一步一步，把计划变成完成。';
  const eyebrow = currentProject ? 'YOUR PROJECT' : TITLES[view]?.[2];
  const task = doc.tasks.find((t) => t.id === selectedId);
  const todayTasks = tasksForView(doc, 'today', now);
  const completedToday = doc.tasks.filter(
    (t) =>
      !t.parentId &&
      t.completedAt &&
      (!t.projectId || projectsById.get(t.projectId)?.status === 'active') &&
      new Date(t.completedAt).toDateString() === now.toDateString(),
  );
  const overdue = tasksForView(doc, 'overdue', now);
  const todayTotal = todayTasks.length + completedToday.length;
  const todayPercent = todayTotal ? Math.round((completedToday.length / todayTotal) * 100) : 0;
  const visibleTasks = sortTasks(
    tasksForView(doc, query.trim() ? 'all' : view, now).filter(
      (t) => !query.trim() || t.title.toLowerCase().includes(query.toLowerCase().trim()),
    ),
    sort,
  );
  const activeProjects = doc.projects.filter((p) => p.status === 'active');
  const archivedProjects = doc.projects.filter((p) => p.status !== 'active');
  const projectId = currentProject?.status === 'active' ? currentProject.id : null;
  const onToggle = async (id: string) => {
    const target = doc.tasks.find((t) => t.id === id);
    if (!target) return;
    const unfinished = doc.tasks.filter((t) => t.parentId === id && !t.completedAt);
    if (
      !target.completedAt &&
      unfinished.length &&
      !(await confirm(`还有 ${unfinished.length} 个未完成子任务，是否一并标记完成？`))
    )
      return;
    try {
      await mutate((d) => {
        const current = d.tasks.find((t) => t.id === id);
        return current && !!current.completedAt === !!target.completedAt
          ? toggleTask(d, id, unfinished.length > 0)
          : d;
      });
      notify(target.completedAt ? '已恢复为待办' : '又完成了一件事，做得很好！');
      if (!target.completedAt && target.parentId) {
        const parent = doc.tasks.find((t) => t.id === target.parentId);
        const siblings = doc.tasks.filter((t) => t.parentId === target.parentId);
        if (
          parent &&
          !parent.completedAt &&
          siblings.every((t) => t.id === id || !!t.completedAt) &&
          (await confirm('所有子任务都已完成，是否也将主任务标记完成？'))
        ) {
          await mutate((d) => toggleTask(d, parent.id, true));
        }
      }
    } catch (err) {
      notify(`操作未完成：${String(err)}`);
    }
  };
  const onDelete = async (id: string) => {
    const count = doc.tasks.filter((t) => t.parentId === id).length;
    if (
      !(await confirm(
        `确定删除这条任务${count ? `及其 ${count} 个子任务` : ''}吗？此操作不可撤销。`,
      ))
    )
      return;
    await run(async () => {
      await mutate((d) => deleteTask(d, id));
      setSelectedId(null);
      setDetailDirty(false);
    }, '任务已删除');
  };
  const addTask = async (next: Task) => {
    const p = doc.projects.find((p) => p.id === next.projectId);
    if (
      ((p?.dueAt && next.dueAt && Date.parse(next.dueAt) > Date.parse(p.dueAt)) ||
        (p?.startAt && next.startAt && Date.parse(next.startAt) < Date.parse(p.startAt))) &&
      !(await confirm('任务时间超出了项目范围，仍要保存吗？'))
    )
      throw new Error('已取消保存');
    await mutate((d) => ({ ...d, tasks: [...d.tasks, next] }));
    setView(next.projectId ? `project:${next.projectId}` : 'inbox');
    setQuery('');
    notify('任务已添加');
  };
  const changeProjectStatus = async (p: Project, status: Project['status']) => {
    const progress = projectProgress(doc, p.id);
    const message =
      status === 'archived'
        ? '归档后，项目将从日常视图隐藏，并暂停该项目的任务提醒。继续吗？'
        : status === 'completed'
          ? `项目还有 ${progress.total - progress.done} 个未完成主任务。标记项目完成不会替你完成任务，且会暂停项目提醒。继续吗？`
          : '恢复后将重新安排未来提醒，不集中补发历史提醒。继续吗？';
    if (!(await confirm(message))) return;
    await run(
      () =>
        mutate((d) => ({
          ...d,
          projects: d.projects.map((item) =>
            item.id === p.id
              ? {
                  ...item,
                  status,
                  remindersFrom:
                    status === 'active' ? new Date().toISOString() : item.remindersFrom,
                }
              : item,
          ),
        })),
      status === 'active' ? '项目已恢复' : '项目状态已更新',
    );
  };
  const moveProject = async (id: string, delta: number) =>
    run(() =>
      mutate((d) => {
        const projects = [...d.projects];
        const index = projects.findIndex((p) => p.id === id);
        const to = index + delta;
        if (index >= 0 && to >= 0 && to < projects.length)
          [projects[index], projects[to]] = [projects[to], projects[index]];
        return { ...d, projects };
      }),
    );
  const deleteProject = async (p: Project, keepTasks: boolean) => {
    if (detailDirty && !(await discard())) return;
    if (
      !(await confirm(
        keepTasks
          ? `删除“${p.name}”，并把所有任务移入收集箱？未完成任务将恢复提醒，最近 24 小时错过的提醒可能合并提示。`
          : `永久删除“${p.name}”及其全部任务？此操作不可撤销。`,
      ))
    )
      return;
    await run(async () => {
      await mutate((d) => ({
        ...d,
        projects: d.projects.filter((item) => item.id !== p.id),
        tasks: keepTasks
          ? d.tasks.map((t) => (t.projectId === p.id ? { ...t, projectId: null } : t))
          : d.tasks.filter((t) => t.projectId !== p.id),
      }));
      setView('inbox');
      setSelectedId(null);
      setDetailDirty(false);
    }, '项目已删除');
  };
  const projectMenu = (p: Project) => (
    <Dropdown
      trigger={['click']}
      placement="bottomRight"
      menu={{
        items: [
          { key: 'edit', label: '编辑项目', onClick: () => setProjectModal(p) },
          {
            key: 'up',
            icon: <ArrowUp size={15} />,
            label: '上移项目',
            onClick: () => void moveProject(p.id, -1),
          },
          {
            key: 'down',
            icon: <ArrowDown size={15} />,
            label: '下移项目',
            onClick: () => void moveProject(p.id, 1),
          },
          ...(p.status === 'active'
            ? [
                {
                  key: 'complete',
                  icon: <CheckCheck size={15} />,
                  label: '标记项目完成',
                  onClick: () => void changeProjectStatus(p, 'completed'),
                },
                {
                  key: 'archive',
                  icon: <Archive size={15} />,
                  label: '归档项目',
                  onClick: () => void changeProjectStatus(p, 'archived'),
                },
              ]
            : [
                {
                  key: 'restore',
                  label: '恢复项目',
                  onClick: () => void changeProjectStatus(p, 'active'),
                },
              ]),
          { type: 'divider' },
          { key: 'keep', label: '删除项目，保留任务', onClick: () => void deleteProject(p, true) },
          {
            key: 'delete',
            danger: true,
            icon: <Trash2 size={15} />,
            label: '删除项目及任务',
            onClick: () => void deleteProject(p, false),
          },
        ],
      }}
    >
      <Button
        type="text"
        aria-haspopup="menu"
        aria-label={`项目操作：${p.name}`}
        icon={<Ellipsis size={19} />}
      />
    </Dropdown>
  );
  const navItems = [
    { id: 'today' as View, label: '我的一天', icon: Sun, count: todayTasks.length },
    {
      id: 'all' as View,
      label: '全部任务',
      icon: LayoutGrid,
      count: tasksForView(doc, 'all', now).length,
    },
    {
      id: 'inbox' as View,
      label: '收集箱',
      icon: Inbox,
      count: tasksForView(doc, 'inbox', now).length,
    },
    {
      id: 'upcoming' as View,
      label: '即将截止',
      icon: CalendarDays,
      count: tasksForView(doc, 'upcoming', now).length,
    },
    { id: 'overdue' as View, label: '已逾期', icon: Clock3, count: overdue.length },
    {
      id: 'completed' as View,
      label: '已完成',
      icon: CheckCheck,
      count: tasksForView(doc, 'completed', now).length,
    },
  ];
  return (
    <div className={`app-shell ${task ? 'has-detail' : ''}`}>
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-symbol">
            <Check size={24} strokeWidth={3} />
          </div>
          <div>
            <strong>
              ToTask<span>个人工作台</span>
            </strong>
          </div>
        </div>
        <button className="new-task-button" onClick={() => setTaskModal(true)}>
          <Plus size={18} />
          新建任务<kbd>⌘ N</kbd>
        </button>
        <nav aria-label="任务导航">
          {navItems.map(({ id, label, icon: Icon, count }) => (
            <button
              key={id}
              className={`nav-item ${view === id ? 'active' : ''}`}
              onClick={() => {
                setView(id);
                setQuery('');
              }}
            >
              <Icon size={18} />
              <span>{label}</span>
              {count > 0 && (
                <span className={`nav-count ${id === 'overdue' ? 'red' : ''}`}>{count}</span>
              )}
            </button>
          ))}
        </nav>
        <div className="sidebar-section-heading">
          <span>
            我的项目 <small>{activeProjects.length}</small>
          </span>
          <button
            className="icon-button"
            aria-label="新建项目"
            onClick={() => setProjectModal('new')}
          >
            <Plus size={16} />
          </button>
        </div>
        <nav className="project-nav" aria-label="项目导航">
          {activeProjects.map((p) => {
            const progress = projectProgress(doc, p.id);
            return (
              <button
                key={p.id}
                className={`nav-item ${view === `project:${p.id}` ? 'active' : ''}`}
                onClick={() => {
                  setView(`project:${p.id}`);
                  setQuery('');
                }}
              >
                <span className={`project-dot ${p.color}`} />
                <span className="truncate">{p.name}</span>
                <span className="project-task-count">{progress.total - progress.done || ''}</span>
              </button>
            );
          })}
          {!activeProjects.length && (
            <button className="empty-project-link" onClick={() => setProjectModal('new')}>
              <FolderPlus size={16} />
              创建你的第一个项目
            </button>
          )}
        </nav>
        <button
          className={`nav-item archive-nav ${view === 'archived' ? 'active' : ''}`}
          onClick={() => {
            setView('archived');
            setQuery('');
          }}
        >
          <Archive size={17} />
          <span>项目档案</span>
          {archivedProjects.length > 0 && (
            <span className="nav-count">{archivedProjects.length}</span>
          )}
        </button>
        <div className="sidebar-bottom">
          <div className="local-card">
            <span className="local-status-dot" />
            <div>
              <strong>{saving ? '正在保存…' : '数据保存在本机'}</strong>
              <span>{desktop ? '离线可用 · 无需账号' : '浏览器预览 · 无后台提醒'}</span>
            </div>
            <ShieldCheck size={17} />
          </div>
          <button className="nav-item settings-nav" onClick={() => setSettingsOpen(true)}>
            <Settings size={18} />
            <span>偏好设置</span>
            <span className="version">v0.1.1</span>
          </button>
        </div>
      </aside>
      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumb">
            <span>我的工作台</span>
            <ChevronRight size={13} />
            <strong>{query ? '搜索结果' : title}</strong>
          </div>
          <div className="topbar-right">
            <label className="search-box">
              <Search size={15} />
              <input
                ref={search}
                aria-label="搜索任务"
                placeholder="搜索待办任务"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <kbd>⌘ K</kbd>
            </label>
            <button
              type="button"
              className="icon-button"
              aria-label="深色模式"
              aria-pressed={isDark}
              title={isDark ? '切换为浅色模式' : '切换为深色模式'}
              onClick={onToggleScheme}
            >
              {isDark ? (
                <Sun size={18} aria-hidden="true" />
              ) : (
                <Moon size={18} aria-hidden="true" />
              )}
            </button>
            <button
              className="icon-button"
              aria-label="帮助与说明"
              onClick={() =>
                notify(
                  '关闭窗口可保留后台提醒；彻底退出或电脑关机后无法提醒。数据仅保存在本机，记得定期备份。',
                )
              }
            >
              <CircleHelp size={18} />
            </button>
            <div className="avatar" aria-label="个人空间">
              我
            </div>
          </div>
        </header>
        <div className="workspace-scroll">
          <div className="workspace">
            <div className="page-heading">
              <div>
                <div className="eyebrow">
                  {query ? 'SEARCH RESULTS' : eyebrow}
                  <span />
                </div>
                <h1>
                  {query ? `搜索“${query}”` : title}
                  {view === 'today' && !query && <span className="sun-emoji">☀</span>}
                </h1>
                <p>{query ? '在所有进行中项目的待办主任务中查找。' : subtitle}</p>
              </div>
              <div className="heading-actions">
                {currentProject ? (
                  projectMenu(currentProject)
                ) : (
                  <div className="date-chip">
                    <CalendarDays size={15} />
                    {now.toLocaleDateString('zh-CN', {
                      month: 'long',
                      day: 'numeric',
                      weekday: 'long',
                    })}
                  </div>
                )}
              </div>
            </div>
            {view === 'today' && !query && (
              <div className="overview-grid">
                <div className="overview-card">
                  <span className="stat-icon violet">
                    <ListTodo size={20} />
                  </span>
                  <div>
                    <span className="stat-label">今日待办</span>
                    <strong>
                      {todayTasks.length}
                      <small>件</small>
                    </strong>
                  </div>
                  <span className="stat-note">专注当下</span>
                </div>
                <div className="overview-card">
                  <span className="stat-icon green">
                    <CheckCheck size={20} />
                  </span>
                  <div>
                    <span className="stat-label">今日完成</span>
                    <strong>
                      {completedToday.length}
                      <small>件</small>
                    </strong>
                  </div>
                  <span className="stat-note green-text">一点点进步</span>
                </div>
                <div className="overview-card progress-stat">
                  <div>
                    <span className="stat-label">今日进度</span>
                    <strong>
                      {todayPercent}
                      <small>%</small>
                    </strong>
                  </div>
                  <div
                    className="progress-ring"
                    style={{ '--progress': `${todayPercent * 3.6}deg` } as React.CSSProperties}
                  >
                    <Target size={19} />
                  </div>
                </div>
              </div>
            )}
            {currentProject && (
              <div className="project-overview">
                <div>
                  <span className={`project-icon ${currentProject.color}`}>
                    <Folder size={20} />
                  </span>
                  <div>
                    <strong>
                      {projectProgress(doc, currentProject.id).done} /{' '}
                      {projectProgress(doc, currentProject.id).total} 项任务已完成
                    </strong>
                    <p>
                      {currentProject.dueAt
                        ? `项目截止：${displayTime(currentProject.dueAt)}`
                        : '按自己的节奏，稳稳向前。'}
                      {currentProject.status !== 'active' && ' · 提醒已暂停'}
                    </p>
                  </div>
                </div>
                <div className="project-progress">
                  <span>{projectProgress(doc, currentProject.id).percent}%</span>
                  <div>
                    <i style={{ width: `${projectProgress(doc, currentProject.id).percent}%` }} />
                  </div>
                </div>
              </div>
            )}
            {view === 'archived' && !query ? (
              <div className="archive-grid">
                {archivedProjects.length ? (
                  archivedProjects.map((p) => (
                    <article key={p.id} className="archive-card">
                      <div>
                        <span className={`project-icon ${p.color}`}>
                          <Folder size={22} />
                        </span>
                        {projectMenu(p)}
                      </div>
                      <button
                        className="archive-project-name"
                        onClick={() => setView(`project:${p.id}`)}
                      >
                        {p.name}
                      </button>
                      <p>{p.description || '这个项目的任务已收好。'}</p>
                      <div className="archive-card-footer">
                        <span>
                          {p.status === 'completed' ? '已完成' : '已归档'} ·{' '}
                          {projectProgress(doc, p.id).total} 项任务
                        </span>
                        <button
                          className="text-button"
                          onClick={() => void changeProjectStatus(p, 'active')}
                        >
                          恢复
                        </button>
                      </div>
                    </article>
                  ))
                ) : (
                  <div className="empty-state">
                    <span className="empty-illustration">
                      <Archive size={36} />
                    </span>
                    <h3>每个项目，都有自己的篇章</h3>
                    <p>完成或归档的项目会保存在这里。</p>
                  </div>
                )}
              </div>
            ) : (
              <section className="task-list-panel" aria-label="任务列表">
                <div className="list-toolbar">
                  <div>
                    <h2>
                      {query
                        ? '找到的任务'
                        : currentProject
                          ? '项目任务'
                          : view === 'completed'
                            ? '完成记录'
                            : '任务清单'}
                    </h2>
                    <span className="list-count">{visibleTasks.length}</span>
                  </div>
                  <div className="list-actions">
                    <Select<typeof sort>
                      className="sort-control"
                      aria-label="任务排序"
                      size="small"
                      prefix={<ArrowUpDown size={13} aria-hidden="true" />}
                      value={sort}
                      onChange={setSort}
                      options={[
                        { value: 'due', label: '按截止时间' },
                        { value: 'priority', label: '按优先级' },
                        { value: 'created', label: '按创建时间' },
                      ]}
                    />
                    <Button size="small" onClick={() => setTaskModal(true)}>
                      <Plus size={15} />
                      添加任务
                    </Button>
                  </div>
                </div>
                {visibleTasks.length > 0 ? (
                  <div className="task-rows">
                    {visibleTasks.slice(0, visibleLimit).map((t) => {
                      const p = t.projectId ? projectsById.get(t.projectId) : undefined;
                      const children = childrenByParent.get(t.id) ?? [];
                      return (
                        <div
                          className={`task-row ${selectedId === t.id ? 'selected' : ''} ${t.completedAt ? 'completed' : ''}`}
                          key={t.id}
                        >
                          <button
                            className={`checkbox ${t.completedAt ? 'checked' : ''}`}
                            disabled={saving}
                            aria-label={`${t.completedAt ? '恢复' : '完成'}：${t.title}`}
                            onClick={() =>
                              void guard(() => {
                                void onToggle(t.id);
                              })
                            }
                          >
                            {t.completedAt && <Check size={14} />}
                          </button>
                          <button
                            className="task-main"
                            onClick={() => void guard(() => setSelectedId(t.id))}
                          >
                            <span className="task-name">
                              {t.title}
                              {t.priority === 'high' && (
                                <Flag size={12} className="high-priority" />
                              )}
                            </span>
                            <span className="task-meta">
                              <span className={`tiny-dot ${p?.color ?? 'neutral'}`} />
                              {p?.name ?? '收集箱'}
                              {children.length > 0 && (
                                <>
                                  <i>·</i>
                                  <ListTodo size={12} />
                                  {children.filter((c) => c.completedAt).length}/{children.length}
                                </>
                              )}
                              {t.notes && (
                                <>
                                  <i>·</i>有描述
                                </>
                              )}
                            </span>
                          </button>
                          <span
                            className={`task-date ${isOverdue(t, now.getTime()) ? 'overdue-text' : ''}`}
                          >
                            {t.dueAt ? (
                              <>
                                <Clock3 size={12} />
                                {displayTime(t.dueAt)}
                                {isOverdue(t, now.getTime()) && <em>逾期</em>}
                              </>
                            ) : (
                              <span className="no-date">未设截止时间</span>
                            )}
                          </span>
                          <button
                            className="icon-button task-more"
                            aria-label={`查看任务：${t.title}`}
                            onClick={() => void guard(() => setSelectedId(t.id))}
                          >
                            <ChevronRight size={16} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="empty-state">
                    <div className="empty-art">
                      <div className="art-orbit one" />
                      <div className="art-orbit two" />
                      <span className="empty-illustration">
                        {query ? <Search size={35} /> : <Check size={39} strokeWidth={2.3} />}
                      </span>
                      <Sparkles className="art-sparkle" size={18} />
                      <span className="art-dot" />
                    </div>
                    <h3>
                      {query
                        ? '没有找到相关任务'
                        : doc.tasks.length
                          ? '这里暂时没有待办'
                          : '从一件小事开始'}
                    </h3>
                    <p>
                      {query
                        ? '试试其他关键词，或清空搜索查看全部任务。'
                        : doc.tasks.length
                          ? '可以添加新任务，或到其他视图看看。'
                          : '记下任务、安排时间，把琐事交给 ToTask。'}
                    </p>
                    {!query && (
                      <div className="empty-actions">
                        <Button type="primary" onClick={() => setTaskModal(true)}>
                          <Plus size={16} />
                          添加第一件事
                        </Button>
                        {!doc.tasks.length && !doc.projects.length && (
                          <button
                            className="text-button"
                            onClick={() =>
                              void run(() => mutate(addDemo), '示例已载入，示例任务默认不发送通知')
                            }
                          >
                            先看看示例
                            <ChevronRight size={14} />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}
                {visibleTasks.length > visibleLimit && (
                  <button className="load-more" onClick={() => setVisibleLimit((n) => n + 100)}>
                    继续显示 · 剩余 {visibleTasks.length - visibleLimit} 项
                  </button>
                )}
                {view !== 'completed' &&
                  currentProject?.status !== 'archived' &&
                  currentProject?.status !== 'completed' &&
                  !query && (
                    <form
                      className="quick-add"
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (!quickTitle.trim() || quickBusy) return;
                        setQuickBusy(true);
                        try {
                          const next = createTask(quickTitle, projectId, doc.settings);
                          await addTask(next);
                          setQuickTitle('');
                        } catch (err) {
                          notify(String(err));
                        } finally {
                          setQuickBusy(false);
                        }
                      }}
                    >
                      <Plus size={18} />
                      <input
                        aria-label="快速添加任务"
                        placeholder="添加一个任务，按 Enter 保存…"
                        maxLength={200}
                        value={quickTitle}
                        onChange={(e) => setQuickTitle(e.target.value)}
                      />
                      <kbd>↵</kbd>
                    </form>
                  )}
              </section>
            )}
            {!bannerDismissed && view === 'today' && !query && (
              <div className="reminder-banner">
                <div className="banner-icon">
                  <Bell size={19} />
                </div>
                <div>
                  <strong>
                    {desktop ? '放心专注，时间到了我会提醒你' : '轻量、离线，只为你一个人'}
                  </strong>
                  <p>
                    {desktop
                      ? '在偏好设置中开启系统通知；关闭窗口后可保留后台提醒。'
                      : '当前是界面预览。安装桌面版后，即可使用托盘和后台提醒。'}
                  </p>
                </div>
                <button
                  className="text-button"
                  onClick={() => {
                    setBannerDismissed(true);
                    setSettingsOpen(true);
                  }}
                >
                  去设置
                  <ChevronRight size={14} />
                </button>
              </div>
            )}
            {!doc.projects.length && view === 'today' && !query && (
              <button className="project-intro" onClick={() => setProjectModal('new')}>
                <span className="project-intro-icon">
                  <FolderPlus size={20} />
                </span>
                <div>
                  <strong>把相关的任务，放进同一个项目</strong>
                  <span>工作计划、生活清单、学习目标，各有归处。</span>
                </div>
                <Plus size={18} />
              </button>
            )}
            <footer className="workspace-footer">
              <span>
                <Leaf size={13} />
                少一点忙乱，多一点从容。
              </span>
              <span>
                <span className="footer-dot" />
                {desktop ? '本地优先 · 专注个人' : '预览模式 · 数据存于此浏览器'}
              </span>
            </footer>
          </div>
        </div>
      </main>
      {task && (
        <TaskDetail
          key={`${task.id}:${task.updatedAt}:${detailEpoch}`}
          task={task}
          doc={doc}
          onDirtyChange={setDetailDirty}
          onClose={() => {
            setSelectedId(null);
            setDetailDirty(false);
          }}
          confirm={confirm}
          onSelect={(id) => {
            setDetailDirty(false);
            setSelectedId(id);
          }}
          onSave={async (next) => {
            await mutate((d) => updateTask(d, next));
            setDetailDirty(false);
            notify('任务已保存');
          }}
          onToggle={onToggle}
          onDelete={onDelete}
          onAddChild={async (id, title) => {
            await mutate((d) => {
              const p = d.tasks.find((t) => t.id === id);
              if (!p || p.completedAt) throw new Error('当前任务不能添加子任务');
              return { ...d, tasks: [...d.tasks, createTask(title, p.projectId, d.settings, id)] };
            });
          }}
        />
      )}
      {projectModal && (
        <ProjectForm
          project={projectModal === 'new' ? undefined : projectModal}
          onClose={() => setProjectModal(null)}
          onDirtyClose={discard}
          onSave={async (p) => {
            await mutate((d) => ({
              ...d,
              projects: d.projects.some((item) => item.id === p.id)
                ? d.projects.map((item) => (item.id === p.id ? p : item))
                : [...d.projects, p],
            }));
            setView(`project:${p.id}`);
            setQuery('');
            notify('项目已保存');
          }}
        />
      )}
      {taskModal && (
        <TaskForm
          doc={doc}
          projectId={projectId}
          onSave={addTask}
          onClose={() => setTaskModal(false)}
          onDirtyClose={discard}
        />
      )}
      {settingsOpen && (
        <SettingsPanel
          doc={doc}
          onSave={(settings) => mutate((d) => ({ ...d, settings }))}
          onImport={async (incoming: AppDocument) => {
            await mutate(
              (d) => ({
                ...incoming,
                revision: d.revision,
                settings: { ...incoming.settings, autostart: d.settings.autostart },
              }),
              true,
            );
            setSelectedId(null);
            setDetailDirty(false);
            setView('all');
          }}
          onClose={() => setSettingsOpen(false)}
          confirm={confirm}
          notify={notify}
        />
      )}
      {confirmation && (
        <Modal title="请确认" onClose={() => resolveConfirm(false)} className="confirm-modal">
          <p className="confirm-message">{confirmation.message}</p>
          <div className="modal-footer">
            <Button autoFocus onClick={() => resolveConfirm(false)}>
              取消
            </Button>
            <Button type="primary" onClick={() => resolveConfirm(true)}>
              确认
            </Button>
          </div>
        </Modal>
      )}
      {toast && (
        <div role="status" className="toast">
          <Coffee size={17} />
          {toast}
          <button aria-label="关闭提示" onClick={() => setToast('')}>
            ×
          </button>
        </div>
      )}
    </div>
  );
}
