import { z } from 'zod';

const DimensionUnitSchema = z.enum(['MM', 'INCH']);

const TemplatePageSchema = z.object({
  pageNumber: z.number().int().positive(),
  storyText: z.string().optional(),
});

const CreateTemplateSchema = z.object({
  body: z.object({
    name: z.string().min(1, 'Name is required').max(100),
    slug: z.string().min(1).max(100).optional(),
    coverImage: z.string().url().optional().or(z.literal('')),
    width: z.number().positive(),
    height: z.number().positive(),
    unit: DimensionUnitSchema,
    totalPages: z.number().int().positive(),
  }),
});

const UpdateTemplateSchema = z.object({
  body: z.object({
    name: z.string().min(1).max(100).optional(),
    slug: z.string().min(1).max(100).optional(),
    coverImage: z.string().url().optional().or(z.literal('')),
    width: z.number().positive().optional(),
    height: z.number().positive().optional(),
    unit: DimensionUnitSchema.optional(),
    totalPages: z.number().int().positive().optional(),
    status: z.enum(['DRAFT', 'PUBLISHED']).optional(),
  }),
});

const BulkUpdatePagesSchema = z.object({
  body: z.object({
    pages: z.array(TemplatePageSchema),
  }),
});

export const TemplateValidation = {
  CreateTemplateSchema,
  UpdateTemplateSchema,
  BulkUpdatePagesSchema,
};
