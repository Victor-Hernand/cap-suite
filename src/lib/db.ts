import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { readEnv } from './env';
import { slugify } from './slug';
import { duplicateKey } from './fieldRules';
import { DEFAULT_DEPARTMENTS, LEGACY_DEPARTMENT_NAMES } from '../data/departments';
import { inferAttachmentSection, type AttachmentKind } from '../data/policies';

export type Db = Database.Database;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS companies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  segment TEXT NOT NULL,
  description TEXT NOT NULL,
  slogan TEXT NOT NULL,
  color TEXT NOT NULL,
  url TEXT,
  logo_path TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS apps (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  url TEXT NOT NULL,
  category TEXT NOT NULL,
  company_label TEXT,
  logo_path TEXT,
  featured INTEGER NOT NULL DEFAULT 0,
  badge TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS resources (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  type TEXT NOT NULL,
  url TEXT,
  file_path TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS contacts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  role TEXT NOT NULL,
  department TEXT NOT NULL,
  company TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT NOT NULL,
  extension TEXT,
  photo_path TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS manuals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  description TEXT,
  video_url TEXT,
  pdf_path TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS policies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  department TEXT NOT NULL,
  type TEXT NOT NULL,
  classification TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  summary TEXT,
  objective TEXT,
  scope TEXT,
  indicators TEXT,
  related_documents TEXT,
  owner TEXT,
  approver TEXT,
  version TEXT,
  effective_date TEXT,
  next_review_date TEXT,
  official_file_path TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS policy_guidelines (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  policy_id INTEGER NOT NULL REFERENCES policies(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS policy_attachments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  policy_id INTEGER NOT NULL REFERENCES policies(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  section TEXT NOT NULL DEFAULT 'document',
  label TEXT NOT NULL,
  url TEXT,
  file_path TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS policy_versions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  policy_id INTEGER NOT NULL REFERENCES policies(id) ON DELETE CASCADE,
  version TEXT NOT NULL,
  date TEXT NOT NULL,
  author TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS departments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL UNIQUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS department_processes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  department TEXT NOT NULL,
  name TEXT NOT NULL,
  steps TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS department_formats (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  department TEXT NOT NULL,
  name TEXT NOT NULL,
  url TEXT,
  file_path TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS department_links (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  department TEXT NOT NULL,
  label TEXT NOT NULL,
  url TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS department_notices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  department TEXT NOT NULL,
  date TEXT NOT NULL,
  body TEXT NOT NULL,
  kind TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`;

function hasColumn(db: Db, table: string, column: string): boolean {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
  return columns.some((entry) => entry.name === column);
}

function ensureColumn(db: Db, table: string, column: string, definition: string): void {
  if (!hasColumn(db, table, column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
}

export function openDb(path = readEnv('DATABASE_PATH') ?? 'data/cap-suite.db'): Db {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new Database(path);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec(SCHEMA);
  ensureColumn(db, 'companies', 'logo_path', 'TEXT');
  ensureColumn(db, 'contacts', 'photo_path', 'TEXT');
  migrateAttachmentSections(db);
  migrateSingleManual(db);
  migrateDepartmentNames(db);
  seedDefaultDepartments(db);
  return db;
}

/** Carga el catálogo inicial solo si la tabla está vacía: después la administra el admin. */
function seedDefaultDepartments(db: Db): void {
  const { total } = db.prepare('SELECT COUNT(*) AS total FROM departments').get() as { total: number };
  if (total > 0) return;
  const insert = db.prepare('INSERT INTO departments (slug, name, sort_order) VALUES (?, ?, ?)');
  db.transaction(() => {
    DEFAULT_DEPARTMENTS.forEach((department, index) => insert.run(department.slug, department.name, index));
  })();
}

/** La primera versión guardaba un único manual en la tabla settings: pasa a ser una fila de manuals. */
function migrateSingleManual(db: Db): void {
  const hasSettings = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'settings'").get();
  if (!hasSettings) return;
  const settingQuery = db.prepare('SELECT value FROM settings WHERE key = ?');
  const setting = (key: string) => (settingQuery.get(key) as { value: string } | undefined)?.value ?? null;
  const videoUrl = setting('manual_video_url');
  const pdfPath = setting('manual_pdf_path');
  db.transaction(() => {
    if (videoUrl || pdfPath) {
      createManual(db, { title: 'Manual del panel', description: null, videoUrl, pdfPath });
    }
    db.exec('DROP TABLE settings');
  })();
}

/** Agrega la columna section a los anexos y les da la sección que les corresponde por tipo y archivo. */
function migrateAttachmentSections(db: Db): void {
  if (hasColumn(db, 'policy_attachments', 'section')) return;
  db.transaction(() => {
    db.exec("ALTER TABLE policy_attachments ADD COLUMN section TEXT NOT NULL DEFAULT 'document'");
    backfillAttachmentSections(db);
  })();
}

/** Asigna a cada anexo la sección que se deduce de su tipo y su archivo; el llamador decide la transacción. */
export function backfillAttachmentSections(db: Db): void {
  const attachments = db.prepare('SELECT id, kind, file_path AS filePath FROM policy_attachments').all() as
    { id: number; kind: AttachmentKind; filePath: string | null }[];
  const update = db.prepare('UPDATE policy_attachments SET section = ? WHERE id = ?');
  for (const attachment of attachments) {
    update.run(inferAttachmentSection(attachment.kind, attachment.filePath), attachment.id);
  }
}

export const DEPARTMENT_NAME_COLUMNS = [
  ['contacts', 'department'],
  ['policies', 'department'],
  ['department_processes', 'department'],
  ['department_formats', 'department'],
  ['department_links', 'department'],
  ['department_notices', 'department'],
] as const;

/** Pasa los nombres de departamento antiguos al catálogo actual en cada tabla que los guarda; repetirla no cambia nada. */
export function migrateDepartmentNames(db: Db): void {
  db.transaction(() => {
    for (const [legacyName, currentName] of Object.entries(LEGACY_DEPARTMENT_NAMES)) {
      renameDepartmentReferences(db, legacyName, currentName);
    }
  })();
}

/** Cambia el nombre de departamento en cada tabla que lo guarda; el llamador decide la transacción. */
export function renameDepartmentReferences(db: Db, fromName: string, toName: string): void {
  for (const [table, column] of DEPARTMENT_NAME_COLUMNS) {
    db.prepare(`UPDATE ${table} SET ${column} = ? WHERE ${column} = ?`).run(toName, fromName);
  }
}

let singleton: Db | null = null;

export function getDb(): Db {
  singleton ??= openDb();
  return singleton;
}

export interface AppRow {
  id: number;
  name: string;
  description: string;
  url: string;
  category: string;
  companyLabel: string | null;
  logoPath: string | null;
  featured: boolean;
  badge: string | null;
  sortOrder: number;
}

export interface AppInput {
  name: string;
  description: string;
  url: string;
  category: string;
  companyLabel: string | null;
  logoPath: string | null;
  featured: boolean;
  badge: string | null;
}

const APP_SELECT = `SELECT id, name, description, url, category,
  company_label AS companyLabel, logo_path AS logoPath,
  featured, badge, sort_order AS sortOrder FROM apps`;

type RawApp = Omit<AppRow, 'featured'> & { featured: number };

function toAppRow(raw: RawApp): AppRow {
  return { ...raw, featured: raw.featured === 1 };
}

/** Slug a partir del texto; si ya lo usa otra fila de la tabla, le agrega -2, -3… */
export function uniqueSlug(db: Db, table: 'companies' | 'policies' | 'departments', text: string, fallback: string): string {
  const base = slugify(text) || fallback;
  const slugTaken = db.prepare(`SELECT 1 FROM ${table} WHERE slug = ?`);
  let slug = base;
  let attempt = 2;
  while (slugTaken.get(slug)) {
    slug = `${base}-${attempt}`;
    attempt += 1;
  }
  return slug;
}

export function nextSortOrder(db: Db, table: string): number {
  const row = db.prepare(`SELECT COALESCE(MAX(sort_order), -1) + 1 AS next FROM ${table}`).get() as { next: number };
  return row.next;
}

export function listApps(db: Db): AppRow[] {
  return (db.prepare(`${APP_SELECT} ORDER BY sort_order, id`).all() as RawApp[]).map(toAppRow);
}

export function getApp(db: Db, id: number): AppRow | null {
  const raw = db.prepare(`${APP_SELECT} WHERE id = ?`).get(id) as RawApp | undefined;
  return raw ? toAppRow(raw) : null;
}

export function createApp(db: Db, input: AppInput): AppRow {
  const result = db
    .prepare(`INSERT INTO apps (name, description, url, category, company_label, logo_path, featured, badge, sort_order)
      VALUES (@name, @description, @url, @category, @companyLabel, @logoPath, @featured, @badge, @sortOrder)`)
    .run({ ...input, featured: input.featured ? 1 : 0, sortOrder: nextSortOrder(db, 'apps') });
  return getApp(db, Number(result.lastInsertRowid))!;
}

export function updateApp(db: Db, id: number, input: AppInput): AppRow | null {
  db.prepare(`UPDATE apps SET name = @name, description = @description, url = @url, category = @category,
    company_label = @companyLabel, logo_path = @logoPath, featured = @featured, badge = @badge,
    updated_at = datetime('now') WHERE id = @id`)
    .run({ ...input, featured: input.featured ? 1 : 0, id });
  return getApp(db, id);
}

export function deleteApp(db: Db, id: number): AppRow | null {
  const row = getApp(db, id);
  if (row) db.prepare('DELETE FROM apps WHERE id = ?').run(id);
  return row;
}

export function setAppFeatured(db: Db, id: number, featured: boolean): void {
  db.prepare(`UPDATE apps SET featured = ?, updated_at = datetime('now') WHERE id = ?`).run(featured ? 1 : 0, id);
}

export interface ResourceRow {
  id: number;
  name: string;
  description: string;
  type: string;
  url: string | null;
  filePath: string | null;
  sortOrder: number;
}

export interface ResourceInput {
  name: string;
  description: string;
  type: string;
  url: string | null;
  filePath: string | null;
}

const RESOURCE_SELECT = `SELECT id, name, description, type, url,
  file_path AS filePath, sort_order AS sortOrder FROM resources`;

export function listResources(db: Db): ResourceRow[] {
  return db.prepare(`${RESOURCE_SELECT} ORDER BY sort_order, id`).all() as ResourceRow[];
}

export function getResource(db: Db, id: number): ResourceRow | null {
  return (db.prepare(`${RESOURCE_SELECT} WHERE id = ?`).get(id) as ResourceRow | undefined) ?? null;
}

export function createResource(db: Db, input: ResourceInput): ResourceRow {
  const result = db
    .prepare(`INSERT INTO resources (name, description, type, url, file_path, sort_order)
      VALUES (@name, @description, @type, @url, @filePath, @sortOrder)`)
    .run({ ...input, sortOrder: nextSortOrder(db, 'resources') });
  return getResource(db, Number(result.lastInsertRowid))!;
}

export function updateResource(db: Db, id: number, input: ResourceInput): ResourceRow | null {
  db.prepare(`UPDATE resources SET name = @name, description = @description, type = @type,
    url = @url, file_path = @filePath, updated_at = datetime('now') WHERE id = @id`)
    .run({ ...input, id });
  return getResource(db, id);
}

export function deleteResource(db: Db, id: number): ResourceRow | null {
  const row = getResource(db, id);
  if (row) db.prepare('DELETE FROM resources WHERE id = ?').run(id);
  return row;
}

export function listRecentResources(db: Db, limit: number): ResourceRow[] {
  return db
    .prepare(`${RESOURCE_SELECT} ORDER BY updated_at DESC, id DESC LIMIT ?`)
    .all(limit) as ResourceRow[];
}

export interface ContactRow {
  id: number;
  name: string;
  role: string;
  department: string;
  company: string;
  phone: string;
  email: string;
  extension: string | null;
  photoPath: string | null;
  sortOrder: number;
}

export interface ContactInput {
  name: string;
  role: string;
  department: string;
  company: string;
  phone: string;
  email: string;
  extension: string | null;
  photoPath?: string | null;
}

const CONTACT_SELECT = `SELECT id, name, role, department, company, phone, email,
  extension, photo_path AS photoPath, sort_order AS sortOrder FROM contacts`;

export function listContacts(db: Db): ContactRow[] {
  return db.prepare(`${CONTACT_SELECT} ORDER BY sort_order, id`).all() as ContactRow[];
}

export function listContactsByDepartment(db: Db, department: string): ContactRow[] {
  return db.prepare(`${CONTACT_SELECT} WHERE department = ? ORDER BY sort_order, id`).all(department) as ContactRow[];
}

export function getContact(db: Db, id: number): ContactRow | null {
  return (db.prepare(`${CONTACT_SELECT} WHERE id = ?`).get(id) as ContactRow | undefined) ?? null;
}

export function createContact(db: Db, input: ContactInput): ContactRow {
  const result = db
    .prepare(`INSERT INTO contacts (name, role, department, company, phone, email, extension, photo_path, sort_order)
      VALUES (@name, @role, @department, @company, @phone, @email, @extension, @photoPath, @sortOrder)`)
    .run({ ...input, photoPath: input.photoPath ?? null, sortOrder: nextSortOrder(db, 'contacts') });
  return getContact(db, Number(result.lastInsertRowid))!;
}

export function updateContact(db: Db, id: number, input: ContactInput): ContactRow | null {
  db.prepare(`UPDATE contacts SET name = @name, role = @role, department = @department,
    company = @company, phone = @phone, email = @email, extension = @extension, photo_path = @photoPath,
    updated_at = datetime('now') WHERE id = @id`)
    .run({ ...input, photoPath: input.photoPath ?? null, id });
  return getContact(db, id);
}

export function deleteContact(db: Db, id: number): ContactRow | null {
  const row = getContact(db, id);
  if (row) db.prepare('DELETE FROM contacts WHERE id = ?').run(id);
  return row;
}

export interface CompanyRow {
  id: number;
  slug: string;
  name: string;
  segment: string;
  description: string;
  slogan: string;
  color: string;
  url: string | null;
  logoPath: string | null;
  sortOrder: number;
}

export interface CompanyInput {
  name: string;
  segment: string;
  description: string;
  slogan: string;
  color: string;
  url: string | null;
  logoPath?: string | null;
}

const COMPANY_SELECT = `SELECT id, slug, name, segment, description, slogan, color,
  url, logo_path AS logoPath, sort_order AS sortOrder FROM companies`;

export function listCompanies(db: Db): CompanyRow[] {
  return db.prepare(`${COMPANY_SELECT} ORDER BY sort_order, id`).all() as CompanyRow[];
}

export function getCompany(db: Db, id: number): CompanyRow | null {
  return (db.prepare(`${COMPANY_SELECT} WHERE id = ?`).get(id) as CompanyRow | undefined) ?? null;
}

export function createCompany(db: Db, input: CompanyInput): CompanyRow {
  const slug = uniqueSlug(db, 'companies', input.name, 'empresa');
  const result = db
    .prepare(`INSERT INTO companies (slug, name, segment, description, slogan, color, url, logo_path, sort_order)
      VALUES (@slug, @name, @segment, @description, @slogan, @color, @url, @logoPath, @sortOrder)`)
    .run({ ...input, slug, logoPath: input.logoPath ?? null, sortOrder: nextSortOrder(db, 'companies') });
  return getCompany(db, Number(result.lastInsertRowid))!;
}

export function updateCompany(db: Db, id: number, input: CompanyInput): CompanyRow | null {
  db.prepare(`UPDATE companies SET name = @name, segment = @segment, description = @description,
    slogan = @slogan, color = @color, url = @url, logo_path = @logoPath, updated_at = datetime('now') WHERE id = @id`)
    .run({ ...input, logoPath: input.logoPath ?? null, id });
  return getCompany(db, id);
}

export function deleteCompany(db: Db, id: number): CompanyRow | null {
  const row = getCompany(db, id);
  if (row) db.prepare('DELETE FROM companies WHERE id = ?').run(id);
  return row;
}

export function counts(db: Db) {
  const count = (table: string) =>
    (db.prepare(`SELECT COUNT(*) AS total FROM ${table}`).get() as { total: number }).total;
  return {
    apps: count('apps'),
    resources: count('resources'),
    contacts: count('contacts'),
    companies: count('companies'),
    manuals: count('manuals'),
    policies: count('policies'),
    departments: count('departments'),
  };
}

export function companyColorFor(db: Db, label: string | null): string | null {
  if (!label) return null;
  const row = db.prepare('SELECT color FROM companies WHERE name = ?').get(label) as { color: string } | undefined;
  return row?.color ?? null;
}

export interface ManualRow {
  id: number;
  title: string;
  description: string | null;
  videoUrl: string | null;
  pdfPath: string | null;
  sortOrder: number;
}

export type ManualInput = Omit<ManualRow, 'id' | 'sortOrder'>;

const MANUAL_SELECT = `SELECT id, title, description, video_url AS videoUrl,
  pdf_path AS pdfPath, sort_order AS sortOrder FROM manuals`;

export function listManuals(db: Db): ManualRow[] {
  return db.prepare(`${MANUAL_SELECT} ORDER BY sort_order, id`).all() as ManualRow[];
}

export function getManual(db: Db, id: number): ManualRow | null {
  return (db.prepare(`${MANUAL_SELECT} WHERE id = ?`).get(id) as ManualRow | undefined) ?? null;
}

export function createManual(db: Db, input: ManualInput): ManualRow {
  const result = db
    .prepare(`INSERT INTO manuals (title, description, video_url, pdf_path, sort_order)
      VALUES (@title, @description, @videoUrl, @pdfPath, @sortOrder)`)
    .run({ ...input, sortOrder: nextSortOrder(db, 'manuals') });
  return getManual(db, Number(result.lastInsertRowid))!;
}

export function updateManual(db: Db, id: number, input: ManualInput): ManualRow | null {
  db.prepare(`UPDATE manuals SET title = @title, description = @description, video_url = @videoUrl,
    pdf_path = @pdfPath, updated_at = datetime('now') WHERE id = @id`)
    .run({ ...input, id });
  return getManual(db, id);
}

export function deleteManual(db: Db, id: number): ManualRow | null {
  const row = getManual(db, id);
  if (row) db.prepare('DELETE FROM manuals WHERE id = ?').run(id);
  return row;
}

/** Tablas con orden manual; `true` si el orden es independiente dentro de cada departamento. */
const SORTABLE_TABLES = {
  apps: false,
  resources: false,
  contacts: false,
  companies: false,
  manuals: false,
  departments: false,
  department_processes: true,
  department_formats: true,
  department_links: true,
} as const;
export type SortableTable = keyof typeof SORTABLE_TABLES;

export function isSortableTable(table: string): table is SortableTable {
  return Object.hasOwn(SORTABLE_TABLES, table);
}

export function moveRow(db: Db, table: SortableTable, id: number, direction: 'up' | 'down'): void {
  if (!isSortableTable(table)) return;
  const isDepartmentScoped = SORTABLE_TABLES[table];
  const departmentColumn = isDepartmentScoped ? 'department' : 'NULL';
  const current = db
    .prepare(`SELECT id, sort_order AS sortOrder, ${departmentColumn} AS department FROM ${table} WHERE id = ?`)
    .get(id) as { id: number; sortOrder: number; department: string | null } | undefined;
  if (!current) return;
  const comparator = direction === 'up' ? '<' : '>';
  const ordering = direction === 'up' ? 'DESC' : 'ASC';
  const departmentFilter = isDepartmentScoped ? 'AND department = ?' : '';
  const parameters = isDepartmentScoped ? [current.sortOrder, current.department] : [current.sortOrder];
  const neighbor = db
    .prepare(`SELECT id, sort_order AS sortOrder FROM ${table} WHERE sort_order ${comparator} ? ${departmentFilter} ORDER BY sort_order ${ordering} LIMIT 1`)
    .get(...parameters) as { id: number; sortOrder: number } | undefined;
  if (!neighbor) return;
  const swap = db.transaction(() => {
    db.prepare(`UPDATE ${table} SET sort_order = ? WHERE id = ?`).run(neighbor.sortOrder, current.id);
    db.prepare(`UPDATE ${table} SET sort_order = ? WHERE id = ?`).run(current.sortOrder, neighbor.id);
  });
  swap();
}

// Columna que identifica un registro de forma única dentro de cada colección.
export const UNIQUE_COLUMN = {
  apps: 'name',
  resources: 'name',
  contacts: 'email',
  companies: 'name',
  manuals: 'title',
  departments: 'name',
} as const;

export type UniqueTable = keyof typeof UNIQUE_COLUMN;

/**
 * ¿Ya existe otro registro con el mismo valor (sin distinguir mayúsculas ni espacios)?
 * Se compara en JS porque lower() de SQLite no pliega acentos ("Á" ≠ "á").
 */
export function hasDuplicate(db: Db, table: UniqueTable, value: string, excludeId?: number): boolean {
  const column = UNIQUE_COLUMN[table];
  const target = duplicateKey(value);
  const rows = db.prepare(`SELECT id, ${column} AS value FROM ${table}`).all() as { id: number; value: string }[];
  return rows.some((row) => row.id !== excludeId && duplicateKey(row.value) === target);
}
