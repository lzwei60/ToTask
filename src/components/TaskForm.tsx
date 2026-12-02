import DateTimeField from './DateTimeField';
import Input from 'antd/es/input';
import Button from 'antd/es/button';
import SelectField from './SelectField';
import { priorityOptions, projectOptions } from '../lib/selectOptions';
import { useState } from 'react';
import { Bell } from 'lucide-react';
import Modal from './Modal';
import { createTask, type AppDocument, type Task } from '../lib/model';
export default function TaskForm({
  doc,
  projectId,
  onSave,
  onClose,
  onDirtyClose,
}: {
  doc: AppDocument;
  projectId: string | null;
  onSave: (task: Task) => Promise<void>;
  onClose: () => void;
  onDirtyClose: () => Promise<boolean>;
}) {
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [project, setProject] = useState(projectId ?? '');
  const [start, setStart] = useState<string | null>(null);
  const [due, setDue] = useState<string | null>(null);
  const [priority, setPriority] = useState<Task['priority']>('normal');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const close = async () => {
    const dirty =
      title || notes || start || due || project !== (projectId ?? '') || priority !== 'normal';
    if (!dirty || (await onDirtyClose())) onClose();
  };
  return (
    <Modal
      title="记下一件要做的事"
      subtitle="先记下来，再一步步完成。"
      onClose={() => void close()}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setError('');
          if (start && due && Date.parse(due) < Date.parse(start)) {
            setError('截止时间不能早于开始时间');
            return;
          }
          setBusy(true);
          try {
            await onSave({
              ...createTask(title, project || null, doc.settings),
              notes,
              startAt: start,
              dueAt: due,
              priority,
            });
            onClose();
          } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className="field">
          任务名称
          <Input
            autoFocus
            required
            maxLength={200}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="接下来，想完成什么？"
          />
        </label>
        <label className="field">
          任务描述
          <Input.TextArea
            rows={3}
            maxLength={20000}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="补充任务细节（选填）"
          />
        </label>
        <div className="field-pair">
          <SelectField
            label="所属项目"
            searchable
            value={project}
            options={projectOptions(doc.projects.filter((p) => p.status === 'active'))}
            onChange={setProject}
          />
          <SelectField
            label="优先级"
            value={priority}
            options={priorityOptions}
            onChange={setPriority}
          />
        </div>
        <div className="field-pair">
          <DateTimeField label="开始时间" value={start} onChange={setStart} />
          <DateTimeField label="截止时间" value={due} onChange={setDue} />
        </div>
        <p className="hint">
          <Bell size={14} />
          设置时间后自动启用对应提醒，详情中可调整。
        </p>
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
        <div className="modal-footer">
          <Button htmlType="button" onClick={() => void close()}>
            取消
          </Button>
          <Button type="primary" disabled={busy || !title.trim()} htmlType="submit" loading={busy}>
            创建任务
          </Button>
        </div>
      </form>
    </Modal>
  );
}
