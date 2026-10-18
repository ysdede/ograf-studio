import JSZip from 'jszip';
import { type ExportArtifacts, type ExportProfile } from '@ograf-editor/codegen';
import { certifyExportArtifacts, type OGrafCompatibilityResult } from './ografCompatibility';
import type { ProjectSetDocument } from './projectSet';
export { buildCoordinatedProjectSetArtifacts } from './coordinatedCompile';
import { buildCoordinatedProjectSetArtifactsTask } from './coordinatedCompileTask';

export interface CertifiedCoordinatedPackage {
  artifacts: ExportArtifacts;
  compatibility: OGrafCompatibilityResult;
  blob: Blob;
}

/** Certifies the exact files before packaging; does not open a file writer. */
export async function createCertifiedCoordinatedPackage(
  set: ProjectSetDocument,
  profile?: ExportProfile,
): Promise<CertifiedCoordinatedPackage> {
  const artifacts = await buildCoordinatedProjectSetArtifactsTask(set, profile);
  const compatibility = await certifyExportArtifacts(artifacts);
  if (!compatibility.valid) {
    throw new Error(
      `Coordinated export blocked by OGraf compatibility gate: ${compatibility.errors.join(' ')}`,
    );
  }
  const zip = new JSZip();
  zip.file(artifacts.manifestFileName, JSON.stringify(artifacts.manifest, null, 2));
  zip.file('main.js', artifacts.mainJs);
  for (const resource of artifacts.resources)
    zip.file(resource.path, resource.data, { base64: resource.base64 });
  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  return { artifacts, compatibility, blob };
}
