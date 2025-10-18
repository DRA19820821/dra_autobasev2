/**
 * Classes de erro customizadas para o sistema
 */

class AppError extends Error {
  constructor(message, code = 'APP_ERROR', details = {}) {
    super(message);
    this.name = this.constructor.name;
    this.code = code;
    this.details = details;
    Error.captureStackTrace(this, this.constructor);
  }
}

class ValidationError extends AppError {
  constructor(message, details = {}) {
    super(message, 'VALIDATION_ERROR', details);
  }
}

class APIError extends AppError {
  constructor(message, provider, statusCode, details = {}) {
    super(message, 'API_ERROR', { provider, statusCode, ...details });
    this.provider = provider;
    this.statusCode = statusCode;
  }
}

class RateLimitError extends AppError {
  constructor(provider, details = {}) {
    super(
      `Rate limit atingido para ${provider}`,
      'RATE_LIMIT_ERROR',
      { provider, ...details }
    );
    this.provider = provider;
  }
}

class AuthenticationError extends AppError {
  constructor(provider, details = {}) {
    super(
      `Erro de autenticação para ${provider}. Verifique a API key.`,
      'AUTHENTICATION_ERROR',
      { provider, ...details }
    );
    this.provider = provider;
  }
}

class TimeoutError extends AppError {
  constructor(operation, details = {}) {
    super(
      `Timeout na operação: ${operation}`,
      'TIMEOUT_ERROR',
      { operation, ...details }
    );
    this.operation = operation;
  }
}

class FileSystemError extends AppError {
  constructor(message, operation, details = {}) {
    super(message, 'FILESYSTEM_ERROR', { operation, ...details });
    this.operation = operation;
  }
}

class InvalidJSONError extends AppError {
  constructor(message, rawContent, details = {}) {
    super(message, 'INVALID_JSON_ERROR', { rawContent, ...details });
    this.rawContent = rawContent;
  }
}

class MaxRetriesExceededError extends AppError {
  constructor(operation, maxRetries, details = {}) {
    super(
      `Máximo de ${maxRetries} tentativas excedido para: ${operation}`,
      'MAX_RETRIES_EXCEEDED',
      { operation, maxRetries, ...details }
    );
    this.operation = operation;
    this.maxRetries = maxRetries;
  }
}

/**
 * Determina se um erro é recuperável (pode ser retentado)
 * @param {Error} error - Erro a ser analisado
 * @returns {boolean} true se o erro é recuperável
 */
function isRecoverableError(error) {
  if (error instanceof TimeoutError) return true;
  if (error instanceof APIError && error.statusCode >= 500) return true;
  return false;
}

/**
 * Determina se um erro deve abortar todo o processamento
 * @param {Error} error - Erro a ser analisado
 * @returns {boolean} true se deve abortar
 */
function shouldAbort(error) {
  if (error instanceof RateLimitError) return true;
  if (error instanceof AuthenticationError) return true;
  if (error instanceof FileSystemError && error.message.includes('disco cheio')) return true;
  return false;
}

module.exports = {
  AppError,
  ValidationError,
  APIError,
  RateLimitError,
  AuthenticationError,
  TimeoutError,
  FileSystemError,
  InvalidJSONError,
  MaxRetriesExceededError,
  isRecoverableError,
  shouldAbort
};