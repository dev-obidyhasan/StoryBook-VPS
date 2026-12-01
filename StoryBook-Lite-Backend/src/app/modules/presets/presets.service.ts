import { Prisma } from '@prisma/client';
import { prisma } from '../../shared/prisma';
import { ForbiddenError, NotFoundError } from '../../../utils/errors';

const listPresets = async () =>
  prisma.imageEnhancementPreset.findMany({
    orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
  });

const createPreset = async (
  name: string,
  settings: Record<string, number>,
  userId: string,
) =>
  prisma.imageEnhancementPreset.create({
    data: {
      name: name.trim(),
      settings: settings as Prisma.InputJsonValue,
      createdById: userId,
    },
  });

const deletePreset = async (id: string) => {
  const preset = await prisma.imageEnhancementPreset.findUnique({ where: { id } });

  if (!preset) throw new NotFoundError('Preset not found.');
  if (preset.isSystem) throw new ForbiddenError('System presets cannot be deleted.');

  await prisma.imageEnhancementPreset.delete({ where: { id } });
};

export const PresetsService = { listPresets, createPreset, deletePreset };

