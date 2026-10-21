import { useLayoutEffect, type RefObject } from 'react';
import { useEditorWindow } from '../layout/EditorWindow';
import { installPreviewControlsInteraction } from './previewControlsInteraction';
import './PreviewControlsInteraction.css';

/** Fullscreen browser-menu guard plus temporary value-editing emphasis. */
export function usePreviewControlsInteraction(
  viewportRef: RefObject<HTMLElement | null>,
  controlsRef: RefObject<HTMLElement | null>,
  active: boolean,
): void {
  const { document: ownerDocument } = useEditorWindow();
  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    if (viewport) return installPreviewControlsInteraction(viewport, controlsRef.current, active);
  }, [viewportRef, controlsRef, active, ownerDocument]);
}
