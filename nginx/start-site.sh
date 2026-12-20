#!/bin/sh
set -eu

PORT="${PORT:-80}"
export PORT

if [ "${METRICS_PROXY:-}" = 1 ]; then
    : "${INGEST_PORT:?INGEST_PORT is required when METRICS_PROXY=1}"
    INGEST_HOST="${INGEST_HOST:-metrics-ingest}"
    export INGEST_PORT INGEST_HOST
    envsubst '$PORT $INGEST_PORT $INGEST_HOST' \
        < /etc/nginx/site-templates/metrics.conf.template \
        > /etc/nginx/conf.d/default.conf
else
    envsubst '$PORT' \
        < /etc/nginx/site-templates/default.conf.template \
        > /etc/nginx/conf.d/default.conf
fi

# Keep the auth service private to this container and supervise both processes.
rm -f /run/site-auth/http.sock
su-exec nginx node /app/server/main.js &
auth_pid=$!
nginx -g 'daemon off;' &
nginx_pid=$!
trap 'kill "$auth_pid" "$nginx_pid" 2>/dev/null || true; wait' EXIT
trap 'exit 0' TERM INT QUIT
wait -n
exit 1
