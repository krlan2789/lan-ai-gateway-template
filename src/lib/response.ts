/**
 * Standard API Response helpers as per Project Rules.
 */

export type PaginationMeta = {
  currentPage: number;
  totalPages: number;
  totalItems: number;
  itemsPerPage: number;
};

export type ApiResponse<T = any> = {
  success: boolean;
  message: string;
  data?: T;
  pagination?: PaginationMeta;
  errors?: any;
};

/**
 * Returns a successful response object.
 */
export const successResponse = <T>(message: string, data?: T, pagination?: PaginationMeta): ApiResponse<T> => {
  return {
    success: true,
    message,
    data,
    ...(pagination && { pagination }),
  };
};

/**
 * Returns an error response object.
 */
export const errorResponse = (message: string, errors?: any): ApiResponse => {
  return {
    success: false,
    message,
    errors,
  };
};