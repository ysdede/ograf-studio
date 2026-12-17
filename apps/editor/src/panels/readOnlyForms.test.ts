import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { createFieldDefinition, type TransitionLogicDefinition } from '@ograf-editor/scene-model';
import { PreviewDataFields } from './PreviewDataFields';
import { PlayoutOperatorControls } from './PlayoutOperatorControls';

vi.mock('../components/PropertyRow', () => ({
  PropertyRow: ({ children }: { children: ReactNode }) => createElement('div', null, children),
}));

describe('read-only fields in operator forms', () => {
  const fixed = createFieldDefinition('object', {
    id: 'config',
    key: 'fixedConfig',
    readOnly: true,
  });
  const free = createFieldDefinition('text', { id: 'title', key: 'title', label: 'Title' });
  it('leaves read-only fields out of the shared preview form', () => {
    const markup = renderToStaticMarkup(
      createElement(PreviewDataFields, {
        fields: [fixed, free],
        values: {},
        onChange: () => {},
      }),
    );
    expect(markup).toContain('aria-label="Title"');
    expect(markup).not.toContain('fixedConfig');
  });

  it('leaves read-only fields out of the coordinated operator form', () => {
    const definition = {
      id: 'logic',
      slots: [{ id: 'main', name: 'Main', order: 0 }],
      states: [{ id: 'news', name: 'News', slotId: 'main', templateId: 'template-A' }],
    } as TransitionLogicDefinition;
    const markup = renderToStaticMarkup(
      createElement(PlayoutOperatorControls, {
        definition,
        templates: [{ id: 'template-A', name: 'Template A', dataFields: [fixed, free] }],
        snapshot: null,
        onCommand: async () => {},
      }),
    );
    expect(markup).toContain('<span>Title</span>');
    expect(markup).not.toContain('fixedConfig');
  });
});
