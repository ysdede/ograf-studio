import { useEffect, useRef, useState } from 'react';
import {
  MAP_SLOT_STARTERS,
  type MapRect,
  type MapSlotColors,
  type MapSlotOptions,
} from '@ograf-editor/scene-model';
import { useEditorWindow } from '../layout/EditorWindow';
import { useMovableDialog } from '../components/useMovableDialog';
import { lookCoverage, mapServer, type MapFont, type MapLook } from '../state/mapServer';
import { measureMapSlotAdvances } from '../state/mapSlotFont';
import './MapSlot.css';

export interface MapSlotDialogDefaults {
  box: MapRect;
  fontFamily: string;
}

const num = (value: string, fallback: number) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

/** The few choices a map slot needs; Studio generates the declaration, fields and layers from them. */
export function MapSlotDialog({
  defaults,
  onClose,
  onCreate,
}: {
  defaults: MapSlotDialogDefaults;
  onClose: () => void;
  onCreate: (options: MapSlotOptions) => void;
}) {
  const { document } = useEditorWindow();
  const dialog = useRef<HTMLElement>(null);
  const movable = useMovableDialog(dialog);
  const [box, setBox] = useState(defaults.box.map(String));
  const [overscan, setOverscan] = useState('1');
  const [looks, setLooks] = useState<MapLook[] | null>(null);
  const [chosenLooks, setChosenLooks] = useState<string[]>([]);
  const [fonts, setFonts] = useState<MapFont[]>([]);
  const [wide, setWide] = useState(true);
  const [regions, setRegions] = useState(false);
  const [routes, setRoutes] = useState(false);
  const [pins, setPins] = useState('1');
  const [labels, setLabels] = useState('6');
  const [rings, setRings] = useState('2');
  const [callout, setCallout] = useState(true);
  const [calloutSize, setCalloutSize] = useState(['360', '96']);
  const [family, setFamily] = useState(defaults.fontFamily);
  const [weight, setWeight] = useState('800');
  const [size, setSize] = useState('20');
  const [tracking, setTracking] = useState('0.03');
  const [caps, setCaps] = useState(false);
  const [starter, setStarter] = useState('');
  const [colors, setColors] = useState<Partial<MapSlotColors> | undefined>(undefined);
  const [streetAreas, setStreetAreas] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [onClose, document]);
  useEffect(() => {
    let live = true;
    mapServer
      .looks()
      .then((list) => live && setLooks(list))
      .catch(() => live && setLooks([]));
    mapServer
      .streetAreas()
      .then((list) => live && setStreetAreas(list))
      .catch(() => undefined);
    mapServer
      .fonts()
      .then((list) => live && setFonts(list))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  const applyStarter = (id: string) => {
    setStarter(id);
    const chosen = MAP_SLOT_STARTERS.find((entry) => entry.id === id);
    if (!chosen) {
      setColors(undefined);
      return;
    }
    const o = chosen.options;
    setBox(o.box.map(String));
    setOverscan(String(o.overscan ?? 1));
    setChosenLooks([...(o.looks ?? [])]);
    setWide(Boolean(o.pictures?.wide));
    setRegions(Boolean(o.pictures?.regions));
    setRoutes(Boolean(o.pictures?.routes));
    setPins(String(o.pins ?? 1));
    setLabels(String(o.labels ?? 6));
    setRings(String(o.rings ?? 0));
    setCallout(Boolean(o.callout));
    if (o.callout) setCalloutSize(o.callout.size.map(String));
    if (o.labelFont) {
      setFamily(o.labelFont.family);
      setWeight(String(o.labelFont.weight));
      setSize(String(o.labelFont.size));
      setTracking(String(o.labelFont.trackingEm ?? 0));
      setCaps(o.labelFont.casing === 'upper');
    }
    setColors(o.colors);
  };
  const chosenStarter = MAP_SLOT_STARTERS.find((entry) => entry.id === starter);

  const create = async () => {
    setError('');
    setBusy(true);
    try {
      const fontWeight = num(weight, 800);
      const advances = await measureMapSlotAdvances(document, family, fontWeight);
      const serverFont = fonts.find((font) =>
        font.font.toLowerCase().startsWith(family.split(',')[0]!.trim().toLowerCase()),
      );
      if (!advances && !serverFont) {
        setError(`“${family}” is not loaded in Studio and the map server does not know it.`);
        return;
      }
      onCreate({
        ...(chosenStarter
          ? {
              name: 'Map',
              feather: chosenStarter.options.feather,
              edge: chosenStarter.options.edge,
              ringLabels: chosenStarter.options.ringLabels,
              pinRadius: chosenStarter.options.pinRadius,
            }
          : {}),
        ...(colors ? { colors } : {}),
        box: box.map((value, index) => num(value, defaults.box[index]!)) as MapRect,
        overscan: num(overscan, 1),
        // Only looks this server offers; the first is the slot's default.
        looks: looks
          ? chosenLooks.filter((id) => looks.some((look) => look.id === id))
          : chosenLooks,
        pictures: { wide, regions, routes },
        pins: num(pins, 1),
        labels: num(labels, 6),
        rings: num(rings, 0),
        callout: callout
          ? {
              ...chosenStarter?.options.callout,
              size: [num(calloutSize[0]!, 360), num(calloutSize[1]!, 96)],
            }
          : null,
        labelFont: {
          family,
          weight: fontWeight,
          size: num(size, 20),
          trackingEm: num(tracking, 0),
          lineHeight: 1,
          casing: caps ? 'upper' : 'none',
          ...(advances ? { advances } : { id: serverFont!.id }),
        },
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  const numberInput = (
    label: string,
    value: string,
    onChange: (value: string) => void,
    step = '1',
  ) => (
    <input
      key={label}
      aria-label={label}
      type="number"
      step={step}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  );

  return (
    <section
      ref={dialog}
      {...movable.dialogProps}
      className="map-slot-dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby="map-slot-dialog-title"
    >
      <header className="map-slot-dialog-header" {...movable.handleProps}>
        <strong id="map-slot-dialog-title">Map slot</strong>
        <button type="button" onClick={onClose} aria-label="Close">
          ×
        </button>
      </header>
      <div className="map-slot-dialog-grid">
        <span>Start</span>
        <select
          aria-label="Start"
          value={starter}
          onChange={(event) => applyStarter(event.target.value)}
        >
          <option value="">Blank</option>
          {MAP_SLOT_STARTERS.map((entry) => (
            <option key={entry.id} value={entry.id}>
              {entry.name}
            </option>
          ))}
        </select>
        <span>Box</span>
        <div className="map-slot-dialog-quad">
          {['X', 'Y', 'Width', 'Height'].map((label, index) =>
            numberInput(label, box[index]!, (value) =>
              setBox((current) => current.map((entry, at) => (at === index ? value : entry))),
            ),
          )}
        </div>
        <span>Overscan</span>
        {numberInput('Overscan', overscan, setOverscan, '0.05')}
        <span>Looks</span>
        <div className="map-slot-dialog-looks" role="group" aria-label="Looks">
          {(looks ?? []).map((look) => (
            <label key={look.id}>
              <input
                type="checkbox"
                checked={chosenLooks.includes(look.id)}
                onChange={(event) =>
                  setChosenLooks((current) =>
                    event.target.checked
                      ? [...current, look.id]
                      : current.filter((id) => id !== look.id),
                  )
                }
              />
              <span className="map-slot-look-id">
                {look.id}
                {chosenLooks[0] === look.id ? <em> · default</em> : null}
              </span>
              <span className="map-slot-look-title">{look.title ?? ''}</span>
              <span className="map-slot-look-area">{lookCoverage(look, streetAreas)}</span>
            </label>
          ))}
          {looks === null ? '…' : looks.length === 0 ? 'Server default' : null}
        </div>
        <span>Pictures</span>
        <div className="map-slot-dialog-checks">
          <label>
            <input type="checkbox" checked disabled />
            Base
          </label>
          <label>
            <input type="checkbox" checked={wide} onChange={(e) => setWide(e.target.checked)} />
            Wide
          </label>
          <label>
            <input
              type="checkbox"
              checked={regions}
              onChange={(e) => setRegions(e.target.checked)}
            />
            Regions
          </label>
          <label>
            <input type="checkbox" checked={routes} onChange={(e) => setRoutes(e.target.checked)} />
            Routes
          </label>
        </div>
        <span>Pools</span>
        <div className="map-slot-dialog-quad map-slot-dialog-labelled">
          <label>
            Pins
            {numberInput('Pins', pins, setPins)}
          </label>
          <label>
            Names
            {numberInput('Names', labels, setLabels)}
          </label>
          <label>
            Rings
            {numberInput('Rings', rings, setRings)}
          </label>
        </div>
        <span>Callout</span>
        <div className="map-slot-dialog-quad">
          <input
            aria-label="Callout"
            type="checkbox"
            checked={callout}
            onChange={(event) => setCallout(event.target.checked)}
          />
          {numberInput('Callout width', calloutSize[0]!, (v) =>
            setCalloutSize([v, calloutSize[1]!]),
          )}
          {numberInput('Callout height', calloutSize[1]!, (v) =>
            setCalloutSize([calloutSize[0]!, v]),
          )}
        </div>
        <span>Name font</span>
        <div className="map-slot-dialog-font">
          <input
            aria-label="Font family"
            value={family}
            onChange={(event) => setFamily(event.target.value)}
          />
          {numberInput('Weight', weight, setWeight, '100')}
          {numberInput('Size', size, setSize)}
          {numberInput('Tracking (em)', tracking, setTracking, '0.01')}
          <label>
            <input type="checkbox" checked={caps} onChange={(e) => setCaps(e.target.checked)} />
            Caps
          </label>
        </div>
      </div>
      {error ? <p className="map-slot-error">{error}</p> : null}
      <footer className="map-slot-dialog-footer">
        <button type="button" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="primary" disabled={busy} onClick={() => void create()}>
          Add
        </button>
      </footer>
    </section>
  );
}
