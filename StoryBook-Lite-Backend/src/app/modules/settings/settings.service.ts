import { prisma } from '../../shared/prisma';
import { createLogger } from '../../../utils/logger';
import config from '../../config';

const logger = createLogger('settings-service');

export const SETTINGS_KEYS = {
  STORAGE_ADAPTER: 'storage_adapter',
} as const;

const getAllSettings = async () => {
  const settings = await prisma.systemSettings.findMany({ orderBy: { key: 'asc' } });
  const result: Record<string, string> = {
    [SETTINGS_KEYS.STORAGE_ADAPTER]: config.storage_adapter,
  };
  settings.forEach((setting) => {
    result[setting.key] = setting.value;
  });
  return result;
};

const getSetting = async (key: string): Promise<string | null> => {
  const setting = await prisma.systemSettings.findUnique({ where: { key } });
  if (setting) return setting.value;

  switch (key) {
    case SETTINGS_KEYS.STORAGE_ADAPTER:
      return config.storage_adapter;
    default:
      return null;
  }
};

const updateSetting = async (key: string, value: string, userId: string) => {
  const updated = await prisma.systemSettings.upsert({
    where: { key },
    update: { value },
    create: { key, value },
  });

  try {
    await prisma.auditLog.create({
      data: {
        userId,
        action: 'SETTING_UPDATED',
        entityType: 'SystemSettings',
        entityId: key,
        metadata: { value },
      },
    });
  } catch (err) {
    logger.error('Failed to write audit log for setting update.', { error: err });
  }

  return updated;
};

export const SettingsService = {
  getAllSettings,
  getSetting,
  updateSetting,
};
