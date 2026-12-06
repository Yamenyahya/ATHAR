import { AppError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';

export function notFoundHandler(req, res) {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: `No route for ${req.method} ${req.path}`, requestId: req.id } });
}

/* Translate known database errors into friendly client errors. */
function fromDatabase(err) {
  switch (err.code) {
    case '23505': return new AppError(409, 'DUPLICATE', 'That value is already in use.');
    case '23503': return new AppError(409, 'REFERENCE_ERROR', 'This record refers to something that does not exist or is still in use.');
    case '23514': return new AppError(400, 'VALIDATION_ERROR', 'One of the values is outside the allowed range.');
    case '22P02': return new AppError(400, 'VALIDATION_ERROR', 'One of the identifiers or values has the wrong format.');
    default: return null;
  }
}

/* Single place where every error becomes a response. Stack traces stay in the server log only. */
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  let appError = err instanceof AppError ? err : fromDatabase(err);
  if (!appError && err.type === 'entity.parse.failed') appError = new AppError(400, 'INVALID_JSON', 'The request body is not valid JSON.');
  if (!appError && err.type === 'entity.too.large') appError = new AppError(413, 'PAYLOAD_TOO_LARGE', 'The request body is too large.');

  if (appError) {
    return res.status(appError.status).json({
      error: { code: appError.code, message: appError.message, details: appError.details, requestId: req.id },
    });
  }

  logger.error('unhandled_error', { requestId: req.id, name: err.name, message: err.message, stack: err.stack });
  return res.status(500).json({
    error: { code: 'INTERNAL_ERROR', message: 'Something went wrong on our side. Please try again.', requestId: req.id },
  });
}
