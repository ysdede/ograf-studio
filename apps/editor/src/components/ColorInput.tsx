import { useEffect, useState } from 'react';
import { readColor } from '@ograf-editor/scene-model';
import './ColorInput.css';

/** One color editor for typed fields: native picker, precise hex entry, and optional alpha. */
export function ColorInput({
  value,
  onChange,
  label,
  alpha,
  disabled = false,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  /** Shader vec4 fields require eight digits even when fully opaque. */
  alpha?: boolean;
  disabled?: boolean;
}) {
  const parsed = readColor(value);
  const byte = (channel: number) =>
    Math.round(Math.max(0, Math.min(255, Number.isFinite(channel) ? channel : 0)))
      .toString(16)
      .padStart(2, '0');
  const rgb = parsed ? '#' + parsed.rgb.map(byte).join('') : '#000000';
  const opacity = Number.isFinite(parsed?.alpha) ? Math.max(0, Math.min(1, parsed!.alpha)) : 1;
  const alphaEnabled =
    alpha === true || /^#[\da-f]{4}$|^#[\da-f]{8}$/i.test(value.trim()) || opacity < 1;
  const [draft, setDraft] = useState(value);
  const [error, setError] = useState('');
  useEffect(() => {
    setDraft(value);
    setError('');
  }, [value]);
  const publish = (next: string) => {
    setDraft(next);
    setError('');
    onChange(next);
  };
  const commitHex = () => {
    if (draft === value) {
      setError('');
      return;
    }
    let next = draft.trim().toLowerCase();
    if (/^#[\da-f]{3,4}$/.test(next))
      next = '#' + [...next.slice(1)].map((digit) => digit + digit).join('');
    if (
      !/^#[\da-f]{6}(?:[\da-f]{2})?$/.test(next) ||
      (alpha === false && !alphaEnabled && next.length !== 7)
    ) {
      setError(alpha === false ? 'Use #RRGGBB.' : 'Use #RRGGBB or #RRGGBBAA.');
      return;
    }
    if (alphaEnabled && next.length === 7) next += byte(opacity * 255);
    publish(next);
  };
  return (
    <span className="color-input" role="group" aria-label={label}>
      <input
        className="color-input-picker"
        type="color"
        aria-label={label}
        title={`Choose ${label}`}
        value={rgb}
        disabled={disabled}
        onChange={(event) =>
          publish(event.currentTarget.value + (alphaEnabled ? byte(opacity * 255) : ''))
        }
      />
      <input
        className="color-input-hex"
        type="text"
        aria-label={`${label} hex`}
        aria-invalid={!!error}
        title={error || 'Hex color'}
        value={draft}
        disabled={disabled}
        spellCheck={false}
        autoComplete="off"
        onChange={(event) => {
          setDraft(event.currentTarget.value);
          setError('');
        }}
        onBlur={commitHex}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            event.stopPropagation();
            commitHex();
          }
        }}
      />
      {alphaEnabled && (
        <span className="color-input-opacity">
          <span>Opacity</span>
          <input
            type="number"
            aria-label={`${label} opacity`}
            min={0}
            max={100}
            step={1}
            value={Math.round(opacity * 100)}
            disabled={disabled}
            onChange={(event) => {
              const percent = event.currentTarget.valueAsNumber;
              if (Number.isFinite(percent))
                publish(rgb + byte(Math.max(0, Math.min(100, percent)) * 2.55));
            }}
          />
          <span>%</span>
        </span>
      )}
      {error && (
        <small className="color-input-error" role="alert">
          {error}
        </small>
      )}
    </span>
  );
}
