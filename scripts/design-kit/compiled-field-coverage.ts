import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import ts from 'typescript';

export type DecisionStatus =
  | 'native-authoring-input'
  | 'compiler-managed-output'
  | 'unsupported-internal'
  | 'unsupported-public';
export interface DeclarationEntry {
  owner: string;
  kind: string;
  source: string;
  line: number;
  signatureHash: string;
  heritage: string[];
  unsupported: string[];
}
export interface PublicFieldEntry {
  identity: string;
  owner: string;
  member: string;
  source: string;
  line: number;
  type: string;
  optional: boolean;
  modifiers: string[];
  comment: string;
  signatureHash: string;
  supported: boolean;
}
export interface FieldDecision {
  identity: string;
  signatureHash: string;
  status: DecisionStatus;
  reason: string;
  guideRefs: string[];
  testRefs: string[];
}
export interface CompiledFieldCoverageInput {
  declarations: DeclarationEntry[];
  fields: PublicFieldEntry[];
}
export interface CompiledFieldCoverageReport {
  counts: Record<string, number>;
  errors: string[];
  newFields: string[];
  removedFields: string[];
  changedFields: string[];
  unreviewedFields: string[];
}

const SOURCE = 'packages/ograf-types/src/descriptor.ts';
const hash = (value: string) =>
  createHash('sha256').update(value.replace(/\r\n/g, '\n').trim()).digest('hex');
const syntaxHash = (node: ts.Node, source: ts.SourceFile) =>
  hash(ts.createPrinter({ removeComments: true }).printNode(ts.EmitHint.Unspecified, node, source));

