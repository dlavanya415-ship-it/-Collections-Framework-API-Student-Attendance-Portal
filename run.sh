#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

ARTIFACT="target/student-attendance-portal-1.0.0.jar"
CONFIG_FILE="config/attendance.properties"

if ! command -v java >/dev/null 2>&1; then
  echo "Error: java (JDK 21) is not installed or not on PATH." >&2
  exit 1
fi

if ! command -v mvn >/dev/null 2>&1; then
  echo "Error: mvn (Maven 3.9+) is not installed or not on PATH." >&2
  exit 1
fi

if [[ ! -f "$CONFIG_FILE" ]]; then
  echo "Error: Missing configuration file at $CONFIG_FILE" >&2
  exit 1
fi

echo "[1/3] Running JUnit 5 tests..."
mvn -B test

echo "[2/3] Packaging executable JAR..."
mvn -B package -DskipTests

echo "[3/3] Running Student Attendance Portal..."
java -jar "$ARTIFACT" "$CONFIG_FILE"
