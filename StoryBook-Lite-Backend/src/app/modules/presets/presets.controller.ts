import { Response } from 'express';
import httpStatus from 'http-status';
import { AuthenticatedRequest } from '../../types';
import catchAsync from '../../shared/catchAsync';
import sendResponse from '../../shared/sendResponse';
import { PresetsService } from './presets.service';

const listPresets = catchAsync(async (_req: AuthenticatedRequest, res: Response) => {
  const presets = await PresetsService.listPresets();
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Presets fetched successfully.',
    data: presets,
  });
});

const createPreset = catchAsync(async (req: AuthenticatedRequest, res: Response) => {
  const preset = await PresetsService.createPreset(
    req.body.name,
    req.body.settings,
    req.user!.userId,
  );
  sendResponse(res, {
    statusCode: httpStatus.CREATED,
    success: true,
    message: 'Preset created successfully.',
    data: preset,
  });
});

const deletePreset = catchAsync(async (req: AuthenticatedRequest, res: Response) => {
  await PresetsService.deletePreset(req.params.id);
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Preset deleted successfully.',
    data: null,
  });
});

export const PresetsController = { listPresets, createPreset, deletePreset };

