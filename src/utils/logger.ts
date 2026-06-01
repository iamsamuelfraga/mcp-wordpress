import winston from 'winston';
import type { AppConfig } from '../config.js';

export type LogLevel = AppConfig['logLevel'];

export class Logger {
  private logger: winston.Logger;

  constructor(level: LogLevel = 'info') {
    this.logger = winston.createLogger({
      level,
      format: winston.format.combine(
        winston.format.timestamp(),
        winston.format.errors({ stack: true }),
        winston.format.json()
      ),
      transports: [
        // MCP servers MUST keep stdout clean for JSON-RPC. Everything goes to stderr.
        new winston.transports.Console({
          stderrLevels: ['error', 'warn', 'info', 'debug'],
        }),
      ],
    });
  }

  debug(message: string, meta?: Record<string, unknown>): void {
    this.logger.debug(message, meta);
  }
  info(message: string, meta?: Record<string, unknown>): void {
    this.logger.info(message, meta);
  }
  warn(message: string, meta?: Record<string, unknown>): void {
    this.logger.warn(message, meta);
  }
  error(message: string, meta?: Record<string, unknown>): void {
    this.logger.error(message, meta);
  }
  child(meta: Record<string, unknown>): Logger {
    const childLogger = new Logger(this.logger.level as LogLevel);
    childLogger.logger = this.logger.child(meta);
    return childLogger;
  }
}
