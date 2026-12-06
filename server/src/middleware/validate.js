import { badRequest } from '../utils/errors.js';

/* validate({ body, query, params }) with zod schemas. Parsed values are placed on req.valid. */
export const validate = (schemas) => (req, _res, next) => {
  req.valid = {};
  const problems = [];
  for (const part of ['params', 'query', 'body']) {
    if (!schemas[part]) continue;
    const result = schemas[part].safeParse(req[part] ?? {});
    if (result.success) req.valid[part] = result.data;
    else {
      for (const issue of result.error.issues) {
        problems.push({ field: [part === 'body' ? '' : part, ...issue.path].filter(Boolean).join('.'), message: issue.message });
      }
    }
  }
  if (problems.length) return next(badRequest('Some values are missing or invalid.', problems));
  return next();
};
