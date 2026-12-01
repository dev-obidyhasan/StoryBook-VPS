import { z } from 'zod';

const enhancementSettingsSchema = z.record(z.number().finite());

export const createPresetSchema = z.object({
  body: z.object({
    name: z.string().trim().min(1, 'Preset name is required').max(100),
    settings: enhancementSettingsSchema,
  }),
});

