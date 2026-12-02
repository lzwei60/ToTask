import DateTimeField from './DateTimeField';
import Input from 'antd/es/input';
import Button from 'antd/es/button';
import { useState } from 'react';
import { Check, Folder } from 'lucide-react';
import Modal from './Modal';
import { COLORS, type Project } from '../lib/model';
export default function ProjectForm({
  project,
  onClose,
  onSave,
  onDirtyClose,
}: {
  project?: Project;
  onClose: () => void;
  onSave: (project: Project) => Promise<void>;
  onDirtyClose: () => Promise<boolean>;
}) {
  const [name, setName] = useState(project?.name ?? '');
  const [description, setDescription] = useState(project?.description ?? '');
  const [color, setColor] = useState<Project['color']>(project?.color ?? 'violet');
  const [start, setStart] = useState(project?.startAt ?? null);
  const [due, setDue] = useState(project?.dueAt ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const dirty =
    name !== (project?.name ?? '') ||
    description !== (project?.description ?? '') ||
    color !== (project?.color ?? 'violet') ||
    start !== (project?.startAt ?? null) ||
    due !== (project?.dueAt ?? null);
  const close = async () => {
    if (!dirty || (await onDirtyClose())) onClose();
  };
  return (
    <Modal
      title={project ? '编辑项目' : '开启一个新项目'}
      subtitle="给有关联的事情，安排一个共同的地方。"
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
              id: project?.id ?? crypto.randomUUID(),
              name: name.trim(),
              description: description.trim(),
              color,
              status: project?.status ?? 'active',
              startAt: start,
              dueAt: due,
              createdAt: project?.createdAt ?? new Date().toISOString(),
              remindersFrom: project?.remindersFrom ?? null,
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
          项目名称
          <Input
            autoFocus
            required
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="例如：个人网站改版"
          />
        </label>
        <label className="field">
          项目描述
          <Input.TextArea
            rows={3}
            maxLength={5000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="这个项目，你希望完成什么？"
          />
        </label>
        <div className="field">
          项目颜色
          <div className="color-options">
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`${c} 色`}
                aria-pressed={c === color}
                className={`color-option ${c}`}
                onClick={() => setColor(c)}
              >
                {c === color ? <Check size={17} /> : <Folder size={17} />}
              </button>
            ))}
          </div>
        </div>
        <div className="field-pair">
          <DateTimeField label="开始时间" value={start} onChange={setStart} />
          <DateTimeField label="截止时间" value={due} onChange={setDue} />
        </div>
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
        <div className="modal-footer">
          <Button htmlType="button" onClick={() => void close()}>
            取消
          </Button>
          <Button type="primary" disabled={busy || !name.trim()} htmlType="submit" loading={busy}>
            {project ? '保存修改' : '创建项目'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
