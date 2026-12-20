#!/bin/sh
set -eu

PORT="${PORT:-80}"
export PORT

# Resolve the issuer on demand so a DNS outage cannot block the portfolio.
DNS_SERVERS=$(awk '$1 == "nameserver" {print ($2 ~ /:/ ? "[" $2 "]" : $2)}' /etc/resolv.conf)
export DNS_SERVERS="${DNS_SERVERS:-127.0.0.1}"
envsubst '$DNS_SERVERS' \
    < /etc/nginx/site-templates/oidc.conf.template \
    > /etc/nginx/oidc.conf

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

exec nginx -g 'daemon off;'
