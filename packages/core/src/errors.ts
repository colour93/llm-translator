export class ApplicationError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status = 500,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class ValidationError extends ApplicationError {
  constructor(message: string, details?: unknown) {
    super("VALIDATION_ERROR", message, 400, details);
  }
}

export class NotFoundError extends ApplicationError {
  constructor(entity: string, id: string) {
    super("NOT_FOUND", `${entity} '${id}' was not found`, 404);
  }
}

export class ConflictError extends ApplicationError {
  constructor(message: string) {
    super("CONFLICT", message, 409);
  }
}

export class ProviderError extends ApplicationError {
  constructor(
    code: string,
    message: string,
    public readonly retryable: boolean,
    public readonly retryAfterMs?: number,
    status = 502,
  ) {
    super(code, message, status);
  }
}

export class ProviderRateLimitError extends ProviderError {
  constructor(message: string, retryAfterMs?: number) {
    super("PROVIDER_RATE_LIMIT", message, true, retryAfterMs, 429);
  }
}

export class ProviderAuthenticationError extends ProviderError {
  constructor(message: string) {
    super("PROVIDER_AUTHENTICATION", message, false, undefined, 401);
  }
}

export class ProviderTimeoutError extends ProviderError {
  constructor(message: string) {
    super("PROVIDER_TIMEOUT", message, true, undefined, 504);
  }
}

export class StructuredOutputError extends ApplicationError {
  constructor(message: string, details?: unknown) {
    super("STRUCTURED_OUTPUT_ERROR", message, 502, details);
  }
}

export class ResourceParseError extends ApplicationError {
  constructor(message: string, details?: unknown) {
    super("RESOURCE_PARSE_ERROR", message, 400, details);
  }
}

export class JobStateError extends ConflictError {
  constructor(message: string) {
    super(message);
  }
}
