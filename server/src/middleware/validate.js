import { badRequest } from '../utils/httpError.js';

// Validates req.body, req.query or req.params against a zod schema and replaces it with the parsed value.
export function validate(schema, source = 'body') {
  return (req, res, next) => {
    const result = schema.safeParse(req[source]);
    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      }));
      return next(badRequest('Validation failed', details));
    }
    req[source] = result.data;
    return next();
  };
}
