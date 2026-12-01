import { IPaginationOptions, IPaginationResult } from '../types';
import { PAGINATION } from '../constants';

const calculatePagination = (options: IPaginationOptions): IPaginationResult => {
  const page = Number(options.page) || PAGINATION.DEFAULT_PAGE;
  const rawLimit = Number(options.limit) || PAGINATION.DEFAULT_LIMIT;
  const limit = Math.min(rawLimit, PAGINATION.MAX_LIMIT);
  const skip = (page - 1) * limit;
  const sortBy = options.sortBy || 'createdAt';
  const sortOrder = options.sortOrder || 'desc';

  return { page, limit, skip, sortBy, sortOrder };
};

export const paginationHelper = {
  calculatePagination,
};
