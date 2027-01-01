#!/usr/bin/env bash
# Starts a built image on an empty Postgres, as production does, and logs in through two proxies.
# Usage: tools/check-image.sh <image>
set -euo pipefail

image=$1
name=makron-check-$$
dir=$(mktemp -d)
cleanup() {
  status=$?
  if [ $status -ne 0 ]; then docker logs "$name" 2>&1 | tail -40 || true; fi
  docker rm -f -v "$name" "$name-pg" >/dev/null 2>&1 || true
  docker network rm "$name" >/dev/null 2>&1 || true
  docker volume rm "$name" >/dev/null 2>&1 || true
  rm -rf "$dir"
  exit $status
}
trap cleanup EXIT

openssl req -x509 -newkey rsa:2048 -nodes -subj /CN=check -keyout "$dir/key.pem" -out "$dir/cert.pem" 2>/dev/null
openssl pkcs12 -export -inkey "$dir/key.pem" -in "$dir/cert.pem" -out "$dir/keys.pfx" -passout pass:check
# A volume, and not the folder itself: Docker on a Mac does not show every file to every user.
docker run --rm -i -v "$name:/keys" --user 0 --entrypoint sh "$image" \
  -c 'cat > /keys/keys.pfx && chmod 644 /keys/keys.pfx' <"$dir/keys.pfx"

fail() { echo "✗ $1" >&2; exit 1; }

# Without its settings the server must stop, or nothing would start it again.
docker run -d --name "$name" "$image" >/dev/null
for _ in $(seq 20); do
  [ "$(docker inspect -f '{{.State.Running}}' "$name")" = false ] && break
  sleep 1
done
[ "$(docker inspect -f '{{.State.Running}}' "$name")" = false ] || fail 'a server that crashed keeps running'
docker rm "$name" >/dev/null

docker network create "$name" >/dev/null
docker run -d --name "$name-pg" --network "$name" -e POSTGRES_PASSWORD=check postgres:18 >/dev/null
for _ in $(seq 60); do
  docker exec "$name-pg" pg_isready -q -h 127.0.0.1 && break
  sleep 1
done

options=(--network "$name" -v "$name:/keys:ro"
  -e "ConnectionStrings__makron=Host=$name-pg;Database=postgres;Username=postgres;Password=check"
  -e KeyCertificate__Path=/keys/keys.pfx -e KeyCertificate__Password=check -e Proxies=2)

echo 'a long password' | docker run -i --rm "${options[@]}" "$image" \
  create-admin --company Check --email check@example.com --name Check >/dev/null
docker run -d --name "$name" "${options[@]}" -p 127.0.0.1::8080 "$image" >/dev/null
url=http://$(docker port "$name" 8080)
curl -fsS --retry 30 --retry-delay 1 --retry-all-errors -o /dev/null "$url/api/health"

[ "$(docker exec "$name" id -u)" != 0 ] || fail 'the server runs as root'
page=$(curl -fsS "$url/")
script=$(grep -o '/assets/[^"]*\.js' <<<"$page" | head -1) || fail 'the front page is not the client'
curl -fsS -o /dev/null "$url$script"
login=$(curl -fsS -i -H 'Content-Type: application/json' \
  -H 'X-Forwarded-For: 203.0.113.7, 10.0.0.1' -H 'X-Forwarded-Proto: https' \
  -d '{"email":"check@example.com","password":"a long password"}' "$url/api/login")
grep -qi '^set-cookie:.*; secure' <<<"$login" || fail 'the session cookie is not Secure'
echo "✓ $image serves the client and logs in"
