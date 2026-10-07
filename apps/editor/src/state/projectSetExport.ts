import JSZip from 'jszip';
import type { ExportProfile } from '@ograf-editor/codegen';
import { createCertifiedProjectPackage } from './exportPackage';
import type { OGrafCompatibilityResult } from './ografCompatibility';
import { saveBlobToFile } from './fileIO';
import { resolveProjectSetTemplate, type ProjectSetDocument } from './projectSet';

export interface ProjectSetExportResult {
  saveResult: 'saved' | 'cancelled' | 'downloaded';
  templates: Array<{ id: string; name: string; packagePath: string }>;
  certifications: Array<{ templateId: string; result: OGrafCompatibilityResult }>;
}

function fileSlug(value: string): string {
  return (
    value
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^[.-]+|[.-]+$/g, '')
      .slice(0, 80) || 'template'
  );
}

/** Exports every set member as its own certified OGraf package inside one delivery ZIP. */
export async function exportProjectSetAsZip(
  set: ProjectSetDocument,
  profile?: ExportProfile,
): Promise<ProjectSetExportResult> {
  if (!set.templates.length) throw new Error('Insert a template before exporting this set.');
  const zip = new JSZip();
  const templates: ProjectSetExportResult['templates'] = [];
  const certifications: ProjectSetExportResult['certifications'] = [];

  for (const [index, template] of set.templates.entries()) {
    const resolved = resolveProjectSetTemplate(set, template.id);
    const composition = resolved.compositions.find(
      (item) => item.id === resolved.mainCompositionId,
    );
    if (!composition)
      throw new Error(`Template "${template.name}" has no main composition to export.`);

    let packaged: Awaited<ReturnType<typeof createCertifiedProjectPackage>>;
    try {
      packaged = await createCertifiedProjectPackage(resolved, composition, profile);
    } catch (error) {
      throw new Error(
        `Template "${template.name}" could not be certified: ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    const packagePath = `templates/${String(index + 1).padStart(2, '0')}-${fileSlug(template.name)}-${fileSlug(template.id)}.ograf.zip`;
    zip.file(packagePath, await packaged.blob.arrayBuffer());
    templates.push({ id: template.id, name: template.name, packagePath });
    certifications.push({ templateId: template.id, result: packaged.compatibility });
  }

  zip.file(
    'set-export.json',
    JSON.stringify(
      {
        format: 'ograf-template-set-export',
        schemaVersion: 1,
        setId: set.id,
        name: set.name,
        templates,
      },
      null,
      2,
    ),
  );

  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  const fileName = `${fileSlug(set.name)}.ograf-set.zip`;
  const saveResult = await saveBlobToFile(blob, fileName, [
    { description: 'OGraf template set export', accept: { 'application/zip': ['.zip'] } },
  ]);
  return { saveResult, templates, certifications };
}
