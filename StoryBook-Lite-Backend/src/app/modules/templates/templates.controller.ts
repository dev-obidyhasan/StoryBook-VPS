import { Response } from 'express';
import httpStatus from 'http-status';
import { AuthenticatedRequest, IPaginationOptions } from '../../types';
import { TemplateService } from './templates.service';
import catchAsync from '../../shared/catchAsync';
import sendResponse from '../../shared/sendResponse';
import { TemplateStatus } from '@prisma/client';

const pick = <T extends Record<string, unknown>, K extends keyof T>(obj: T, keys: K[]): Pick<T, K> => {
  const finalObj: any = {};
  for (const key of keys) {
    if (obj && Object.hasOwnProperty.call(obj, key)) {
      finalObj[key] = obj[key];
    }
  }
  return finalObj;
};

const createTemplate = catchAsync(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user?.userId ?? 'unknown';
  const result = await TemplateService.createTemplate(req.body, userId);

  sendResponse(res, {
    statusCode: httpStatus.CREATED,
    success: true,
    message: 'Template created successfully.',
    data: result,
  });
});

const getTemplates = catchAsync(async (req: AuthenticatedRequest, res: Response) => {
  const filters = pick(req.query as Record<string, unknown>, ['status']) as { status?: TemplateStatus };
  const paginationOptions = pick(req.query as Record<string, unknown>, ['page', 'limit', 'sortBy', 'sortOrder']) as unknown as IPaginationOptions;

  const result = await TemplateService.getTemplates(filters, paginationOptions);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Templates fetched successfully.',
    meta: result.meta,
    data: result.templates,
  });
});

const getTemplateById = catchAsync(async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const result = await TemplateService.getTemplateById(id);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Template fetched successfully.',
    data: result,
  });
});

const updateTemplate = catchAsync(async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const userId = req.user?.userId ?? 'unknown';

  const result = await TemplateService.updateTemplate(id, req.body, userId);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Template updated successfully.',
    data: result,
  });
});

const deleteTemplate = catchAsync(async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const userId = req.user?.userId ?? 'unknown';

  await TemplateService.deleteTemplate(id, userId);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Template deleted successfully.',
    data: null,
  });
});

const updateTemplatePages = catchAsync(async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const { pages } = req.body;
  const userId = req.user?.userId ?? 'unknown';

  const result = await TemplateService.updateTemplatePages(id, pages, userId);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Template pages updated successfully.',
    data: result,
  });
});

const getActiveTemplates = catchAsync(async (req: AuthenticatedRequest, res: Response) => {
  const result = await TemplateService.getActiveTemplates();
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Active templates fetched successfully.',
    data: result,
  });
});

export const TemplateController = {
  createTemplate,
  getTemplates,
  getTemplateById,
  updateTemplate,
  deleteTemplate,
  updateTemplatePages,
  getActiveTemplates,
};