/** Derives the public declaration inventory from descriptor.ts with the TypeScript AST. */
export function inventoryCompiledFields(
  sourceText: string,
  sourcePath = SOURCE,
): CompiledFieldCoverageInput {
  const source = ts.createSourceFile(sourcePath, sourceText, ts.ScriptTarget.Latest, true);
  const parseDiagnostics =
    (source as ts.SourceFile & { parseDiagnostics?: readonly ts.Diagnostic[] }).parseDiagnostics ??
    [];
  if (parseDiagnostics.length)
    throw new Error(
      'Cannot inventory descriptor with parse errors: ' +
        parseDiagnostics
          .map((diagnostic) => ts.flattenDiagnosticMessageText(diagnostic.messageText, ' '))
          .join('; '),
    );
  const declarations: DeclarationEntry[] = [];
  const fields: PublicFieldEntry[] = [];
  const publicMember = (
    owner: string,
    member: ts.TypeElement | ts.ClassElement,
    memberIndex: number,
  ) => {
    const memberLine = source.getLineAndCharacterOfPosition(member.getStart(source)).line + 1;
    if (!ts.isPropertySignature(member) && !ts.isPropertyDeclaration(member)) {
      const shape = ts.SyntaxKind[member.kind] ?? 'unknown-member';
      fields.push({
        identity: `${owner}.[unsupported:${shape}:${memberIndex}]`,
        owner,
        member: `[unsupported:${shape}]`,
        source: sourcePath,
        line: memberLine,
        type: member.getText(source),
        optional: false,
        modifiers: [],
        comment: '',
        signatureHash: syntaxHash(member, source),
        supported: false,
      });
      return `${shape}@${memberLine}`;
    }
    const name = member.name?.getText(source) ?? `[computed:${memberIndex}]`;
    const comment =
      ts
        .getLeadingCommentRanges(source.text, member.getFullStart())
        ?.map((range) => source.text.slice(range.pos, range.end))
        .join('\n') ?? '';
    const modifiers = member.modifiers?.map((item) => ts.SyntaxKind[item.kind]) ?? [];
    fields.push({
      identity: `${owner}.${name}`,
      owner,
      member: name,
      source: sourcePath,
      line: memberLine,
      type: member.type?.getText(source) ?? 'unknown',
      optional: !!member.questionToken,
      modifiers,
      comment: comment.trim(),
      signatureHash: syntaxHash(member, source),
      supported: true,
    });
    return undefined;
  };
  const unsupportedDeclaration = (owner: string, kind: string, node: ts.Node, line: number) => {
    const members: string[] = [];
    if (ts.isClassDeclaration(node)) {
      node.members.forEach((member, index) => {
        const modifiers = ts.canHaveModifiers(member) ? (ts.getModifiers(member) ?? []) : [];
        if (
          modifiers.some(
            (modifier) =>
              modifier.kind === ts.SyntaxKind.PrivateKeyword ||
              modifier.kind === ts.SyntaxKind.ProtectedKeyword,
          )
        )
          return;
        const unsupported = publicMember(owner, member, index);
        if (unsupported) members.push(unsupported);
      });
    } else if (ts.isEnumDeclaration(node)) {
      node.members.forEach((member, index) => {
        const memberLine = source.getLineAndCharacterOfPosition(member.getStart(source)).line + 1;
        fields.push({
          identity: `${owner}.[unsupported:enum-member:${index}]`,
          owner,
          member: `[unsupported:enum-member:${member.name.getText(source)}]`,
          source: sourcePath,
          line: memberLine,
          type: member.getText(source),
          optional: false,
          modifiers: [],
          comment: '',
          signatureHash: syntaxHash(member, source),
          supported: false,
        });
        members.push(`EnumMember@${memberLine}`);
      });
    }
    declarations.push({
      owner,
      kind,
      source: sourcePath,
      line,
      signatureHash: syntaxHash(node, source),
      heritage: [],
      unsupported: [kind, ...members],
    });
    fields.push({
      identity: `${owner}.[unsupported:${kind}]`,
      owner,
      member: `[unsupported:${kind}]`,
      source: sourcePath,
      line,
      type: node.getText(source),
      optional: false,
      modifiers: [],
      comment: '',
      signatureHash: syntaxHash(node, source),
      supported: false,
    });
  };
  const visitAliasObjectTypes = (owner: string, type: ts.TypeNode, branch = '') => {
    if (ts.isParenthesizedTypeNode(type)) return visitAliasObjectTypes(owner, type.type, branch);
    if (ts.isTypeLiteralNode(type)) {
      type.members.forEach((member, index) => {
        const originalCount = fields.length;
        const unsupported = publicMember(owner, member, index);
        if (branch) {
          const entry = fields.pop()!;
          const dot = entry.identity.indexOf('.');
          fields.push({
            ...entry,
            identity: `${owner}${branch}.${entry.identity.slice(dot + 1)}`,
            member: `${branch}.${entry.member}`,
          });
        }
        if (unsupported) {
          const declaration = declarations.find((item) => item.owner === owner);
          declaration?.unsupported.push(unsupported);
        }
        if (fields.length < originalCount)
          throw new Error('Internal alias-member inventory error.');
      });
    } else if (ts.isUnionTypeNode(type) || ts.isIntersectionTypeNode(type)) {
      const branchKind = ts.isUnionTypeNode(type) ? 'union' : 'intersection';
      type.types.forEach((part, index) =>
        visitAliasObjectTypes(owner, part, `[${branchKind}:${index}]`),
      );
    }
  };
  for (const statement of source.statements) {
    const modifiers = ts.canHaveModifiers(statement) ? (ts.getModifiers(statement) ?? []) : [];
    const exported = modifiers.some(
      (modifier) =>
        modifier.kind === ts.SyntaxKind.ExportKeyword ||
        modifier.kind === ts.SyntaxKind.DefaultKeyword,
    );
    if (ts.isExportDeclaration(statement)) {
      const line = source.getLineAndCharacterOfPosition(statement.getStart(source)).line + 1;
      unsupportedDeclaration(`[export:${declarations.length}]`, 're-export', statement, line);
      continue;
    }
    if (ts.isModuleDeclaration(statement) && exported) {
      const owner = statement.name.getText(source);
      const line = source.getLineAndCharacterOfPosition(statement.getStart(source)).line + 1;
      unsupportedDeclaration(owner, 'namespace', statement, line);
      continue;
    }
    if (!exported) continue;
    const declarationName = (statement as unknown as ts.NamedDeclaration).name;
    const owner = ts.isVariableStatement(statement)
      ? '[variables:' +
        statement.declarationList.declarations
          .map((declaration) => declaration.name.getText(source))
          .join(',') +
        ']'
      : declarationName && ts.isIdentifier(declarationName)
        ? declarationName.text
        : '[default]';
    const line = source.getLineAndCharacterOfPosition(statement.getStart(source)).line + 1;
    if (!ts.isInterfaceDeclaration(statement) && !ts.isTypeAliasDeclaration(statement)) {
      const kind = ts.SyntaxKind[statement.kind] ?? 'unsupported-declaration';
      unsupportedDeclaration(owner, kind, statement, line);
      continue;
    }
    const heritage = ts.isInterfaceDeclaration(statement)
      ? (statement.heritageClauses?.map((x) => x.getText(source)) ?? [])
      : [];
    const unsupported: string[] = [];
    const declarationKind = ts.isInterfaceDeclaration(statement) ? 'interface' : 'type-alias';
    declarations.push({
      owner,
      kind: declarationKind,
      source: sourcePath,
      line,
      signatureHash: syntaxHash(statement, source),
      heritage,
      unsupported,
    });
    if (ts.isTypeAliasDeclaration(statement)) {
      fields.push({
        identity: `${owner}.[declaration]`,
        owner,
        member: '[declaration]',
        source: sourcePath,
        line,
        type: statement.type.getText(source),
        optional: false,
        modifiers: [],
        comment: '',
        signatureHash: syntaxHash(statement.type, source),
        supported: true,
      });
      visitAliasObjectTypes(owner, statement.type);
      continue;
    }
    for (const [index, member] of statement.members.entries()) {
      const unsupportedMember = publicMember(owner, member, index);
      if (unsupportedMember) unsupported.push(unsupportedMember);
    }
  }
  return { declarations, fields };
}

