#!/usr/bin/env bash
# Create a Shopware project from scratch for working on this SDK: a running shop with demo
# data, its own git repository, and the SDK and the test fixtures installed by ah-rewire.
#
#   scripts/init-shopware-project.sh [--version <x.y.z>] [folder]
#
# Never prompts, never overwrites: it refuses an existing folder. Host needs PHP, Composer,
# Node.js, git and a running Docker (the database runs in a container).
set -euo pipefail

REPO="$(cd -P -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)"
DB_PORT="${DB_PORT:-3306}"
APP_PORT="${APP_PORT:-8000}"
VERSION=""
FOLDER=""

usage() {
  cat <<USAGE
usage: scripts/init-shopware-project.sh [--version <x.y.z>] [folder]

  --version <x.y.z>  install that Shopware version (x.y.z.* of shopware/production, or an exact
                     x.y.z.w); default: the latest stable
  folder             where to create the project; default: <repo>/shopware-project
                     (the folder must not exist)

Steps: composer create-project shopware/production, git init, database in Docker, system:install,
storefront and administration build, demo data, ah-rewire (SDK and fixtures/shopware-project/specs/).
Ports used on 127.0.0.1: database \$DB_PORT (default 3306); the shop URL is http://127.0.0.1:\$APP_PORT.
USAGE
}

while [ $# -gt 0 ]; do
  case "$1" in
    -h|--help) usage; exit 0 ;;
    --version) [ $# -ge 2 ] || { echo "error: --version needs a value" >&2; exit 2; }; VERSION="$2"; shift 2 ;;
    --version=*) VERSION="${1#--version=}"; shift ;;
    -*) echo "error: unknown option $1" >&2; usage >&2; exit 2 ;;
    *) [ -z "$FOLDER" ] || { echo "error: more than one folder given" >&2; exit 2; }; FOLDER="$1"; shift ;;
  esac
done

