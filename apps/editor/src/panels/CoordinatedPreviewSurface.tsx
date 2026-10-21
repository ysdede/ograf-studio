import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useEditorWindow } from '../layout/EditorWindow';
import { useFitZoom } from '../canvas/useFitZoom';
import { transparencyCheckerboardStyle } from '../canvas/compositionBackground';
import { enterPreviewFullscreen } from '../state/previewPresentation';
import { registerPreviewPresentation } from '../state/previewPresentationStore';
import { PreviewControlsDragHandle } from './PreviewControlsDragHandle';
import { usePreviewControlsPosition } from './usePreviewControlsPosition';
import { usePreviewControlsInteraction } from './usePreviewControlsInteraction';
import './PreviewExportPanel.css';
import './LivePlayoutPanel.css';

/** The graphic remains owned by its session; this surface only hosts and scales it. */
export function CoordinatedPreviewSurface({
  width,
  height,
  attach,
  controls,
  registerPresentation = false,
  emptyMessage,
}: {
  width: number;
  height: number;
  attach(container: HTMLElement): (() => void) | void;
  controls?: ReactNode;
  registerPresentation?: boolean;
  emptyMessage?: string;
}) {
  const { document: ownerDocument } = useEditorWindow();
  const viewportRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const controlsRef = useRef<HTMLElement>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [showData, setShowData] = useState(false);
  const showDataRef = useRef(showData);
  showDataRef.current = showData;
  const controlsPosition = usePreviewControlsPosition(viewportRef, controlsRef, fullscreen);
  usePreviewControlsInteraction(viewportRef, controlsRef, fullscreen && showData, (event) => {
    viewportRef.current?.focus({ preventScroll: true });
    controlsPosition.openAt(event.clientX, event.clientY);
    setShowData(true);
  });
  const [error, setError] = useState('');
  const controlsId = useId();
  const zoom = useFitZoom(measureRef, width, height, fullscreen ? 0 : 8, fullscreen ? Infinity : 1);
  useLayoutEffect(() => {
    if (stageRef.current) return attach(stageRef.current);
  }, [attach, ownerDocument]);
  const enter = useCallback(async () => {
    const viewport = viewportRef.current;
    if (!viewport) throw new Error('Preview is not available.');
    try {
      setError('');
      await enterPreviewFullscreen(viewport);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      throw cause;
    }
  }, []);
  useLayoutEffect(() => {
    if (registerPresentation && viewportRef.current)
      return registerPreviewPresentation({ viewport: viewportRef.current, enter });
  }, [registerPresentation, enter, ownerDocument]);
  const toggle = useCallback(() => {
    if (
      controlsRef.current
        ?.querySelector('.preview-popup-body')
        ?.contains(ownerDocument.activeElement)
    )
      toggleRef.current?.focus({ preventScroll: true });
    setShowData(!showDataRef.current);
  }, [ownerDocument]);
  useEffect(() => {
    const viewport = viewportRef.current;
    const changed = () => setFullscreen(ownerDocument.fullscreenElement === viewport);
    const keydown = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.shiftKey ||
        ownerDocument.fullscreenElement !== viewport
      )
        return;
      const target = event.target as HTMLElement | null;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        void ownerDocument.exitFullscreen().catch(() => undefined);
        return;
      }
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (event.key.toLowerCase() === 'd') {
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) toggle();
      }
    };
    changed();
    ownerDocument.addEventListener('fullscreenchange', changed);
    ownerDocument.addEventListener('keydown', keydown, true);
    return () => {
      ownerDocument.removeEventListener('fullscreenchange', changed);
      ownerDocument.removeEventListener('keydown', keydown, true);
      if (ownerDocument.fullscreenElement === viewport)
        void ownerDocument.exitFullscreen().catch(() => undefined);
    };
  }, [ownerDocument, toggle]);
  return (
    <>
      <div
        className="preview-stage-wrap playout-presentation"
        ref={viewportRef}
        tabIndex={0}
        aria-label="Coordinated output preview. In fullscreen, right-click for controls at the pointer. The popup header shows or hides controls and exits preview. D toggles controls; Escape exits."
        onMouseDown={(event) => {
          if (
            event.button === 0 &&
            !(event.target as HTMLElement).closest('[data-preview-controls]')
          )
            event.currentTarget.focus({ preventScroll: true });
        }}
        onKeyDown={(event) => {
          if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
          const target = event.target as HTMLElement;
          if (
            (target === event.currentTarget || target.closest('.playout-viewport')) &&
            [' ', 'ArrowLeft', 'ArrowRight'].includes(event.key)
          ) {
            event.preventDefault();
            event.stopPropagation();
          }
        }}
      >
        <div className="playout-viewport" ref={measureRef}>
          <div
            className="preview-stage-measure"
            style={{ width: width * zoom, height: height * zoom }}
          >
            <div
              className="preview-stage playout-stage"
              ref={stageRef}
              style={{
                width,
                height,
                transform: `scale(${zoom})`,
                ...transparencyCheckerboardStyle(zoom),
              }}
            />
          </div>
          {emptyMessage && <p className="playout-viewport-message">{emptyMessage}</p>}
        </div>
        <aside
          ref={controlsRef}
          className="preview-fullscreen-data playout-fullscreen-controls"
          style={controlsPosition.style}
          data-preview-controls
          aria-label="Coordinated playout controls"
        >
          {fullscreen && (
            <div
              className="preview-popup-toolbar"
              data-preview-fixed-visibility
              role="toolbar"
              aria-label="Preview controls toolbar"
            >
              <button
                type="button"
                ref={toggleRef}
                aria-controls={controlsId}
                aria-expanded={showData}
                onClick={toggle}
              >
                {showData ? 'Hide controls' : 'Show controls'}
              </button>
              <button
                type="button"
                onClick={() => void ownerDocument.exitFullscreen().catch(() => undefined)}
              >
                Exit preview
              </button>
            </div>
          )}
          <div id={controlsId} className="preview-popup-body" hidden={fullscreen && !showData}>
            {fullscreen && (
              <div className="preview-fullscreen-data-heading">
                <PreviewControlsDragHandle position={controlsPosition} />
              </div>
            )}
            {controls}
            {fullscreen && (
              <p className="playout-note">
                Right-click for controls at the pointer. Drag the header to move this window. D
                hides the controls while keeping the popup buttons visible.
              </p>
            )}
          </div>
        </aside>
      </div>
      {registerPresentation && (
        <div className="playout-session-actions">
          <button
            type="button"
            title="Show the live template-set output fullscreen"
            onClick={() => void enter().catch(() => undefined)}
          >
            Fullscreen
          </button>
        </div>
      )}
      {error && (
        <p className="playout-error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