/** Compare source-derived fields to a frozen decision draft. New members are never auto-reviewed. */
export function checkCompiledFieldCoverage(
  current: CompiledFieldCoverageInput,
  baseline: CompiledFieldCoverageInput,
  decisions: FieldDecision[],
  repositoryFiles: string[],
  readFile?: (repoPath: string) => string,
): CompiledFieldCoverageReport {
  const errors: string[] = [];
  for (const [label, inventory] of [
    ['current', current],
    ['baseline', baseline],
  ] as const) {
    for (const [kind, identities] of [
      ['field', inventory.fields.map((field) => field.identity)],
      ['declaration', inventory.declarations.map((declaration) => declaration.owner)],
    ] as const) {
      const seen = new Set<string>();
      for (const identity of identities) {
        if (seen.has(identity))
          errors.push('duplicate ' + label + ' source ' + kind + ': ' + identity);
        seen.add(identity);
      }
    }
  }
  const baselineById = new Map(baseline.fields.map((field) => [field.identity, field]));
  const currentById = new Map(current.fields.map((field) => [field.identity, field]));
  const baselineDeclarations = new Map(
    baseline.declarations.map((declaration) => [declaration.owner, declaration]),
  );
  const currentDeclarations = new Map(
    current.declarations.map((declaration) => [declaration.owner, declaration]),
  );
  const decisionCounts = new Map<string, number>();
  const decisionById = new Map<string, FieldDecision>();
  const invalidDecisionIds = new Set<string>();
  const knownStatuses = new Set<DecisionStatus>([
    'native-authoring-input',
    'compiler-managed-output',
    'unsupported-internal',
    'unsupported-public',
  ]);
  if (!Array.isArray(decisions)) errors.push('decisions must be an array');
  for (const raw of Array.isArray(decisions) ? (decisions as unknown[]) : []) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      errors.push('invalid decision: expected an object');
      continue;
    }
    const item = raw as Record<string, unknown>;
    const identity = typeof item.identity === 'string' ? item.identity : '';
    if (!identity.trim()) {
      errors.push('invalid decision: identity must be a non-empty string');
      continue;
    }
    decisionCounts.set(identity, (decisionCounts.get(identity) ?? 0) + 1);
    const shapeErrors: string[] = [];
    if (typeof item.signatureHash !== 'string' || !/^[a-f0-9]{64}$/i.test(item.signatureHash))
      shapeErrors.push('signatureHash must be a SHA-256 hex digest');
    if (typeof item.status !== 'string' || !knownStatuses.has(item.status as DecisionStatus))
      shapeErrors.push(`unknown decision status: ${String(item.status)}`);
    if (typeof item.reason !== 'string' || !item.reason.trim())
      shapeErrors.push('reason must be a non-empty string');
    for (const key of ['guideRefs', 'testRefs'] as const)
      if (
        !Array.isArray(item[key]) ||
        !(item[key] as unknown[]).every((ref) => typeof ref === 'string' && !!ref.trim())
      )
        shapeErrors.push(`${key} must be an array of non-empty strings`);
    if (shapeErrors.length) {
      errors.push(`invalid decision ${identity}: ${shapeErrors.join('; ')}`);
      invalidDecisionIds.add(identity);
      continue;
    }
    decisionById.set(identity, item as unknown as FieldDecision);
  }
  for (const [identity, count] of decisionCounts)
    if (count > 1) errors.push(`duplicate decision: ${identity} (${count})`);
  const newFields = [...currentById.keys()].filter((identity) => !baselineById.has(identity));
  const removedFields = [...baselineById.keys()].filter((identity) => !currentById.has(identity));
  const changedFields = [...currentById.keys()].filter(
    (identity) =>
      baselineById.has(identity) &&
      currentById.get(identity)!.signatureHash !== baselineById.get(identity)!.signatureHash,
  );
  const newDeclarations = [...currentDeclarations.keys()].filter(
    (identity) => !baselineDeclarations.has(identity),
  );
  const removedDeclarations = [...baselineDeclarations.keys()].filter(
    (identity) => !currentDeclarations.has(identity),
  );
  const changedDeclarations = [...currentDeclarations.keys()].filter(
    (identity) =>
      baselineDeclarations.has(identity) &&
      currentDeclarations.get(identity)!.signatureHash !==
        baselineDeclarations.get(identity)!.signatureHash,
  );
  for (const owner of newDeclarations) errors.push(`new source declaration: ${owner}`);
  for (const owner of removedDeclarations) errors.push(`removed source declaration: ${owner}`);
  for (const owner of changedDeclarations) errors.push(`changed source declaration: ${owner}`);
  for (const identity of removedFields) errors.push(`removed source field: ${identity}`);
  for (const identity of changedFields) errors.push(`changed source signature: ${identity}`);
  const unreviewedFields: string[] = [];
  const repoSet = new Set(repositoryFiles.map((item) => item.replaceAll('\\', '/')));
  for (const field of current.fields) {
    const decision = decisionById.get(field.identity);
    if (invalidDecisionIds.has(field.identity)) {
      unreviewedFields.push(field.identity);
      continue;
    }
    if (!decision) {
      unreviewedFields.push(field.identity);
      errors.push(`missing review decision: ${field.identity}`);
      continue;
    }
    if (decision.signatureHash !== field.signatureHash) {
      unreviewedFields.push(field.identity);
      errors.push(`decision signature mismatch: ${field.identity}`);
      continue;
    }
    if (!decision.reason.trim()) errors.push(`decision reason missing: ${field.identity}`);
    if (!field.supported && !decision.status.startsWith('unsupported')) {
      unreviewedFields.push(field.identity);
      errors.push(`unsupported syntax requires unsupported decision: ${field.identity}`);
    }
    for (const kind of ['guideRefs', 'testRefs'] as const) {
      const refs = decision[kind];
      if (decision.status.startsWith('unsupported')) continue;
      if (!refs.length) {
        errors.push(
          `missing ${kind === 'guideRefs' ? 'guide' : 'test'} reference: ${field.identity}`,
        );
        continue;
      }
      for (const ref of refs) {
        const normalized = ref.replaceAll('\\', '/');
        if (!isSafeRepoPath(normalized)) {
          errors.push(`unsafe reference path for ${field.identity}: ${ref}`);
          continue;
        }
        if (!repoSet.has(normalized)) {
          errors.push(`missing repository reference for ${field.identity}: ${ref}`);
          continue;
        }
        if (readFile && !readFile(normalized).trim())
          errors.push(`empty reference file for ${field.identity}: ${ref}`);
      }
    }
  }
  for (const decision of Array.isArray(decisions) ? decisions : [])
    if (decision && !currentById.has(decision.identity))
      errors.push(`stale decision: ${decision.identity}`);
  return {
    counts: {
      declarations: current.declarations.length,
      fields: current.fields.length,
      reviewed: current.fields.length - unreviewedFields.length,
      errors: errors.length,
    },
    errors,
    newFields,
    removedFields,
    changedFields,
    unreviewedFields,
  };
}

