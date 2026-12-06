FROM postgres:16-alpine

COPY current-schema.sql /docker-entrypoint-initdb.d/01-schema.sql
