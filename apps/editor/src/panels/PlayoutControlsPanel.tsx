import { useEffect, useRef } from 'react';
import { useEditorWindow } from '../layout/EditorWindow';
import { usePaneRequestStore } from '../state/paneRequestStore';
import { usePlayoutControlsStore } from '../state/playoutControlsStore';
import { installPreviewShortcuts } from '../state/previewPresentation';
import { Panel } from './Panel';
import { PreviewPlayoutControls } from './PreviewPlayoutControls';
import { PreviewBackgroundControls } from './PreviewBackgroundControls';
import './PlayoutControlsPanel.css';

export function PlayoutControlsPanel() {
  const session = usePlayoutControlsStore((state) => state.session);
  const { document } = useEditorWindow();
  const controlsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const controls = controlsRef.current;
    if (!controls || !session) return;
    return installPreviewShortcuts(
      document,
      controls,
      controls,
      (delta) => session.play({ delta }),
      session.canNavigate,
      { onArrow: session.navigate },
    );
  }, [document, session]);

  return (
    <Panel title="Playout Controls">
      <div className="playout-controls-panel" ref={controlsRef} tabIndex={-1}>
        {session ? (
          <PreviewPlayoutControls session={session} showStatus />
        ) : (
          <div className="playout-controls-empty">
            <p>
              Open Preview &amp; Export to control its output here, including fullscreen on another
              monitor.
            </p>
            <button type="button" onClick={() => usePaneRequestStore.getState().reveal('export')}>
              Open Preview &amp; Export
            </button>
            <PreviewBackgroundControls />
          </div>
        )}
      </div>
    </Panel>
  );
}
