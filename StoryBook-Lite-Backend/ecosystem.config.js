/**
 * PM2 Ecosystem Config
 * SRD Section 37.1 — MVP Deployment
 *
 * Usage:
 *   pm2 start ecosystem.config.js           # Start all
 *   pm2 start ecosystem.config.js --env production
 *   pm2 stop all
 *   pm2 logs
 *   pm2 monit
 */

module.exports = {
  apps: [
    // ─── API Server ──────────────────────────────────────────────
    {
      name: 'api-server',
      script: './src/server.ts',
      interpreter: 'node',
      interpreter_args: '-r ts-node/register',
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: '512M',
      env: {
        NODE_ENV: 'development',
        PORT: 5000,
      },
      env_production: {
        NODE_ENV: 'production',
        PORT: 5000,
      },
      error_file: './logs/api-error.log',
      out_file: './logs/api-out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
    },
  ],
};
