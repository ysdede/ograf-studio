import { useEffect, useRef } from 'react';
import { useProjectStore } from './projectStore';
import { clearProjectSetAutosave, saveAutosave, saveProjectSetAutosave } from './fileIO';
import { useProjectSetStore } from './projectSetStore';
import { saveProjectSetTemplateEdits } from './projectSet';

export function useAutosave(delayMs = 500): void {
  const timeoutRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    const schedule = () => {
      window.clearTimeout(timeoutRef.current);
      timeoutRef.current = window.setTimeout(
        () =>
          void (async () => {
            const project = useProjectStore.getState().project;
            saveAutosave(project);
            const { projectSet, activeTemplateId } = useProjectSetStore.getState();
            if (projectSet) {
              try {
                const snapshot = activeTemplateId
                  ? saveProjectSetTemplateEdits(projectSet, activeTemplateId, project)
                  : projectSet;
                if (!(await saveProjectSetAutosave({ projectSet: snapshot, activeTemplateId }))) {
                  await clearProjectSetAutosave();
                }
              } catch {
                await clearProjectSetAutosave();
              }
            } else {
              await clearProjectSetAutosave();
            }
          })(),
        delayMs,
      );
    };
    const unsubscribeProject = useProjectStore.subscribe(schedule);
    const unsubscribeProjectSet = useProjectSetStore.subscribe(schedule);
    schedule();
    return () => {
      window.clearTimeout(timeoutRef.current);
      unsubscribeProject();
      unsubscribeProjectSet();
    };
  }, [delayMs]);
}
