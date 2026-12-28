#!/bin/sh
set -eu

PLAIN_IMAGE="site-image-verify:plain-$$"
METRICS_IMAGE="site-image-verify:metrics-$$"
PLAIN_CONTAINER="site-verify-plain-$$"
MISSING_CONTAINER="site-verify-missing-$$"
PROXY_CONTAINER="site-verify-proxy-$$"
MISSING_STDERR="${TMPDIR:-/tmp}/site-verify-missing-$$.stderr"
# Railway injects PORT=8080. Listen on that port so absolute redirects would
# leak http://host:8080 if absolute_redirect were left at the nginx default.
SITE_ORIGIN="http://127.0.0.1:8080"

cleanup() {
    docker rm -f "$PLAIN_CONTAINER" "$MISSING_CONTAINER" "$PROXY_CONTAINER" >/dev/null 2>&1 || true
    rm -f "$MISSING_STDERR"
    docker rmi "$PLAIN_IMAGE" "$METRICS_IMAGE" >/dev/null 2>&1 || true
}
trap cleanup EXIT HUP INT TERM

fail() {
    echo "verify-site-image: $*" >&2
    exit 1
}

docker build -t "$PLAIN_IMAGE" .
docker build --build-arg ENABLE_METRICS=1 -t "$METRICS_IMAGE" .

# The public portfolio must start without access to the identity provider.
docker run -d --network none -e PORT=8080 --name "$PLAIN_CONTAINER" "$PLAIN_IMAGE" >/dev/null

ready=0
i=0
while [ "$i" -lt 30 ]; do
    if docker exec "$PLAIN_CONTAINER" test -S /run/site-auth/http.sock && \
        docker exec "$PLAIN_CONTAINER" wget -q -O - "$SITE_ORIGIN"/ >/dev/null 2>&1; then
        ready=1
        break
    fi
    i=$((i + 1))
    sleep 1
done
[ "$ready" -eq 1 ] || fail "plain container did not become ready"

home_response=$(docker exec "$PLAIN_CONTAINER" wget -S -O - "$SITE_ORIGIN"/ 2>&1) || fail "GET / failed"
echo "$home_response" | grep -Eq 'HTTP/[0-9.]+ 200' || fail "GET / did not return 200"
echo "$home_response" | grep -q '<!doctype html' || fail "GET / did not return SPA HTML"

sitemap_response=$(docker exec "$PLAIN_CONTAINER" wget -S -O - "$SITE_ORIGIN"/sitemap.xml 2>&1) || fail "GET /sitemap.xml failed"
echo "$sitemap_response" | grep -Eq 'HTTP/[0-9.]+ 200' || fail "GET /sitemap.xml did not return 200"
echo "$sitemap_response" | grep -Eiq 'Content-Type: (application|text)/xml' || fail "GET /sitemap.xml did not return an XML content type"
echo "$sitemap_response" | grep -q '<urlset ' || fail "GET /sitemap.xml did not return sitemap XML"
echo "$sitemap_response" | grep -q '<!doctype html' && fail "GET /sitemap.xml fell back to SPA HTML"

robots_response=$(docker exec "$PLAIN_CONTAINER" wget -S -O - "$SITE_ORIGIN"/robots.txt 2>&1) || fail "GET /robots.txt failed"
echo "$robots_response" | grep -Eq 'HTTP/[0-9.]+ 200' || fail "GET /robots.txt did not return 200"
echo "$robots_response" | grep -q 'Sitemap: https://josemleon.com/sitemap.xml' || fail "GET /robots.txt did not reference the sitemap"
echo "$robots_response" | grep -q '<!doctype html' && fail "GET /robots.txt fell back to SPA HTML"

assert_redirect() {
    container="$1"
    path="$2"
    expected="$3"
    response=$(docker exec "$container" wget -S --max-redirect=0 -O - "${SITE_ORIGIN}${path}" 2>&1 || true)
    echo "$response" | grep -Eq 'HTTP/[0-9.]+ 301' || fail "GET ${path} did not return 301"
    location=$(echo "$response" | tr -d '\r' | awk 'tolower($1) == "location:" { print $2; exit }')
    [ -n "$location" ] || fail "GET ${path} did not send a Location header"
    [ "$location" = "$expected" ] || fail "GET ${path} redirected to ${location}, expected relative ${expected}"
    echo "$location" | grep -Eq '^[a-zA-Z][a-zA-Z0-9+.-]*:' && fail "GET ${path} Location ${location} included a scheme"
    echo "$location" | grep -q ':8080' && fail "GET ${path} Location ${location} included port 8080"
}
assert_redirect "$PLAIN_CONTAINER" /Blog /articles
assert_redirect "$PLAIN_CONTAINER" /blog/ /articles
assert_redirect "$PLAIN_CONTAINER" /Blog/travel /articles
assert_redirect "$PLAIN_CONTAINER" /Blog/git-ten-commandments /articles/git-ten-commandments
assert_redirect "$PLAIN_CONTAINER" /BLOG/Git-Ten-Commandments /articles/git-ten-commandments
assert_redirect "$PLAIN_CONTAINER" /blog/let-the-event-pick-the-destination/ /articles/let-the-event-pick-the-destination
assert_redirect "$PLAIN_CONTAINER" '/Blog/git-ten-commandments?utm=1' '/articles/git-ten-commandments?utm=1'

