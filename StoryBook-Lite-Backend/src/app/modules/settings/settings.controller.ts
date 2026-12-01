import { Response } from 'express';
import httpStatus from 'http-status';
import { AuthenticatedRequest } from '../../types';
import { SettingsService } from './settings.service';
import catchAsync from '../../shared/catchAsync';
import sendResponse from '../../shared/sendResponse';

const getSettings = catchAsync(async (req: AuthenticatedRequest, res: Response) => {
  const settings = await SettingsService.getAllSettings();

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Settings fetched successfully.',
    data: settings,
  });
});

const updateSetting = catchAsync(async (req: AuthenticatedRequest, res: Response) => {
  const { key, value } = req.body;
  const userId = req.user?.userId ?? 'unknown';

  const result = await SettingsService.updateSetting(key, value, userId);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Setting updated successfully.',
    data: result,
  });
});

export const SettingsController = {
  getSettings,
  updateSetting,
};
