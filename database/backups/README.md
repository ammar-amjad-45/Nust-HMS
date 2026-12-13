# Database Backups

Backups created via `.\database\scripts\db.ps1 backup` (or `./database/scripts/db.sh backup`) are saved here and ignored by `.gitignore`.

## Manual Backup
```bash
docker compose exec -T db pg_dump -U postgres -d nust_hms_dev -Fc > database/backups/nust_hms_dev_manual.dump
```

## Manual Restore (Fresh Database)
```bash
docker compose exec -T db psql -U postgres -d postgres -c "CREATE DATABASE nust_hms_restore OWNER postgres;"
docker compose exec -T db pg_restore -U postgres -d nust_hms_restore --no-owner --exit-on-error < database/backups/nust_hms_dev_manual.dump
```
