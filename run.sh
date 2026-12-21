#!/usr/bin/env bash
set -euo pipefail

# One-command build, test, and run script for Food Delivery Tracker (Java 21 / Spring Boot 3.4+)
# Usage:
#   ./run.sh                Build, run full test suite (incl. 35k benchmark), and start server
#   ./run.sh --test-only    Build and run JUnit 5 + MockMvc tests only
#   ./run.sh --skip-tests   Package without tests and start server
#   ./run.sh --port 9090    Override HTTP server port

PORT="${SERVER_PORT:-8080}"
MODE="all"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --test-only)
      MODE="test"
      shift
      ;;
    --skip-tests)
      MODE="skip-tests"
      shift
      ;;
    --port)
      PORT="$2"
      shift 2
      ;;
    -h|--help)
      sed -n '3,9p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 2
      ;;
  esac
done

command -v java >/dev/null 2>&1 || { echo "Error: Java 21+ is required but not installed." >&2; exit 1; }
command -v mvn >/dev/null 2>&1 || { echo "Error: Maven 3.9+ is required but not installed." >&2; exit 1; }

JAVA_MAJOR="$(java -version 2>&1 | awk -F '"' '/version/ {print $2}' | awk -F '.' '{print $1}')"
if [[ "${JAVA_MAJOR}" -lt 21 ]]; then
  echo "Error: Java 21 or newer is required (detected Java ${JAVA_MAJOR})." >&2
  exit 1
fi

echo "==> Food Delivery Tracker — Java ${JAVA_MAJOR} | Mode: ${MODE} | Port: ${PORT}"

case "${MODE}" in
  test)
    mvn -B clean verify
    echo "==> All tests and benchmarks passed."
    ;;
  skip-tests)
    mvn -B clean package -DskipTests
    echo "==> Starting Spring Boot server on http://localhost:${PORT}"
    exec java -jar target/food-delivery-tracker-1.0.0.jar --server.port="${PORT}"
    ;;
  all)
    mvn -B clean verify
    echo "==> Verification complete. Starting Spring Boot server on http://localhost:${PORT}"
    exec java -jar target/food-delivery-tracker-1.0.0.jar --server.port="${PORT}"
    ;;
esac
