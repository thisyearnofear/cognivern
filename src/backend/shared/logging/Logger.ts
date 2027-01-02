/**
 * Unified Logging System
 *
 * Centralized logging that eliminates duplication across all services.
 * Provides structured logging with consistent format and levels.
 */

import winston from "winston";
import { config } from "@backend/shared/config/index.js";
import { getRequestId } from "@backend/middleware/requestContext.js";

export type LogLevel = "error" | "warn" | "info" | "debug";

export interface LogContext {
  [key: string]: any;
}

export class Logger {
  private static processErrorHandlersInstalled = false;

  private winston: winston.Logger;
  private serviceName: string;

  constructor(
    serviceName: string,
    level: LogLevel = config.LOG_LEVEL as LogLevel,
  ) {
    this.serviceName = serviceName;
    this.winston = this.createWinstonLogger(level);
  }

  private createWinstonLogger(level: LogLevel): winston.Logger {
    const installProcessErrorHandlers = !Logger.processErrorHandlersInstalled;
    Logger.processErrorHandlersInstalled = true;
    const formats = [
      winston.format.timestamp(),
      winston.format.errors({ stack: true }),
      winston.format.json(),
    ];

    // Add colorization for development
    if (config.NODE_ENV === "development") {
      formats.unshift(winston.format.colorize());
    }

    return winston.createLogger({
      level,
      format: winston.format.combine(...formats),
      defaultMeta: {
        service: this.serviceName,
        environment: config.NODE_ENV,
        version: process.env.npm_package_version || "1.0.0",
      },
      transports: [
        // Console transport for all environments
        new winston.transports.Console({
          format:
            config.NODE_ENV === "development"
              ? winston.format.combine(
                  winston.format.colorize(),
                  winston.format.simple(),
                )
              : winston.format.json(),
        }),

        // File transports for production
        ...(config.NODE_ENV === "production"
          ? [
              new winston.transports.File({
                filename: `logs/${this.serviceName}-error.log`,
                level: "error",
                maxsize: 10 * 1024 * 1024, // 10MB
                maxFiles: 5,
              }),
              new winston.transports.File({
                filename: `logs/${this.serviceName}-combined.log`,
                maxsize: 10 * 1024 * 1024, // 10MB
                maxFiles: 5,
              }),
            ]
          : []),
      ],

      // Handle uncaught exceptions and rejections once per process, not once per service logger.
      ...(installProcessErrorHandlers
        ? {
            exceptionHandlers: [
              new winston.transports.File({
                filename: `logs/${this.serviceName}-exceptions.log`,
              }),
            ],
            rejectionHandlers: [
              new winston.transports.File({
                filename: `logs/${this.serviceName}-rejections.log`,
              }),
            ],
          }
        : {}),
    });
  }

  /**
   * Log error message
   */
  error(message: string, context?: any): void {
    if (context instanceof Error) {
      this.winston.error(message, {
        error: {
          message: context.message,
          stack: context.stack,
          name: context.name,
        },
      });
    } else {
      this.winston.error(message, context);
    }
  }

  /**
   * Log warning message
   */
  warn(message: string, context?: any): void {
    this.winston.warn(message, context);
  }

  /**
   * Log info message
   */
  info(message: string, context?: any): void {
    this.winston.info(message, context);
  }

  /**
   * Log debug message
   */
  debug(message: string, context?: any): void {
    this.winston.debug(message, context);
  }

  /**
   * Create child logger with additional context
   */
  child(context: LogContext): Logger {
    const childLogger = new Logger(this.serviceName);
    childLogger.winston = this.winston.child(context);
    return childLogger;
  }

  /**
   * Log HTTP request
   */
  logRequest(req: any, res: any, duration: number): void {
    this.info("HTTP Request", {
      method: req.method,
      url: req.url,
      statusCode: res.statusCode,
      duration,
      userAgent: req.get("User-Agent"),
      ip: req.ip,
    });
  }

  /**
   * Log database query
   */
  logQuery(query: string, duration: number, params?: any[]): void {
    this.debug("Database Query", {
      query: query.substring(0, 200), // Truncate long queries
      duration,
      paramCount: params?.length || 0,
    });
  }

  /**
   * Log API call
   */
  logApiCall(
    service: string,
    endpoint: string,
    duration: number,
    success: boolean,
  ): void {
    this.info("External API Call", {
      service,
      endpoint,
      duration,
      success,
    });
  }

  /**
   * Log trading action
   */
  logTradingAction(
    action: string,
    symbol: string,
    quantity: number,
    price: number,
  ): void {
    this.info("Trading Action", {
      action,
      symbol,
      quantity,
      price,
      value: quantity * price,
    });
  }

  /**
   * Log governance action
   */
  logGovernanceAction(
    agentId: string,
    action: string,
    outcome: string,
    riskLevel: string,
  ): void {
    this.info("Governance Action", {
      agentId,
      action,
      outcome,
      riskLevel,
    });
  }

  /**
   * Log performance metrics
   */
  logMetrics(metrics: Record<string, number>): void {
    this.info("Performance Metrics", metrics);
  }

  /**
   * Merge the active requestId (from AsyncLocalStorage) into the meta payload.
   * Falls back gracefully when no request context is active.
   */
  private withContext(extra?: any): any {
    const requestId = getRequestId();
    if (!requestId && !extra) return undefined;
    return { ...(extra ?? {}), ...(requestId ? { requestId } : {}) };
  }

  infoCtx(message: string, extra?: any): void {
    this.winston.info(message, this.withContext(extra));
  }

  warnCtx(message: string, extra?: any): void {
    this.winston.warn(message, this.withContext(extra));
  }

  errorCtx(message: string, extra?: any): void {
    this.winston.error(message, this.withContext(extra));
  }

  debugCtx(message: string, extra?: any): void {
    this.winston.debug(message, this.withContext(extra));
  }
}

// Create default logger instance
export const defaultLogger = new Logger(
  "cognivern",
  config.LOG_LEVEL as LogLevel,
);

// Export convenience functions for backward compatibility
export const logger = {
  error: (message: string, context?: any) =>
    defaultLogger.error(message, context),
  warn: (message: string, context?: any) =>
    defaultLogger.warn(message, context),
  info: (message: string, context?: any) =>
    defaultLogger.info(message, context),
  debug: (message: string, context?: any) =>
    defaultLogger.debug(message, context),
  infoCtx: (message: string, context?: any) =>
    defaultLogger.infoCtx(message, context),
  warnCtx: (message: string, context?: any) =>
    defaultLogger.warnCtx(message, context),
  errorCtx: (message: string, context?: any) =>
    defaultLogger.errorCtx(message, context),
  debugCtx: (message: string, context?: any) =>
    defaultLogger.debugCtx(message, context),
};