CONSTRAINT=""
if [ -n "$VERSION" ]; then
  if [[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then CONSTRAINT="$VERSION.*"
  elif [[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]]; then CONSTRAINT="$VERSION"
  else echo "error: --version takes x.y.z (for example 6.7.13) or x.y.z.w" >&2; exit 2; fi
fi
FOLDER="${FOLDER:-$REPO/shopware-project}"

# ---------------------------------------------------------------- preflight
# Nothing is written before every check passes; each failed check prints one message.
problems=()
problem() { problems+=("$1"); }
port_busy() { (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null; }

parent="$(dirname "$FOLDER")"
if [ -d "$parent" ]; then FOLDER="$(cd "$parent" && pwd -P)/$(basename "$FOLDER")"; else problem "parent folder does not exist: $parent"; fi
[ ! -e "$FOLDER" ] || problem "folder exists: $FOLDER - the script never overwrites; pick another folder or remove it (stop its database first: docker compose down -v)"

if ! command -v php >/dev/null 2>&1; then
  problem "PHP not found - install PHP 8.2 or newer with the extensions Shopware needs (see the Shopware system requirements)"
else
  php -r 'exit(PHP_VERSION_ID >= 80200 ? 0 : 1);' || problem "PHP $(php -r 'echo PHP_VERSION;') is too old - Shopware 6.7 needs PHP 8.2 or newer"
  missing="$(php -r 'foreach (["ctype","curl","dom","fileinfo","gd","intl","mbstring","openssl","pdo_mysql","simplexml","xml","zip"] as $e) { if (!extension_loaded($e)) echo $e, " "; }')"
  [ -z "$missing" ] || problem "PHP extension(s) missing: ${missing% } - enable them in php.ini"
  php -r '$l = trim(ini_get("memory_limit")); if ($l === "-1") exit(0); $n = (int) $l; switch (strtolower(substr($l, -1))) { case "g": $n *= 1073741824; break; case "m": $n *= 1048576; break; case "k": $n *= 1024; break; } exit($n >= 536870912 ? 0 : 1);' \
    || problem "PHP memory_limit is $(php -r 'echo ini_get("memory_limit");') - the Shopware installer needs at least 512M (php.ini or php -d memory_limit=512M)"
fi
command -v composer >/dev/null 2>&1 || problem "Composer not found - install Composer 2 (https://getcomposer.org)"
command -v node >/dev/null 2>&1 && command -v npm >/dev/null 2>&1 || problem "Node.js with npm not found - Node 20 or newer builds the storefront and administration"
command -v git >/dev/null 2>&1 || problem "git not found - the project gets its own git repository"
if ! command -v docker >/dev/null 2>&1; then
  problem "Docker not found - install Docker; the database runs in a container"
elif ! docker info >/dev/null 2>&1; then
  problem "Docker is not running - start Docker Desktop or the Docker daemon"
elif ! docker compose version >/dev/null 2>&1; then
  problem "docker compose not found - install the Docker Compose v2 plugin"
fi
port_busy "$DB_PORT" && problem "port $DB_PORT is in use - stop what listens there, or run with DB_PORT=<free port>"
port_busy "$APP_PORT" && problem "port $APP_PORT is in use - stop what listens there, or run with APP_PORT=<free port>"

if [ ${#problems[@]} -gt 0 ]; then
  echo "Preflight failed - nothing was created:" >&2
  for p in "${problems[@]}"; do echo "  - $p" >&2; done
  exit 1
fi

# ---------------------------------------------------------------- build
CREATED=0
on_exit() {
  status=$?
  if [ "$status" -ne 0 ] && [ "$CREATED" -eq 1 ]; then
    echo "" >&2
    echo "Failed (exit $status) after creating $FOLDER. To retry: (cd '$FOLDER' && docker compose down -v), remove the folder, run the script again." >&2
  fi
}
trap on_exit EXIT

step() { echo ""; echo "==> $*"; }
export COMPOSER_NO_INTERACTION=1

step "composer create-project shopware/production${CONSTRAINT:+:$CONSTRAINT} -> $FOLDER"
CREATED=1
composer create-project "shopware/production${CONSTRAINT:+:$CONSTRAINT}" "$FOLDER" --no-interaction --no-progress
cd "$FOLDER"

step "git init"
git init -q

step "database (docker compose, 127.0.0.1:$DB_PORT) and .env.local"
if [ ! -e compose.yaml ] && [ ! -e compose.yml ] && [ ! -e docker-compose.yml ] && [ ! -e docker-compose.yaml ]; then
  cat > compose.yaml <<COMPOSE
services:
    database:
        image: mariadb:11.8
        ports:
            - 127.0.0.1:${DB_PORT}:3306
        environment:
            MARIADB_DATABASE: shopware
            MARIADB_ROOT_PASSWORD: root
            MARIADB_USER: shopware
            MARIADB_PASSWORD: shopware
        volumes:
            - db-data:/var/lib/mysql:rw
        command:
            - --sql_mode=STRICT_TRANS_TABLES,NO_ZERO_IN_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION
            - --log_bin_trust_function_creators=1
            - --group_concat_max_len=320000
            - --default-time-zone=+00:00
        healthcheck:
            test: [ "CMD", "mariadb-admin", "ping", "-h", "localhost", "-proot" ]
            start_period: 10s
            start_interval: 3s
            interval: 5s
            timeout: 1s
            retries: 10
volumes:
    db-data:
COMPOSE
fi
docker compose up -d --wait database
# The compose file of shopware/production publishes the database on a random host port; read the real one.
DB_HOST_PORT="$(docker compose port database 3306 | sed 's/.*://')"
# Healthy inside the container comes before the published port answers from the host: wait for it.
for _ in $(seq 1 30); do
  php -r 'try { new PDO("mysql:host=127.0.0.1;port=" . $argv[1], "root", "root"); } catch (Throwable $e) { exit(1); }' "${DB_HOST_PORT:-$DB_PORT}" && break
  sleep 2
done
cat >> .env.local <<ENV
DATABASE_URL=mysql://root:root@127.0.0.1:${DB_HOST_PORT:-$DB_PORT}/shopware
APP_URL=http://127.0.0.1:${APP_PORT}
ENV

step "bin/console system:install --basic-setup"
bin/console system:install --create-database --basic-setup --no-interaction

step "build storefront and administration (bin/build-js.sh)"
bin/build-js.sh

step "demo data (shopware/dev-tools, framework:demodata, dal:refresh:index)"
[ -d vendor/shopware/dev-tools ] || composer require --dev shopware/dev-tools --no-interaction --no-progress
APP_ENV=prod bin/console framework:demodata
bin/console dal:refresh:index

step "ah-rewire --target $FOLDER (SDK and fixtures/shopware-project/specs/)"
node "$REPO/.claude/skills/ah-rewire/scripts/rewire.mjs" apply --target "$FOLDER"

# ---------------------------------------------------------------- versions
step "versions"
read -r KB_PKG KB_CORE < <(node -e '
const fs = require("fs"), p = require("path"), kb = process.argv[1];
const pkg = JSON.parse(fs.readFileSync(p.join(kb, "package.json"), "utf8"));
let core = "unknown";
try { core = JSON.parse(fs.readFileSync(p.join(kb, "wiki/platform/manifest.json"), "utf8")).coreVersion || core; } catch {}
console.log(pkg.version, core);
' "$REPO/sw-dev-kb-factory")
SW_VERSION="$(node -e '
const fs = require("fs");
let v = "";
try { v = JSON.parse(fs.readFileSync("vendor/shopware/core/composer.json", "utf8")).version || ""; } catch {}
if (!v) { try { const l = JSON.parse(fs.readFileSync("composer.lock", "utf8")); const c = [...(l.packages || []), ...(l["packages-dev"] || [])].find((x) => x.name === "shopware/core"); v = c ? c.version : ""; } catch {} }
console.log(v.replace(/^v/, "") || "unknown");
')"
echo "knowledge base: sw-dev-knowledge-base-mcp $KB_PKG, built from Shopware $KB_CORE"
echo "project:        Shopware $SW_VERSION"
kb_mm="$(echo "$KB_CORE" | cut -d. -f1-2)"
sw_mm="$(echo "$SW_VERSION" | cut -d. -f1-2)"
if [ "$kb_mm" != "$sw_mm" ]; then
  echo "WARNING: the knowledge base covers Shopware $kb_mm, the project runs $sw_mm - answers from the KB may not match this version until the next ingest." >&2
fi

cat <<DONE

Project ready: $FOLDER (own git repository, nothing committed)
Start the shop:  cd "$FOLDER" && symfony server:start -d --port=$APP_PORT   (Symfony CLI; storefront http://127.0.0.1:$APP_PORT, administration /admin, login admin / shopware)
Restart the coding agent sessions in $FOLDER so they load the installed skills and MCP entries.
DONE
