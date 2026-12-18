#!/bin/sh
# Creates an isolated database for automated tests. Tests never touch the main database.
set -e
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<-EOSQL
  CREATE DATABASE ${POSTGRES_DB}_test;
EOSQL
