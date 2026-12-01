import { BookTemplate, DimensionUnit, Prisma, TemplateStatus } from '@prisma/client';
import httpStatus from 'http-status';
import { randomUUID } from 'crypto';
import { prisma } from '../../shared/prisma';
import { paginationHelper } from '../../helper/paginationHelper';
import { AppError, NotFoundError, ErrorCode } from '../../../utils/errors';
import { AUDIT_ACTION } from '../../constants';
import { IPaginationOptions } from '../../types';
import logger from '../../../utils/logger';
import { slugify } from '../../../utils/slugify';

export interface CreateTemplateInput {
  name: string;
  slug?: string;
  coverImage?: string;
  width: number;
  height: number;
  unit: DimensionUnit;
  totalPages: number;
}

export interface UpdateTemplateInput {
  name?: string;
  slug?: string;
  coverImage?: string;
  width?: number;
  height?: number;
  unit?: DimensionUnit;
  totalPages?: number;
  status?: TemplateStatus;
}

export interface TemplatePageUpdate {
  pageNumber: number;
  storyText?: string;
}

/**
 * Build a unique slug for a template.
 *
 * Uses the shared `slugify` helper (which transliterates Bangla and other
 * non-ASCII scripts to Latin). If the name yields no mappable characters
 * (e.g. only emoji), a short random token is used so we never collide on
 * the literal "-" slug. When a generated slug already exists, a numeric
 * suffix (-2, -3, ...) is appended until a free slug is found.
 */
const generateUniqueSlug = async (name: string): Promise<string> => {
  let base = slugify(name);
  if (!base) {
    // No mappable characters — fall back to a short random id.
    base = `template-${randomUUID().slice(0, 8)}`;
  }

  let candidate = base;
  let counter = 2;
  // eslint-disable-next-line no-await-in-loop
  while (await prisma.bookTemplate.findUnique({ where: { slug: candidate } })) {
    candidate = `${base}-${counter}`;
    counter += 1;
  }
  return candidate;
};

/**
 * Ensure a user-provided slug is unique. If it already belongs to another
 * template, a numeric suffix is appended until a free slug is found.
 */
const ensureUniqueProvidedSlug = async (slug: string): Promise<string> => {
  const base = slugify(slug) || `template-${randomUUID().slice(0, 8)}`;

  let candidate = base;
  let counter = 2;
  // eslint-disable-next-line no-await-in-loop
  while (await prisma.bookTemplate.findUnique({ where: { slug: candidate } })) {
    candidate = `${base}-${counter}`;
    counter += 1;
  }
  return candidate;
};

const createTemplate = async (data: CreateTemplateInput, userId: string): Promise<BookTemplate> => {
  const slug = data.slug
    ? await ensureUniqueProvidedSlug(data.slug)
    : await generateUniqueSlug(data.name);

  const pagesData = Array.from({ length: data.totalPages }, (_, i) => ({
    pageNumber: i + 1,
  }));

  const template = await prisma.bookTemplate.create({
    data: {
      name: data.name,
      slug,
      coverImage: data.coverImage || null,
      width: data.width,
      height: data.height,
      unit: data.unit,
      totalPages: data.totalPages,
      status: TemplateStatus.DRAFT,
      pages: {
        createMany: {
          data: pagesData,
        },
      },
    },
    include: { pages: { orderBy: { pageNumber: 'asc' } } },
  });

  await _writeAuditLog(userId, AUDIT_ACTION.TEMPLATE_CREATED, 'BookTemplate', template.id, {
    name: template.name,
    totalPages: template.totalPages,
  });

  logger.info('Book template created.', {
    service: 'template-service',
    templateId: template.id,
    name: template.name,
  });

  return template;
};

const getTemplates = async (
  filters: { status?: TemplateStatus },
  paginationOptions: IPaginationOptions,
) => {
  const { page, limit, skip, sortBy, sortOrder } =
    paginationHelper.calculatePagination(paginationOptions);

  const where: Prisma.BookTemplateWhereInput = {};
  if (filters.status) where.status = filters.status;

  const [templates, total] = await Promise.all([
    prisma.bookTemplate.findMany({
      where,
      skip,
      take: limit,
      orderBy: { [sortBy]: sortOrder },
    }),
    prisma.bookTemplate.count({ where }),
  ]);

  return { templates, meta: { page, limit, total } };
};

