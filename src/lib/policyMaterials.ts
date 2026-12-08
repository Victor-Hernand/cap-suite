import { statSync } from 'node:fs';
import { extname } from 'node:path';
import { attachmentSections, isImageFile } from '../data/policies';
import { formatDate } from './dates';
import { formatFileSize } from './fieldRules';
import {
  groupMaterialsBySection,
  mapSections,
  type AttachmentsBySection,
  type PolicyAttachment,
  type PolicyDetail,
} from './policies';
import { resolvePublicUploadPath } from './uploads';

const BROWSER_VIEWABLE_FILE = /\.(pdf|png|jpe?g|webp)$/i;

/** Una fila de las pestañas Documentos, Infografías o Videos de la ficha pública. */
export interface PolicyMaterial {
  title: string;
  detail: string;
  /** Extensión en mayúsculas ("PDF") de un archivo; null para enlaces. */
  format: string | null;
  /** Miniatura de una infografía subida como imagen. */
  previewUrl: string | null;
  openUrl: string | null;
  downloadUrl: string | null;
}

function storedFileSize(filePath: string): string | null {
  const absolutePath = resolvePublicUploadPath(filePath);
  if (!absolutePath) return null;
  try {
    return formatFileSize(statSync(absolutePath).size);
  } catch {
    return null;
  }
}

function fileMaterial(title: string, filePath: string, leadingDetail: (string | null)[]): PolicyMaterial {
  const url = `/files/${filePath}`;
  const format = extname(filePath).slice(1).toUpperCase();
  return {
    title,
    detail: [...leadingDetail, format, storedFileSize(filePath)].filter(Boolean).join(' · '),
    format,
    previewUrl: isImageFile(filePath) ? url : null,
    openUrl: BROWSER_VIEWABLE_FILE.test(filePath) ? url : null,
    downloadUrl: url,
  };
}

function attachmentMaterial(attachment: PolicyAttachment): PolicyMaterial {
  if (attachment.filePath) return fileMaterial(attachment.label, attachment.filePath, []);
  const { linkDetail } = attachmentSections.find((section) => section.id === attachment.section)!;
  return { title: attachment.label, detail: linkDetail, format: null, previewUrl: null, openUrl: attachment.url, downloadUrl: null };
}

/** Filas de cada pestaña de la ficha; el documento oficial encabeza los documentos. */
export function policyMaterials(policy: PolicyDetail): AttachmentsBySection<PolicyMaterial> {
  const officialDocument = policy.officialFilePath
    ? {
        section: 'document' as const,
        material: fileMaterial(policy.title, policy.officialFilePath, ['Documento principal', policy.version, formatDate(policy.effectiveDate)]),
      }
    : null;
  const attachments = policy.attachments.map((attachment) => ({ section: attachment.section, material: attachmentMaterial(attachment) }));
  return mapSections(groupMaterialsBySection(officialDocument, attachments), ({ material }) => material);
}
