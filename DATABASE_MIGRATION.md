# Neon to VPS PostgreSQL migration

## Safety rules

Keep Neon writable and Vercel active until VPS acceptance. Do not use `prisma migrate reset`, `prisma db push --force-reset`, `pg_restore --clean`, or `dropdb`. The included restore deliberately fails on conflicts and is intended for a new empty database.

## Backup

Use the Neon direct connection string (not its pooler) from a trusted machine with PostgreSQL 16 client tools:

```bash
export NEON_DATABASE_URL='postgresql://...'
cd /opt/storybook
bash scripts/neon-backup.sh
unset NEON_DATABASE_URL
```

Copy the `.dump` and `.sha256` to a second protected location and run `sha256sum -c file.dump.sha256`.

## Restore rehearsal

1. Configure `.env`; start only PostgreSQL: `docker compose -p storybook up -d postgres`.
2. Confirm the target is new and empty: `docker compose -p storybook exec postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "\\dt"'`.
3. Restore once: `bash scripts/restore-neon.sh /opt/storybook/backups/neon-TIMESTAMP.dump`.
4. Run `docker compose -p storybook run --rm migrate`. This executes `prisma migrate deploy` only.
5. Run `bash scripts/verify-database.sh` and save its output.

Compare source and target table row counts, sequence values (if any), indexes, foreign keys, unique constraints and Prisma's `_prisma_migrations` rows. The schema uses UUID/text IDs and no application sequences, but still inspect all restored objects. Run `npx prisma migrate status` through the migration container.

## Final cutover

Choose a maintenance window. Stop writes at the old frontend, take a new final backup, recreate a fresh target volume/database if the rehearsal target received test writes, restore and re-verify. Start the apps, run acceptance tests, then switch DNS/proxy traffic. Record backup name, source/target row counts, migration status and cutover time.

## Importing the supplied JSON export instead

The repository includes an importer for the JSON export layout. The actual `data/` directory is ignored by Git because it contains password hashes, audit history and customer data. Transfer it securely to `/opt/storybook/data` with SCP/SFTP and restrict access:

```bash
sudo chown -R YOUR_DEPLOY_USER:YOUR_DEPLOY_USER /opt/storybook/data
chmod 700 /opt/storybook/data
chmod 600 /opt/storybook/data/*.json
```

Run migrations first. Then validate all JSON without writing:

```bash
cd /opt/storybook
IMPORT_DRY_RUN=true docker compose --env-file .env -p storybook -f compose.yaml \
  --profile tools run --rm import-data
```

The expected export currently contains 1 user, 18 templates, 324 pages, 536 orders, 2 presets and 2,332 audit logs. If the dry-run counts match, import once:

```bash
docker compose --env-file .env -p storybook -f compose.yaml \
  --profile tools run --rm import-data
bash scripts/verify-database.sh
```

The importer processes parent records before children, preserves IDs and timestamps, and upserts by primary key inside one transaction. It never deletes rows. Any validation, unique-key or foreign-key error rolls back the entire import. Re-running it is idempotent for the exported IDs, but it updates matching records to the JSON values. It intentionally ignores `_prisma_migrations.json`; only `prisma migrate deploy` owns that table.

## Rollback

If verification fails, route users back to Vercel and Neon. Do not attempt to merge VPS writes into Neon ad hoc. Preserve the failed VPS volume for diagnosis. See `ROLLBACK.md`.
