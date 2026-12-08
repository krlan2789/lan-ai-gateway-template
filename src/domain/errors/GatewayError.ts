/**
 * Base domain error for the AI Gateway feature.
 * All gateway domain errors extend this class.
 */
export class GatewayError extends Error {
  constructor(
    public override message: string,
    public statusCode: number = 500,
    public code: string = "INTERNAL_ERROR"
  ) {
    super(message);
    this.name = "GatewayError";
  }
}