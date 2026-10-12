import { describe, expect, it } from 'vitest';
import { templateSetOperationSchema } from './templateSetSchemas';

const token = {
  id: 'shared-accent',
  key: 'accent',
  name: 'Accent',
  type: 'color',
  value: '#1166aa',
};

describe('Template Set theme and per-setting MCP schemas', () => {
  it('parses all five new operations with explicit stable identities', () => {
    const operations = [
      { type: 'set_setting_override', templateId: 'news', key: 'layout.gridSize', override: true },
      { type: 'set_brand_kit', brandKit: { name: 'News Brand Kit', tokens: [token] } },
      { type: 'upsert_brand_token', token },
      { type: 'remove_brand_token', tokenId: token.id },
      { type: 'set_brand_token_override', templateId: 'news', tokenId: token.id, override: false },
    ];
    for (const operation of operations)
      expect(templateSetOperationSchema.parse(operation)).toMatchObject(operation);
    const parsed = templateSetOperationSchema.parse({ type: 'upsert_brand_token', token });
    expect(parsed).toMatchObject({ token: { ...token, description: '' } });
  });

  it('rejects unknown operation properties, nested executable fields and invalid setting keys', () => {
    const invalid = [
      { type: 'set_setting_override', templateId: 'news', key: 'gridSize', override: true },
      {
        type: 'set_setting_override',
        templateId: 'news',
        key: 'layout.presentationBackground',
        override: true,
      },
      { type: 'set_setting_override', templateId: 'news', key: 'width', override: 'yes' },
      { type: 'set_brand_kit', brandKit: { name: 'News', tokens: [token], css: 'body{}' } },
      { type: 'upsert_brand_token', token: { ...token, script: 'alert(1)' } },
      { type: 'upsert_brand_token', token: { ...token, value: true } },
      { type: 'remove_brand_token', tokenId: token.id, confirm: true },
      { type: 'set_brand_token_override', templateId: '', tokenId: token.id, override: true },
      { type: 'set_brand_token_override', templateId: 'news', tokenId: token.id, override: null },
      { type: 'run_theme_script', script: 'alert(1)' },
    ];
    for (const operation of invalid)
      expect(
        templateSetOperationSchema.safeParse(operation).success,
        JSON.stringify(operation),
      ).toBe(false);
  });

  it('accepts all declared flattened keys and bounded primitive token types', () => {
    for (const key of ['width', 'backgroundColor', 'supportsRealTime', 'layout.snapThreshold'])
      expect(
        templateSetOperationSchema.safeParse({
          type: 'set_setting_override',
          templateId: 'news',
          key,
          override: false,
        }).success,
      ).toBe(true);
    for (const [type, value] of [
      ['color', '#1166aa'],
      ['number', 48],
      ['text', 'Headline'],
      ['font-family', 'Show Sans'],
      ['font-weight', 700],
    ])
      expect(
        templateSetOperationSchema.safeParse({
          type: 'upsert_brand_token',
          token: { ...token, type, value },
        }).success,
      ).toBe(true);
    expect(
      templateSetOperationSchema.safeParse({
        type: 'upsert_brand_token',
        token: { ...token, type: 'css' },
      }).success,
    ).toBe(false);
  });
});
