import { useState } from 'react';
import { FULL_SOURCE_CROP, normalizeSourceCrop, type SourceCrop } from '@ograf-editor/scene-model';
import { CropDialog } from '../components/CropDialog';
import { runDiscreteHistoryStep } from '../state/historyStore';

export function SourceCropEditor({
  value,
  src,
  video = false,
  disabled,
  onChange,
}: {
  value?: SourceCrop;
  src?: string;
  video?: boolean;
  disabled?: boolean;
  onChange: (crop: SourceCrop | undefined) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="inspector-button-row">
        <button type="button" disabled={disabled} onClick={() => setOpen(true)}>
          Crop Source…
        </button>
        {value ? (
          <button
            type="button"
            disabled={disabled}
            onClick={() => runDiscreteHistoryStep(() => onChange(undefined))}
          >
            Reset crop
          </button>
        ) : null}
      </div>
      {value ? (
        <p className="inspector-hint">
          Source crop: {Math.round(value.width * 100)}% × {Math.round(value.height * 100)}%
        </p>
      ) : null}
      {open ? (
        <CropDialog
          title={video ? 'Crop media source' : 'Crop image'}
          value={value ?? FULL_SOURCE_CROP}
          preview={src}
          video={video}
          onClose={() => setOpen(false)}
          onApply={(rect, aspect) => {
            runDiscreteHistoryStep(() =>
              onChange(
                normalizeSourceCrop({ ...rect, ...(aspect ? { sourceAspectRatio: aspect } : {}) }),
              ),
            );
            setOpen(false);
          }}
        />
      ) : null}
    </>
  );
}
