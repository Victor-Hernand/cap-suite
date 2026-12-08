import { expect, test } from 'vitest';
import { backfillAttachmentSections, openDb } from '../src/lib/db';
import { inferAttachmentSection } from '../src/data/policies';
import { createPolicy, listVisiblePolicyCards, publishPolicyVersion, type PolicyAttachment } from '../src/lib/policies';
import { policyMaterials } from '../src/lib/policyMaterials';
import { formatFileSize } from '../src/lib/fieldRules';
import { draftInput } from './policyFixtures';

const PUBLISH = { version: 'v1.3', effectiveDate: '2026-09-01', author: 'Coordinación', reason: 'Aviso previo' };

const attachments: PolicyAttachment[] = [
  { kind: 'file', section: 'document', label: 'Formato de aviso', url: null, filePath: 'policies/formato-aa11.docx' },
  { kind: 'file', section: 'infographic', label: 'Aviso en 3 pasos', url: null, filePath: 'policies/pasos-bb22.png' },
  { kind: 'video', section: 'video', label: 'Cómo comunicar un cambio', url: 'https://videos.cap.hn/cambio', filePath: null },
];

function publishedWithMaterials(db: ReturnType<typeof openDb>) {
  const policy = createPolicy(db, draftInput({ officialFilePath: 'policies/oficial-cc33.pdf', attachments }));
  return publishPolicyVersion(db, policy.id, PUBLISH)!;
}

test('la sección de un anexo antiguo se deduce de su tipo y su archivo', () => {
  expect(inferAttachmentSection('video', null)).toBe('video');
  expect(inferAttachmentSection('file', 'policies/mapa.JPG')).toBe('infographic');
  expect(inferAttachmentSection('file', 'policies/matriz.pdf')).toBe('document');
  expect(inferAttachmentSection('link', null)).toBe('document');
});

test('backfillAttachmentSections reparte los anexos guardados sin sección', () => {
  const db = openDb(':memory:');
  const policy = publishedWithMaterials(db);
  db.prepare("UPDATE policy_attachments SET section = 'document'").run();
  backfillAttachmentSections(db);
  const sections = db.prepare('SELECT section FROM policy_attachments WHERE policy_id = ? ORDER BY sort_order')
    .pluck().all(policy.id);
  expect(sections).toEqual(['document', 'infographic', 'video']);
});

test('las tarjetas listan los materiales por sección con el documento oficial primero', () => {
  const db = openDb(':memory:');
  publishedWithMaterials(db);
  const [card] = listVisiblePolicyCards(db);
  expect(card.materials).toEqual({
    document: ['Documento oficial', 'Formato de aviso'],
    infographic: ['Aviso en 3 pasos'],
    video: ['Cómo comunicar un cambio'],
  });
  expect(card.updatedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
});

test('las tarjetas de un departamento solo traen las suyas', () => {
  const db = openDb(':memory:');
  publishedWithMaterials(db);
  expect(listVisiblePolicyCards(db, 'Gerencia Administrativa')).toHaveLength(1);
  expect(listVisiblePolicyCards(db, 'Legal')).toEqual([]);
});

test('las tarjetas no incluyen borradores', () => {
  const db = openDb(':memory:');
  createPolicy(db, draftInput({ attachments }));
  expect(listVisiblePolicyCards(db)).toEqual([]);
});

test('policyMaterials arma las filas de cada pestaña', () => {
  const db = openDb(':memory:');
  const materials = policyMaterials(publishedWithMaterials(db));
  expect(materials.document.map((material) => material.title)).toEqual(['Reuniones virtuales', 'Formato de aviso']);
  expect(materials.document[0]).toMatchObject({
    detail: 'Documento principal · v1.3 · 01/09/2026 · PDF',
    openUrl: '/files/policies/oficial-cc33.pdf',
    downloadUrl: '/files/policies/oficial-cc33.pdf',
  });
  expect(materials.document[1]).toMatchObject({ format: 'DOCX', openUrl: null, previewUrl: null });
  expect(materials.infographic[0]).toMatchObject({ previewUrl: '/files/policies/pasos-bb22.png', format: 'PNG' });
  expect(materials.video[0]).toMatchObject({
    detail: 'Video externo',
    openUrl: 'https://videos.cap.hn/cambio',
    downloadUrl: null,
  });
});

test('formatFileSize usa KB por debajo de un mega y MB con un decimal', () => {
  expect(formatFileSize(200)).toBe('1 KB');
  expect(formatFileSize(240 * 1024)).toBe('240 KB');
  expect(formatFileSize(1.8 * 1024 * 1024)).toBe('1,8 MB');
});
