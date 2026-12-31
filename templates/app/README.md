# __TITLE__

Run make deps and make check-local, then set DATABASE_URL for an isolated
PostgreSQL database and run go run . to listen on loopback. Alternatively use
docker compose up --build with an external database. Do not commit credentials.
The status page has no authentication. Add access control before serving private
data. Keep /metrics separate by setting TENDSTEAD_METRICS_ADDR only on a trusted
interface. Verify backups, restore, health checks and proxy isolation before use.
