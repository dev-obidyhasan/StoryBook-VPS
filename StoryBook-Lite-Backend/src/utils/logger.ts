import winston from 'winston';
import config from '../app/config';

const { combine, timestamp, printf, colorize, errors } = winston.format;

// ─── Structured log format from SRD Section 25.2 ─────────────────
const structuredFormat = printf(({ level, message, timestamp, service, ...meta }) => {
  const log: Record<string, unknown> = {
    timestamp,
    level,
    service: service || 'api-server',
    message,
  };

  // Attach any extra metadata (orderId, pageNumber, event, etc.)
  if (Object.keys(meta).length > 0) {
    Object.assign(log, meta);
  }

  return JSON.stringify(log);
});

const devFormat = combine(
  colorize({ all: true }),
  timestamp({ format: 'HH:mm:ss' }),
  errors({ stack: true }),
  printf(({ level, message, timestamp, ...meta }) => {
    const metaStr = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : '';
    return `[${timestamp}] ${level}: ${message}${metaStr}`;
  }),
);

const prodFormat = combine(timestamp(), errors({ stack: true }), structuredFormat);

const logger = winston.createLogger({
  level: config.node_env === 'production' ? 'info' : 'debug',
  format: config.node_env === 'production' ? prodFormat : devFormat,
  transports: [
    new winston.transports.Console(),
    // In production, you can add File transport:
    // new winston.transports.File({ filename: 'logs/error.log', level: 'error' }),
    // new winston.transports.File({ filename: 'logs/combined.log' }),
  ],
});

// ─── Child logger factory ─────────────────────────────────────────
// Usage: const log = createLogger('ai-worker');
// log.info('job started', { orderId, pageNumber });
export const createLogger = (service: string) => logger.child({ service });

export default logger;
