import { Server } from 'http';
import app from './app';
import config from './app/config';
import { validateEnv } from './app/config/env.validation';
import logger from './utils/logger';

// ─── Validate environment on startup ─────────────────────────────
validateEnv();

async function bootstrap() {
  let server: Server;

  try {
    server = app.listen(config.port, () => {
      logger.info(`🚀 Server is running on http://localhost:${config.port}`, {
        service: 'api-server',
        event: 'SERVER_STARTED',
        port: config.port,
        environment: config.node_env,
      });
    });

    // ─── Graceful shutdown ──────────────────────────────────────
    const gracefulShutdown = (signal: string) => {
      logger.info(`${signal} received. Shutting down gracefully...`, {
        service: 'api-server',
        event: 'GRACEFUL_SHUTDOWN',
      });

      server.close(() => {
        logger.info('HTTP server closed.', {
          service: 'api-server',
          event: 'SERVER_CLOSED',
        });
        process.exit(0);
      });

      // Force exit after 10s if graceful shutdown stalls
      setTimeout(() => {
        logger.error('Forced shutdown after 10s timeout.');
        process.exit(1);
      }, 10_000);
    };

    process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
    process.on('SIGINT', () => gracefulShutdown('SIGINT'));

    // ─── Unhandled Promise Rejection ───────────────────────────
    process.on('unhandledRejection', (reason) => {
      logger.error('Unhandled Promise Rejection — shutting down server.', {
        service: 'api-server',
        event: 'UNHANDLED_REJECTION',
        reason,
      });
      server.close(() => process.exit(1));
    });

    // ─── Uncaught Exception ────────────────────────────────────
    process.on('uncaughtException', (error) => {
      logger.error('Uncaught Exception — shutting down server.', {
        service: 'api-server',
        event: 'UNCAUGHT_EXCEPTION',
        error: error.message,
        stack: error.stack,
      });
      process.exit(1);
    });
  } catch (error) {
    logger.error('Failed to start server.', {
      service: 'api-server',
      event: 'SERVER_START_FAILED',
      error,
    });
    process.exit(1);
  }
}

bootstrap();