export function isSafeRepoPath(value: string): boolean {
  return (
    !!value &&
    !path.posix.isAbsolute(value) &&
    !/^[A-Za-z]:/.test(value) &&
    !value.split('/').some((part) => part === '..' || part === '' || part === '.') &&
    !value.startsWith('//')
  );
}

/** Resolve a referenced file and reject symlinks outside root or non-file targets. */
export function resolveRepoReference(
  root: string,
  relativePath: string,
  resolveRealPath: (absolutePath: string) => string = (absolutePath) =>
    fs.realpathSync(absolutePath).toString(),
  isFile: (absolutePath: string) => boolean = (absolutePath) => fs.statSync(absolutePath).isFile(),
): string | undefined {
  const normalized = relativePath.replaceAll('\\', '/');
  if (!isSafeRepoPath(normalized)) return undefined;
  try {
    const realRoot = resolveRealPath(root);
    const candidate = path.resolve(realRoot, normalized);
    const candidateRelative = path.relative(realRoot, candidate);
    if (candidateRelative.startsWith('..') || path.isAbsolute(candidateRelative)) return undefined;
    const actual = resolveRealPath(candidate);
    const actualRelative = path.relative(realRoot, actual);
    if (actualRelative.startsWith('..') || path.isAbsolute(actualRelative) || !isFile(actual))
      return undefined;
    return actualRelative.replaceAll('\\', '/');
  } catch {
    return undefined;
  }
}

export function loadCompiledFieldCoverage(
  root: string,
  baseline: CompiledFieldCoverageInput,
  decisions: FieldDecision[],
) {
  const descriptor = fs.readFileSync(path.join(root, SOURCE), 'utf8');
  const current = inventoryCompiledFields(descriptor);
  const files = new Set<string>();
  for (const decision of Array.isArray(decisions) ? decisions : [])
    for (const reference of [
      ...(Array.isArray(decision?.guideRefs) ? decision.guideRefs : []),
      ...(Array.isArray(decision?.testRefs) ? decision.testRefs : []),
    ])
      if (typeof reference === 'string') {
        const resolved = resolveRepoReference(root, reference);
        if (resolved) files.add(reference.replaceAll('\\', '/'));
      }
  const readReference = (relative: string) => {
    const resolved = resolveRepoReference(root, relative);
    if (!resolved)
      throw new Error(`Evidence reference escapes repository root or is not a file: ${relative}`);
    return fs.readFileSync(path.join(fs.realpathSync(root), resolved), 'utf8');
  };
  const report = checkCompiledFieldCoverage(
    current,
    baseline,
    decisions,
    [...files],
    readReference,
  );
  return { current, report };
}
