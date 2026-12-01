import fs from 'fs/promises';
import path from 'path';
import {
  DimensionUnit,
  Prisma,
  PrismaClient,
  TemplateStatus,
  UserRole,
} from '@prisma/client';

type Row = Record<string, unknown>;
const prisma = new PrismaClient();
const dataDir = process.env.IMPORT_DATA_DIR || process.argv[2] || path.resolve('data');
const dryRun = process.env.IMPORT_DRY_RUN === 'true';

async function readRows(file: string, required = true): Promise<Row[]> {
  const filePath = path.join(dataDir, file);
  try {
    const parsed: unknown = JSON.parse(await fs.readFile(filePath, 'utf8'));
    if (!Array.isArray(parsed) || parsed.some((row) => !row || typeof row !== 'object')) {
      throw new Error(`${file} must contain an array of objects.`);
    }
    return parsed as Row[];
  } catch (error) {
    if (!required && (error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
}

function text(row: Row, key: string): string {
  const value = row[key];
  if (typeof value !== 'string' || !value) throw new Error(`Invalid ${key}`);
  return value;
}
function optionalText(row: Row, key: string): string | null {
  const value = row[key];
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') throw new Error(`Invalid ${key}`);
  return value;
}
function numberValue(row: Row, key: string): number {
  const value = row[key];
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`Invalid ${key}`);
  return value;
}
function booleanValue(row: Row, key: string): boolean {
  const value = row[key];
  if (typeof value !== 'boolean') throw new Error(`Invalid ${key}`);
  return value;
}
function dateValue(row: Row, key: string): Date {
  const value = new Date(text(row, key));
  if (Number.isNaN(value.getTime())) throw new Error(`Invalid ${key}`);
  return value;
}
function optionalDate(row: Row, key: string): Date | null {
  return row[key] === null || row[key] === undefined ? null : dateValue(row, key);
}
function jsonValue(value: unknown): Prisma.InputJsonValue {
  if (value === undefined || value === null) throw new Error('Required JSON value is missing');
  return value as Prisma.InputJsonValue;
}
function nullableJsonValue(value: unknown): Prisma.InputJsonValue | Prisma.NullTypes.DbNull {
  return value === undefined || value === null ? Prisma.DbNull : value as Prisma.InputJsonValue;
}

async function main(): Promise<void> {
  const users = await readRows('users.json');
  const templates = await readRows('book_templates.json');
  const pages = await readRows('template_pages.json');
  const orders = await readRows('orders.json');
  const presets = await readRows('image_enhancement_presets.json');
  const logs = await readRows('audit_logs.json');
  const settings = await readRows('system_settings.json', false);
  const counts = { users: users.length, templates: templates.length, pages: pages.length,
    orders: orders.length, presets: presets.length, logs: logs.length, settings: settings.length };
  console.log('Validated JSON files:', counts);
  console.log('_prisma_migrations.json is intentionally not imported.');
  if (dryRun) { console.log('Dry run complete; database was not changed.'); return; }

  await prisma.$transaction(async (tx) => {
    for (const row of users) {
      const data = { email: text(row, 'email'), passwordHash: text(row, 'password_hash'),
        role: text(row, 'role') as UserRole, isActive: booleanValue(row, 'is_active'),
        failedLoginAttempts: numberValue(row, 'failed_login_attempts'),
        lockedUntil: optionalDate(row, 'locked_until'), createdAt: dateValue(row, 'created_at'),
        updatedAt: dateValue(row, 'updated_at') };
      await tx.user.upsert({ where: { id: text(row, 'id') }, create: { id: text(row, 'id'), ...data }, update: data });
    }
    for (const row of templates) {
      const data = { name: text(row, 'name'), slug: text(row, 'slug'), coverImage: optionalText(row, 'cover_image'),
        width: numberValue(row, 'width'), height: numberValue(row, 'height'), unit: text(row, 'unit') as DimensionUnit,
        totalPages: numberValue(row, 'total_pages'), status: text(row, 'status') as TemplateStatus,
        createdAt: dateValue(row, 'created_at'), updatedAt: dateValue(row, 'updated_at') };
      await tx.bookTemplate.upsert({ where: { id: text(row, 'id') }, create: { id: text(row, 'id'), ...data }, update: data });
    }
    for (const row of pages) {
      const data = { templateId: text(row, 'template_id'), pageNumber: numberValue(row, 'page_number'),
        storyText: optionalText(row, 'story_text'), createdAt: dateValue(row, 'created_at'), updatedAt: dateValue(row, 'updated_at') };
      await tx.templatePage.upsert({ where: { id: text(row, 'id') }, create: { id: text(row, 'id'), ...data }, update: data });
    }
    for (const row of orders) {
      const data = { customerName: text(row, 'customer_name'), templateId: text(row, 'template_id'),
        enhancement: nullableJsonValue(row.enhancement), createdAt: dateValue(row, 'created_at') };
      await tx.order.upsert({ where: { id: text(row, 'id') }, create: { id: text(row, 'id'), ...data }, update: data });
    }
    for (const row of presets) {
      const data = { name: text(row, 'name'), settings: jsonValue(row.settings), isSystem: booleanValue(row, 'is_system'),
        createdById: optionalText(row, 'created_by_id'), createdAt: dateValue(row, 'created_at'), updatedAt: dateValue(row, 'updated_at') };
      await tx.imageEnhancementPreset.upsert({ where: { id: text(row, 'id') }, create: { id: text(row, 'id'), ...data }, update: data });
    }
    for (const row of settings) {
      const data = { key: text(row, 'key'), value: text(row, 'value'), updatedAt: dateValue(row, 'updated_at') };
      await tx.systemSettings.upsert({ where: { id: text(row, 'id') }, create: { id: text(row, 'id'), ...data }, update: data });
    }
    for (const row of logs) {
      const data = { userId: text(row, 'user_id'), action: text(row, 'action'), entityType: text(row, 'entity_type'),
        entityId: optionalText(row, 'entity_id'), metadata: nullableJsonValue(row.metadata), ipAddress: optionalText(row, 'ip_address'),
        createdAt: dateValue(row, 'created_at') };
      await tx.auditLog.upsert({ where: { id: text(row, 'id') }, create: { id: text(row, 'id'), ...data }, update: data });
    }
  }, { maxWait: 10_000, timeout: 180_000 });
  console.log('Import committed successfully:', counts);
}

main().catch((error) => { console.error('Import failed; transaction rolled back.', error); process.exitCode = 1; })
  .finally(async () => prisma.$disconnect());
