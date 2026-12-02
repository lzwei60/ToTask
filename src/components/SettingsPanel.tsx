import Switch from 'antd/es/switch';
import TimePicker from 'antd/es/time-picker';
import dayjs from 'dayjs';
import Button from 'antd/es/button';
import SelectField from './SelectField';
import { reminderOptions } from '../lib/selectOptions';
import { useRef, useState } from 'react';
import { Bell, Download, HardDrive, Info, Upload } from 'lucide-react';
import { isPermissionGranted, requestPermission } from '@tauri-apps/plugin-notification';
import { enable, disable } from '@tauri-apps/plugin-autostart';
import Modal from './Modal';
import { type AppDocument, type Settings } from '../lib/model';
import { desktop, exportDocument, parseBackup } from '../lib/repository';
export default function SettingsPanel({
  doc,
  onSave,
  onImport,
  onClose,
  confirm,
  notify,
}: {
  doc: AppDocument;
  onSave: (settings: Settings) => Promise<void>;
  onImport: (doc: AppDocument) => Promise<void>;
  onClose: () => void;
  confirm: (message: string) => Promise<boolean>;
  notify: (message: string) => void;
}) {
  const [settings, setSettings] = useState({ ...doc.settings });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const dirty = JSON.stringify(settings) !== JSON.stringify(doc.settings);
  const update = <K extends keyof Settings>(key: K, value: Settings[K]) =>
    setSettings((s) => ({ ...s, [key]: value }));
  const close = async () => {
    if (!dirty || (await confirm('设置尚未保存，确定放弃修改吗？'))) onClose();
  };
  return (
    <Modal
      title="偏好设置"
      subtitle="让 ToTask 按照你的习惯工作。"
      onClose={() => void close()}
      className="settings-modal"
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError('');
          const autostartChanged = desktop && settings.autostart !== doc.settings.autostart;
          try {
            if (autostartChanged) await (settings.autostart ? enable() : disable());
            try {
              await onSave(settings);
            } catch (err) {
              if (autostartChanged)
                await (doc.settings.autostart ? enable() : disable()).catch(() => undefined);
              throw err;
            }
            notify('偏好设置已保存');
            onClose();
          } catch (err) {
            setError(String(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="settings-section">
          <h3>
            <Bell size={16} />
            运行与提醒
          </h3>
          {!desktop && (
            <p className="notice">
              <Info size={15} />
              当前为浏览器预览。托盘、后台提醒和开机启动仅在桌面版可用。
            </p>
          )}
          <label className="settings-toggle">
            <span>
              关闭窗口后保留后台运行<small>隐藏到托盘，继续接收任务提醒</small>
            </span>
            <Switch
              disabled={!desktop}
              checked={settings.closeToTray}
              onChange={(checked) => update('closeToTray', checked)}
            />
          </label>
          <label className="settings-toggle">
            <span>
              开机启动<small>登录系统后自动运行 ToTask</small>
            </span>
            <Switch
              disabled={!desktop}
              checked={settings.autostart}
              onChange={(checked) => update('autostart', checked)}
            />
          </label>
          <label className="settings-toggle">
            <span>提醒提示音</span>
            <Switch
              disabled={!desktop}
              checked={settings.sound}
              onChange={(checked) => update('sound', checked)}
            />
          </label>
          <SelectField
            label="新任务默认提前提醒"
            className="inline-field"
            value={settings.defaultRemindBefore}
            options={reminderOptions(settings.defaultRemindBefore)}
            onChange={(value) => update('defaultRemindBefore', value)}
          />
          <Button
            size="small"
            disabled={!desktop}
            htmlType="button"
            onClick={async () => {
              try {
                const granted =
                  (await isPermissionGranted()) || (await requestPermission()) === 'granted';
                notify(
                  granted ? '系统通知权限已开启' : '通知未授权，请在系统设置中为 ToTask 开启通知',
                );
              } catch (err) {
                setError(String(err));
              }
            }}
          >
            检查 / 申请通知权限
          </Button>
        </div>
        <div className="settings-section">
          <h3>免打扰</h3>
          <label className="settings-toggle">
            <span>
              在指定时间段保持安静<small>结束后合并提示仍需关注的任务</small>
            </span>
            <Switch
              checked={settings.quietEnabled}
              onChange={(checked) => update('quietEnabled', checked)}
            />
          </label>
          {settings.quietEnabled && (
            <div className="field-pair">
              {(['quietStart', 'quietEnd'] as const).map((key) => (
                <div className="field" key={key}>
                  <label htmlFor={key}>{key === 'quietStart' ? '开始' : '结束'}</label>
                  <TimePicker
                    id={key}
                    format="HH:mm"
                    allowClear={false}
                    value={dayjs(`2000-01-01T${settings[key]}`)}
                    onChange={(time) => {
                      if (time) update(key, time.format('HH:mm'));
                    }}
                  />
                </div>
              ))}
            </div>
          )}
          {settings.quietEnabled && settings.quietStart === settings.quietEnd && (
            <p className="warning-text">开始与结束相同表示全天免打扰。</p>
          )}
        </div>
        <div className="settings-section">
          <h3>
            <HardDrive size={16} />
            本地数据
          </h3>
          <p className="hint">
            所有任务只保存在当前设备。不自动上传，不需要账号。备份文件未加密，请妥善保管。
          </p>
          <div className="data-buttons">
            <Button
              size="small"
              htmlType="button"
              onClick={async () => {
                try {
                  if (await exportDocument(doc)) notify('备份已导出');
                } catch (err) {
                  setError(String(err));
                }
              }}
            >
              <Download size={15} />
              导出备份
            </Button>
            <Button size="small" htmlType="button" onClick={() => input.current?.click()}>
              <Upload size={15} />
              恢复备份
            </Button>
          </div>
          <input
            ref={input}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (!file) return;
              try {
                if (file.size > 20 * 1024 * 1024) throw new Error('备份文件不能超过 20 MB');
                const incoming = parseBackup(await file.text());
                if (
                  !(await confirm(
                    `恢复将替换当前数据，载入 ${incoming.projects.length} 个项目、${incoming.tasks.length} 条任务。替换前会自动保留当前数据备份。继续吗？`,
                  ))
                )
                  return;
                setBusy(true);
                await onImport(incoming);
                notify('备份已恢复');
                onClose();
              } catch (err) {
                setError(`恢复失败：${String(err)}`);
              } finally {
                setBusy(false);
              }
            }}
          />
        </div>
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
        <div className="modal-footer">
          <span className="version">ToTask v0.1.0</span>
          <Button htmlType="button" onClick={() => void close()}>
            取消
          </Button>
          <Button type="primary" disabled={busy || !dirty} htmlType="submit" loading={busy}>
            保存设置
          </Button>
        </div>
      </form>
    </Modal>
  );
}
