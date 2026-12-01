#!/usr/bin/env bash
set -Eeuo pipefail
cd /opt/storybook
docker compose -p storybook exec -T postgres sh -c \
  'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1' <<'SQL'
SELECT current_database(), current_user, version();
SELECT schemaname, tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename;
SELECT conrelid::regclass AS table_name, conname, contype FROM pg_constraint WHERE connamespace = 'public'::regnamespace ORDER BY 1,2;
SELECT schemaname, tablename, indexname FROM pg_indexes WHERE schemaname = 'public' ORDER BY 2,3;
SELECT 'users' AS table_name, count(*) FROM users
UNION ALL SELECT 'book_templates', count(*) FROM book_templates
UNION ALL SELECT 'template_pages', count(*) FROM template_pages
UNION ALL SELECT 'orders', count(*) FROM orders
UNION ALL SELECT 'image_enhancement_presets', count(*) FROM image_enhancement_presets
UNION ALL SELECT 'audit_logs', count(*) FROM audit_logs;
SQL
