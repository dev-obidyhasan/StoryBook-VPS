import { z } from 'zod';

const enhancementSettingsSchema = z.object({
  brightness: z.number().min(-0.3).max(0.3),
  contrast: z.number().min(-0.3).max(0.3),
  exposure: z.number().min(-0.5).max(0.5),
  gamma: z.number().min(0.7).max(1.3),
  shadows: z.number().min(-0.5).max(0.5),
  highlights: z.number().min(-0.5).max(0.5),
  saturation: z.number().min(-0.5).max(0.5),
  sharpness: z.number().min(0).max(1),
  temperature: z.number().min(-0.25).max(0.25),
});

const updateEnhancementSchema = z.object({
  body: z.object({
    enhancement: z
      .object({
        enabled: z.boolean(),
        mode: z.enum(['preset', 'custom']),
        presetId: z.string().optional(),
        settings: enhancementSettingsSchema,
      })
      .nullable(),
  }),
});

const createOrderZodSchema = z.object({
  body: z.object({
    customerName: z
      .string({
        required_error: 'Customer name is required',
      })
      .min(1)
      .max(255),
    templateId: z.string({
      required_error: 'Template ID is required',
    }),
  }),
});

export const OrderValidation = {
  createOrderZodSchema,
  updateEnhancementSchema,
};
