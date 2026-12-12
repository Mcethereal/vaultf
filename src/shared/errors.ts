export type ErrorCode =
  | 'E_BAD_INPUT'
  | 'E_UNAUTHORIZED'
  | 'E_NO_SCOPE'
  | 'E_NOT_FOUND'
  | 'E_LOCKED'
  | 'E_LOCKOUT'
  | 'E_RATE_LIMIT'
  | 'E_CONFLICT'
  | 'E_NOT_INITIALIZED'
  | 'E_ALREADY_INITIALIZED'
  | 'E_CRYPTO'
  | 'E_INTERNAL';

const STATUS: Record<ErrorCode, number> = {
  E_BAD_INPUT: 400,
  E_UNAUTHORIZED: 401,
  E_NO_SCOPE: 400,
  E_NOT_FOUND: 404,
  E_LOCKED: 423,
  E_LOCKOUT: 429,
  E_RATE_LIMIT: 429,
  E_CONFLICT: 409,
  E_NOT_INITIALIZED: 409,
  E_ALREADY_INITIALIZED: 409,
  E_CRYPTO: 400,
  E_INTERNAL: 500,
};

/** An error that is safe to show to a client. Messages never contain secret values. */
export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;

  constructor(code: ErrorCode, message: string, status?: number) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.status = status ?? STATUS[code];
  }
}

export interface PublicError {
  error: { code: string; message: string };
}

export function toPublicError(err: unknown): PublicError {
  if (err instanceof AppError) {
    return { error: { code: err.code, message: err.message } };
  }
  return { error: { code: 'E_INTERNAL', message: 'Internal error. See the app log for a redacted entry.' } };
}

export function statusForError(err: unknown): number {
  if (err instanceof AppError) return err.status;
  return 500;
}
