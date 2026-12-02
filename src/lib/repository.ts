import { invoke, isTauri } from '@tauri-apps/api/core';
import { documentSchema, emptyDocument, type AppDocument } from './model';

const KEY = 'totask.document.v1';
export const desktop = isTauri();
export async function loadDocument(): Promise<AppDocument> {
  if (desktop) return documentSchema.parse(await invoke('load_state'));
  const text = localStorage.getItem(KEY);
  return text ? documentSchema.parse(JSON.parse(text)) : emptyDocument();
}
export async function saveDocument(doc: AppDocument, isRestore = false): Promise<AppDocument> {
  documentSchema.parse(doc);
  if (desktop)
    return documentSchema.parse(
      await invoke('save_state', { document: doc, expectedRevision: doc.revision, isRestore }),
    );
  const existing = localStorage.getItem(KEY);
  if (existing && documentSchema.parse(JSON.parse(existing)).revision !== doc.revision) {
    throw new Error('数据已在另一个窗口更新，请刷新后重试。');
  }
  if (isRestore && existing) localStorage.setItem(`${KEY}.before-restore`, existing);
  const next = { ...doc, revision: doc.revision + 1 };
  localStorage.setItem(KEY, JSON.stringify(next));
  return next;
}
export function parseBackup(text: string): AppDocument {
  if (new TextEncoder().encode(text).length > 20 * 1024 * 1024)
    throw new Error('备份文件不能超过 20 MB');
  return documentSchema.parse(JSON.parse(text));
}
export async function exportDocument(doc: AppDocument): Promise<boolean> {
  const content = JSON.stringify(doc, null, 2);
  if (desktop) return invoke<boolean>('export_backup', { content });
  const url = URL.createObjectURL(new Blob([content], { type: 'application/json' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `totask-backup-${new Date().toISOString().slice(0, 10)}.json`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}