const getTemplateById = async (id: string) => {
  const template = await prisma.bookTemplate.findUnique({
    where: { id },
    include: {
      pages: { orderBy: { pageNumber: 'asc' } },
    },
  });

  if (!template) {
    throw new NotFoundError(
      `Book template with ID "${id}" not found.`,
      ErrorCode.TEMPLATE_NOT_FOUND,
    );
  }

  return template;
};

const updateTemplate = async (
  id: string,
  data: UpdateTemplateInput,
  userId: string,
): Promise<BookTemplate> => {
  // Normalize the provided slug (transliterates Bangla etc.) and resolve
  // collisions against other templates by appending a numeric suffix.
  if (data.slug) {
    const base = slugify(data.slug) || `template-${randomUUID().slice(0, 8)}`;
    let candidate = base;
    let counter = 2;
    // eslint-disable-next-line no-await-in-loop
    while (
      await prisma.bookTemplate.findFirst({
        where: { slug: candidate, id: { not: id } },
      })
    ) {
      candidate = `${base}-${counter}`;
      counter += 1;
    }
    data = { ...data, slug: candidate };
  }

  const current = await _assertTemplateExists(id);
  const { totalPages, ...templateData } = data;

  const updated = await prisma.$transaction(async (tx) => {
    if (totalPages !== undefined && totalPages !== current.totalPages) {
      if (totalPages > current.totalPages) {
        await tx.templatePage.createMany({
          data: Array.from(
            { length: totalPages - current.totalPages },
            (_, index) => ({
              templateId: id,
              pageNumber: current.totalPages + index + 1,
            }),
          ),
        });
      } else {
        await tx.templatePage.deleteMany({
          where: { templateId: id, pageNumber: { gt: totalPages } },
        });
      }
    }

    return tx.bookTemplate.update({
      where: { id },
      data: { ...templateData, ...(totalPages !== undefined ? { totalPages } : {}) },
      include: { pages: { orderBy: { pageNumber: 'asc' } } },
    });
  });

  await _writeAuditLog(userId, AUDIT_ACTION.TEMPLATE_UPDATED, 'BookTemplate', id, { ...data });

  return updated;
};

const deleteTemplate = async (id: string, userId: string): Promise<void> => {
  await _assertTemplateExists(id);
  await prisma.bookTemplate.delete({ where: { id } });
  await _writeAuditLog(userId, AUDIT_ACTION.TEMPLATE_DELETED, 'BookTemplate', id, {});
};

const updateTemplatePages = async (
  templateId: string,
  pages: TemplatePageUpdate[],
  userId: string,
) => {
  await _assertTemplateExists(templateId);

  // Use a transaction to perform bulk updates
  await prisma.$transaction(
    pages.map((p) =>
      prisma.templatePage.update({
        where: {
          templateId_pageNumber: { templateId, pageNumber: p.pageNumber },
        },
        data: {
          storyText: p.storyText ?? null,
        },
      }),
    ),
  );

  await _writeAuditLog(userId, AUDIT_ACTION.TEMPLATE_PAGES_UPDATED, 'BookTemplate', templateId, {
    updatedPagesCount: pages.length,
  });

  return getTemplateById(templateId);
};

const getActiveTemplates = async () => {
  return prisma.bookTemplate.findMany({
    where: { status: TemplateStatus.PUBLISHED },
    orderBy: { name: 'asc' },
  });
};

const _assertTemplateExists = async (id: string) => {
  const template = await prisma.bookTemplate.findUnique({ where: { id } });
  if (!template) {
    throw new NotFoundError(
      `Book template with ID "${id}" not found.`,
      ErrorCode.TEMPLATE_NOT_FOUND,
    );
  }
  return template;
};

const _writeAuditLog = async (
  userId: string,
  action: string,
  entityType: string,
  entityId: string | null,
  metadata?: unknown,
) => {
  try {
    await prisma.auditLog.create({
      data: {
        userId,
        action,
        entityType,
        entityId,
        metadata: metadata ? JSON.parse(JSON.stringify(metadata)) : {},
      },
    });
  } catch (err) {
    logger.error('Failed to write audit log.', { service: 'template-service', action, error: err });
  }
};

export const TemplateService = {
  createTemplate,
  getTemplates,
  getTemplateById,
  updateTemplate,
  deleteTemplate,
  updateTemplatePages,
  getActiveTemplates,
};
