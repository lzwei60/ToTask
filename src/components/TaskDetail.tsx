import DateTimeField from './DateTimeField';
import Checkbox from 'antd/es/checkbox';
import Input from 'antd/es/input';
import Button from 'antd/es/button';
import SelectField from './SelectField';
import { priorityOptions, projectOptions, reminderOptions } from '../lib/selectOptions';
import { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Bell,
  Check,
  ChevronLeft,
  Clock3,
  Flag,
  ListTodo,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { type AppDocument, type Task } from '../lib/model';
import { displayTime } from '../lib/tasks';
export default function TaskDetail({
  task,
  doc,
  onSave,
  onClose,
  onToggle,
  onDelete,
  onAddChild,
  onSelect,
  confirm,
  onDirtyChange,
}: {
  task: Task;
  doc: AppDocument;
  onSave: (task: Task) => Promise<void>;
  onClose: () => void;
  onToggle: (id: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onAddChild: (id: string, title: string) => Promise<void>;
  onSelect: (id: string) => void;
  confirm: (message: string) => Promise<boolean>;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const [draft, setDraft] = useState<Task>({ ...task });
  const [childTitle, setChildTitle] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const children = doc.tasks.filter((t) => t.parentId === task.id);
  const dirty = JSON.stringify(draft) !== JSON.stringify(task);
  useEffect(() => {
    onDirtyChange(dirty);
    return () => onDirtyChange(false);
  }, [dirty, onDirtyChange]);
  const update = <K extends keyof Task>(key: K, value: Task[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));
  const leave = async (action: () => void) => {
    if (dirty) {
      if (!(await confirm('有尚未保存的任务修改，确定放弃吗？'))) return;
      setDraft({ ...task });
    }
    action();
  };
  const project = doc.projects.find((p) => p.id === draft.projectId);
  const parent = doc.tasks.find((t) => t.id === draft.parentId);
  const conflict =
    (project?.startAt &&
      draft.startAt &&
      Date.parse(draft.startAt) < Date.parse(project.startAt)) ||
    (parent?.startAt && draft.startAt && Date.parse(draft.startAt) < Date.parse(parent.startAt)) ||
    (project?.dueAt && draft.dueAt && Date.parse(draft.dueAt) > Date.parse(project.dueAt)) ||
    (parent?.dueAt && draft.dueAt && Date.parse(draft.dueAt) > Date.parse(parent.dueAt));
  return (
    <aside className="task-detail" aria-label="任务详情">
      <div className="detail-heading">
        <span>
          <ListTodo size={16} />
          {task.parentId ? '子任务详情' : '任务详情'}
          {dirty && <i className="unsaved-dot" title="尚未保存" />}
        </span>
        <button
          className="icon-button"
          aria-label="关闭任务详情"
          onClick={() => void leave(onClose)}
        >
          <X size={18} />
        </button>
      </div>
      <form
        className="detail-body"
        onSubmit={async (e) => {
          e.preventDefault();
          setError('');
          if (draft.startAt && draft.dueAt && Date.parse(draft.dueAt) < Date.parse(draft.startAt)) {
            setError('截止时间不能早于开始时间');
            return;
          }
          if (conflict && !(await confirm('任务时间超出了项目或主任务范围，仍要保存吗？'))) return;
          setBusy(true);
          try {
            await onSave(draft);
          } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        {parent && (
          <button
            type="button"
            className="parent-link"
            onClick={() => void leave(() => onSelect(parent.id))}
          >
            <ChevronLeft size={14} />
            {parent.title}
          </button>
        )}
        <div className="detail-title">
          <button
            type="button"
            className={`checkbox ${task.completedAt ? 'checked' : ''}`}
            aria-label={task.completedAt ? '恢复任务' : '完成任务'}
            onClick={() =>
              void leave(() => {
                void onToggle(task.id);
              })
            }
          >
            {task.completedAt && <Check size={14} />}
          </button>
          <textarea
            aria-label="任务标题"
            required
            maxLength={200}
            rows={2}
            value={draft.title}
            onChange={(e) => update('title', e.target.value)}
          />
        </div>
        <SelectField
          label="所属项目"
          searchable
          disabled={!!task.parentId}
          value={draft.projectId ?? ''}
          options={projectOptions(doc.projects)}
          onChange={(value) => update('projectId', value || null)}
        />
        <div className="detail-section-label">
          <Clock3 size={15} />
          时间安排
        </div>
        <DateTimeField
          label="开始时间"
          className="compact"
          value={draft.startAt}
          onChange={(value) => update('startAt', value)}
        />
        <DateTimeField
          label="截止时间"
          className="compact"
          value={draft.dueAt}
          onChange={(value) => update('dueAt', value)}
        />
        {conflict && <p className="warning-text">任务时间超出项目或主任务范围。</p>}
        <SelectField
          label={
            <>
              <Flag size={14} /> 优先级
            </>
          }
          className="compact"
          value={draft.priority}
          options={priorityOptions}
          onChange={(value) => update('priority', value)}
        />
        <div className="detail-section-label">
          <Bell size={15} />
          提醒设置
        </div>
        <div className="check-label">
          <Checkbox
            checked={draft.remindStart}
            onChange={(e) => update('remindStart', e.target.checked)}
          >
            开始时提醒
          </Checkbox>
          <small>{draft.startAt ? '' : '未设置时间'}</small>
        </div>
        <div className="check-label">
          <Checkbox
            checked={draft.remindDue}
            onChange={(e) => update('remindDue', e.target.checked)}
          >
            到期时提醒
          </Checkbox>
          <small>{draft.dueAt ? '' : '未设置时间'}</small>
        </div>
        <SelectField
          label="提前提醒"
          className="inline-field"
          value={draft.remindBefore}
          options={reminderOptions(draft.remindBefore)}
          onChange={(value) => update('remindBefore', value)}
        />
        {!task.completedAt && (
          <div className="snooze-row">
            <span>稍后提醒</span>
            {[5, 15, 30].map((n) => (
              <button
                className="text-button"
                key={n}
                type="button"
                onClick={() =>
                  update('snoozedUntil', new Date(Date.now() + n * 60000).toISOString())
                }
              >
                {n} 分钟
              </button>
            ))}
          </div>
        )}
        {draft.snoozedUntil && (
          <p className="hint">
            已安排 {displayTime(draft.snoozedUntil)} 提醒，保存后生效。
            <button
              type="button"
              className="text-button"
              onClick={() => update('snoozedUntil', null)}
            >
              取消
            </button>
          </p>
        )}
        <label className="field notes-field">
          任务描述
          <Input.TextArea
            rows={3}
            maxLength={20000}
            value={draft.notes}
            placeholder="补充一点细节，或者留个想法…"
            onChange={(e) => update('notes', e.target.value)}
          />
        </label>
        {!task.parentId && (
          <section className="subtask-section">
            <div className="detail-section-label">
              <ListTodo size={15} />
              子任务{' '}
              <span>
                {children.filter((t) => t.completedAt).length}/{children.length}
              </span>
            </div>
            {children.map((child) => (
              <div key={child.id} className="subtask">
                <button
                  type="button"
                  className={`checkbox ${child.completedAt ? 'checked' : ''}`}
                  aria-label={`切换子任务：${child.title}`}
                  onClick={() =>
                    void leave(() => {
                      void onToggle(child.id);
                    })
                  }
                >
                  {child.completedAt && <Check size={12} />}
                </button>
                <button
                  type="button"
                  className={child.completedAt ? 'subtask-name done' : 'subtask-name'}
                  onClick={() => void leave(() => onSelect(child.id))}
                >
                  {child.title}
                </button>
                <ArrowUpRight size={12} />
              </div>
            ))}
            {!task.completedAt && (
              <div className="add-subtask">
                <Plus size={15} />
                <input
                  aria-label="添加子任务"
                  value={childTitle}
                  maxLength={200}
                  placeholder="添加子任务，按 Enter 保存"
                  onChange={(e) => setChildTitle(e.target.value)}
                  onKeyDown={async (e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      if (!childTitle.trim()) return;
                      try {
                        await onAddChild(task.id, childTitle);
                        setChildTitle('');
                      } catch (err) {
                        setError(String(err));
                      }
                    }
                  }}
                />
              </div>
            )}
          </section>
        )}
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
        <div className="detail-footer">
          <button
            type="button"
            className="icon-button danger"
            aria-label="删除任务"
            onClick={() =>
              void leave(() => {
                void onDelete(task.id);
              })
            }
          >
            <Trash2 size={17} />
          </button>
          <Button
            type="primary"
            disabled={busy || !draft.title.trim() || !dirty}
            htmlType="submit"
            loading={busy}
          >
            保存修改
          </Button>
        </div>
      </form>
    </aside>
  );
}
