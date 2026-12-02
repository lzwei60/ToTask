import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppDocument } from './model';
import { loadDocument, saveDocument } from './repository';
export function useDocument() {
  const [document, setDocument] = useState<AppDocument | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const current = useRef<AppDocument | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  useEffect(() => {
    let mounted = true;
    loadDocument()
      .then((doc) => {
        if (mounted) {
          current.current = doc;
          setDocument(doc);
        }
      })
      .catch((err: unknown) => {
        if (mounted) setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      mounted = false;
    };
  }, []);
  const mutate = useCallback(
    (update: (doc: AppDocument) => AppDocument, restore = false): Promise<void> => {
      const operation = queue.current.then(async () => {
        if (!current.current) throw new Error('数据尚未加载');
        setSaving(true);
        try {
          const next = await saveDocument(update(structuredClone(current.current)), restore);
          current.current = next;
          setDocument(next);
        } finally {
          setSaving(false);
        }
      });
      queue.current = operation.catch(() => undefined);
      return operation;
    },
    [],
  );
  return { document, error, saving, mutate };
}
