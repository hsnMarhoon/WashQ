export default class ApiError extends Error {
  constructor(status, message, code, details) {
    super(message)
    this.status = status
    this.code = code
    this.details = details
  }

  static badRequest(message, code = 'BAD_REQUEST') { return new this(400, message, code) }
  static unauthorized(message = 'Sign in required', code = 'UNAUTHORIZED') { return new this(401, message, code) }
  static forbidden(message = 'Access denied', code = 'FORBIDDEN') { return new this(403, message, code) }
  static notFound(message, code = 'NOT_FOUND') { return new this(404, message, code) }
  static conflict(message, code = 'CONFLICT', details) { return new this(409, message, code, details) }
  static validation(details) { return new this(422, 'Check the highlighted fields', 'VALIDATION_ERROR', details) }
}
