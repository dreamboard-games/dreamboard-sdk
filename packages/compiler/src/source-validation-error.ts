type JsonObject = Record<string, unknown>;

export class SourceValidationError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly details: JsonObject = {},
    cause?: unknown,
  ) {
    super(message);
    this.name = "SourceValidationError";
    if (cause instanceof Error) {
      this.cause = cause;
    }
  }
}
