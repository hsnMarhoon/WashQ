import ApiError from '../utils/ApiError.js'

/**
 * Validate and coerce request input with zod schemas.
 * Usage: validate({ body: schema, query: schema, params: schema })
 */
export function validate(schemas) {
    return (req, _res, next) => {
        const fields = {}

        for (const key of ['params', 'query', 'body']) {
        const schema = schemas[key]
        if (!schema) continue
        const result = schema.safeParse(req[key] ?? {})
        if (!result.success) {
            for (const issue of result.error.issues) {
            const path = issue.path.length ? issue.path.join('.') : key
            if (!fields[path]) fields[path] = issue.message
            }
        } else {
            // req.query is writable in Express 4.
            req[key] = result.data
        }
        }

        if (Object.keys(fields).length) {
        return next(ApiError.validation(fields))
        }
        return next()
    }
}

export default validate
