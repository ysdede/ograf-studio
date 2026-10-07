import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { normalizeCropRect, type CropRect } from '@ograf-editor/scene-model';
import { useEditorWindow } from '../layout/EditorWindow';
import './CropDialog.css';

type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
const handles: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

export function CropDialog({
  title,
  value,
  preview,
  video = false,
  pixelSize,
  errorMessage,
  onApply,
  onClose,
}: {
  title: string;
  value: CropRect;
  preview?: string;
  video?: boolean;
  pixelSize?: { width: number; height: number };
  errorMessage?: string;
  onApply: (rect: CropRect, aspectRatio?: number) => void;
  onClose: () => void;
}) {
  const { document: ownerDocument } = useEditorWindow();
  const [rect, setRect] = useState<CropRect>(value);
  const [naturalSize, setNaturalSize] = useState(pixelSize ?? { width: 16, height: 9 });
  const [error, setError] = useState('');
  const previewRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const gesture = useRef<{
    pointerId: number;
    mode: 'move' | 'draw' | Handle;
    x: number;
    y: number;
    original: CropRect;
  } | null>(null);
  const minimum = Math.min(0.001, 1 / Math.max(naturalSize.width, naturalSize.height));
  const clamp = (next: CropRect) => normalizeCropRect(next, { width: 1, height: 1 }, minimum);

  useEffect(() => {
    dialogRef.current?.querySelector<HTMLInputElement>('input')?.focus();
    const element = videoRef.current;
    return () => {
      element?.pause();
    };
  }, []);

  const point = (event: PointerEvent<HTMLDivElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)),
      y: Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height)),
    };
  };
  const start = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !event.isPrimary) return;
    const target = event.target as HTMLElement;
    const handle = target.closest<HTMLElement>('[data-crop-handle]')?.dataset.cropHandle as
      Handle | undefined;
    const full = rect.x === 0 && rect.y === 0 && rect.width === 1 && rect.height === 1;
    const mode =
      handle ?? (!full && !event.shiftKey && target.closest('.crop-selection') ? 'move' : 'draw');
    const position = point(event);
    gesture.current = { pointerId: event.pointerId, mode, ...position, original: rect };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const current = gesture.current;
    if (!current || current.pointerId !== event.pointerId) return;
    const p = point(event);
    const original = current.original;
    if (current.mode === 'move') {
      setRect({
        ...original,
        x: Math.max(0, Math.min(1 - original.width, original.x + p.x - current.x)),
        y: Math.max(0, Math.min(1 - original.height, original.y + p.y - current.y)),
      });
    } else if (current.mode === 'draw') {
      setRect(
        clamp({
          x: Math.min(current.x, p.x),
          y: Math.min(current.y, p.y),
          width: Math.abs(p.x - current.x),
          height: Math.abs(p.y - current.y),
        }),
      );
    } else {
      let left = original.x,
        top = original.y,
        right = original.x + original.width,
        bottom = original.y + original.height;
      if (current.mode.includes('w')) left = Math.min(p.x, right - minimum);
      if (current.mode.includes('e')) right = Math.max(p.x, left + minimum);
      if (current.mode.includes('n')) top = Math.min(p.y, bottom - minimum);
      if (current.mode.includes('s')) bottom = Math.max(p.y, top + minimum);
      setRect(clamp({ x: left, y: top, width: right - left, height: bottom - top }));
    }
    event.preventDefault();
  };
  const finish = (event: PointerEvent<HTMLDivElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
    gesture.current = null;
  };
  const aspect = naturalSize.width / naturalSize.height;
  return createPortal(
    <div className="crop-dialog-backdrop">
      <section
        ref={dialogRef}
        className="crop-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === 'Escape') {
            event.preventDefault();
            onClose();
          }
          if (event.key === 'Tab') {
            const controls = [
              ...(dialogRef.current?.querySelectorAll<HTMLElement>(
                'input, button:not(:disabled), video',
              ) ?? []),
            ];
            const current = controls.indexOf(ownerDocument.activeElement as HTMLElement);
            if (
              controls.length &&
              ((event.shiftKey && current <= 0) ||
                (!event.shiftKey && current === controls.length - 1))
            ) {
              event.preventDefault();
              (event.shiftKey ? controls.at(-1) : controls[0])?.focus();
            }
          }
        }}
      >
        <h2>{title}</h2>
        {errorMessage ? <p role="alert">{errorMessage}</p> : null}
        <p>Drag a new crop, move the selection, or resize it using the handles.</p>
        <div
          ref={previewRef}
          className="crop-preview"
          style={{ width: Math.min(540, aspect * 300), aspectRatio: aspect }}
          onPointerDown={start}
          onPointerMove={move}
          onPointerUp={finish}
          onPointerCancel={finish}
        >
          {preview ? (
            video ? (
              <video
                ref={videoRef}
                src={preview}
                muted
                playsInline
                preload="metadata"
                onLoadedMetadata={(event) => {
                  const v = event.currentTarget;
                  if (v.videoWidth && v.videoHeight)
                    setNaturalSize({ width: v.videoWidth, height: v.videoHeight });
                }}
              />
            ) : (
              <img
                src={preview}
                alt="Original uncropped content"
                draggable={false}
                onLoad={(event) => {
                  if (!pixelSize)
                    setNaturalSize({
                      width: event.currentTarget.naturalWidth,
                      height: event.currentTarget.naturalHeight,
                    });
                }}
              />
            )
          ) : (
            <span className="crop-preview-placeholder">Source preview</span>
          )}
          <div
            className="crop-selection"
            style={{
              left: `${rect.x * 100}%`,
              top: `${rect.y * 100}%`,
              width: `${rect.width * 100}%`,
              height: `${rect.height * 100}%`,
            }}
          >
            {handles.map((handle) => (
              <span
                key={handle}
                data-crop-handle={handle}
                className={`crop-handle crop-${handle}`}
              />
            ))}
          </div>
        </div>
        <div className="crop-fields">
          {(['x', 'y', 'width', 'height'] as const).map((key) => {
            const scale = pixelSize
              ? key === 'x' || key === 'width'
                ? pixelSize.width
                : pixelSize.height
              : 100;
            return (
              <label key={key}>
                {{ x: 'Left', y: 'Top', width: 'Width', height: 'Height' }[key]}{' '}
                {pixelSize ? '(px)' : '(%)'}
                <input
                  type="number"
                  min={0}
                  max={scale}
                  step={pixelSize ? 1 : 0.1}
                  value={Math.round(rect[key] * scale * 100) / 100}
                  onChange={(event) =>
                    setRect(clamp({ ...rect, [key]: Number(event.currentTarget.value) / scale }))
                  }
                />
              </label>
            );
          })}
        </div>
        {error ? (
          <p role="alert" className="crop-error">
            {error}
          </p>
        ) : null}
        <div className="crop-actions">
          <button type="button" onClick={() => setRect({ x: 0, y: 0, width: 1, height: 1 })}>
            Reset
          </button>
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              try {
                onApply(rect, preview ? aspect : undefined);
              } catch (cause) {
                setError(cause instanceof Error ? cause.message : 'Could not crop.');
              }
            }}
          >
            Apply crop
          </button>
        </div>
      </section>
    </div>,
    ownerDocument.body,
  );
}