article_response=$(docker exec "$PLAIN_CONTAINER" wget -S -O - "$SITE_ORIGIN"/articles/git-ten-commandments 2>&1) || fail "GET /articles/git-ten-commandments failed"
echo "$article_response" | grep -Eq 'HTTP/[0-9.]+ 200' || fail "GET /articles/git-ten-commandments did not return 200"

callback=$(docker exec "$PLAIN_CONTAINER" wget -q -O - "${SITE_ORIGIN}/callback?code=test") || fail "GET /callback failed"
echo "$callback" | grep -q '<!doctype html' || fail "GET /callback did not return SPA HTML"
docker logs "$PLAIN_CONTAINER" 2>&1 | grep -q 'code=test' && fail "callback code entered the access log"

token_response=$(docker exec "$PLAIN_CONTAINER" wget -S -O - "$SITE_ORIGIN"/oidc/token 2>&1 || true)
echo "$token_response" | grep -Eq 'HTTP/[0-9.]+ 405' || fail "token handler did not reject GET with 405"

check_auth() {
    login=$(docker exec "$1" wget -S -O - --post-data="grant_type=invalid" "$SITE_ORIGIN"/oidc/token 2>&1 || true)
    echo "$login" | grep -Eq 'HTTP/[0-9.]+ 400' || fail "invalid token request was not rejected"
    session=$(docker exec "$1" wget -S -O - --post-data="id_token=invalid&access_token=invalid" "$SITE_ORIGIN"/oidc/session 2>&1 || true)
    echo "$session" | grep -Eq 'HTTP/[0-9.]+ 401' || fail "invalid session was not rejected"
}
check_auth "$PLAIN_CONTAINER"

metrics_response=$(docker exec "$PLAIN_CONTAINER" wget -S --post-data="{}" -O - "$SITE_ORIGIN"/metrics 2>&1 || true)
echo "$metrics_response" | grep -Eq 'HTTP/[0-9.]+ (404|405)' || fail "plain POST /metrics was not rejected as a local route"
echo "$metrics_response" | grep -q 'HTTP/[0-9.]+ 502' && fail "plain POST /metrics was proxied"

if docker run --name "$MISSING_CONTAINER" -e METRICS_PROXY=1 "$PLAIN_IMAGE" 2>"$MISSING_STDERR"; then
    fail "missing INGEST_PORT container unexpectedly started"
fi
grep -q 'INGEST_PORT is required' "$MISSING_STDERR" || fail "missing INGEST_PORT error was not reported"

docker run -d --name "$PROXY_CONTAINER" \
    --add-host metrics-ingest:127.0.0.1 \
    -e PORT=8080 -e METRICS_PROXY=1 -e INGEST_PORT=9091 "$METRICS_IMAGE" >/dev/null
proxy_config=''
i=0
while [ "$i" -lt 30 ]; do
    if docker exec "$PROXY_CONTAINER" test -S /run/site-auth/http.sock && \
        proxy_config=$(docker exec "$PROXY_CONTAINER" cat /etc/nginx/conf.d/default.conf 2>/dev/null); then
        break
    fi
    i=$((i + 1))
    sleep 1
done
[ "$(docker inspect -f '{{.State.Running}}' "$PROXY_CONTAINER")" = true ] || fail "proxy container did not stay up"
echo "$proxy_config" | grep -q 'proxy_pass http://metrics-ingest:9091/metrics' || fail "proxy config was not rendered correctly"
echo "$proxy_config" | grep -q 'absolute_redirect off;' || fail "proxy config did not disable absolute redirects"
assert_redirect "$PROXY_CONTAINER" /Blog/git-ten-commandments /articles/git-ten-commandments
check_auth "$PROXY_CONTAINER"

# Bundle assertions: the default build must contain no web-vitals code, the
# metrics-enabled build must contain it. Markers are string literals that
# survive minification.
docker run --rm "$PLAIN_IMAGE" sh -c 'ls /usr/share/nginx/html/assets/*.js >/dev/null' \
    || fail "no JS assets found to assert against"
for marker in 'largest-contentful-paint' 'back-forward-cache'; do
    if docker run --rm "$PLAIN_IMAGE" grep -rq "$marker" /usr/share/nginx/html/assets; then
        fail "default bundle contains $marker"
    fi
    docker run --rm "$METRICS_IMAGE" grep -rq "$marker" /usr/share/nginx/html/assets \
        || fail "metrics bundle missing $marker"
done

echo "verify-site-image: passed"
