#!/bin/sh
set -eu

if [ ! -f /home/node/.n8n/.course-installed ]; then
  umask 077
  credentials=$(mktemp)
  trap 'rm -f "$credentials"' EXIT
  node -e 'process.stdout.write(JSON.stringify([{
    id: "CoursePostgres01",
    name: "PostgreSQL курса",
    type: "postgres",
    data: {
      host: "postgres", database: "course", user: "course",
      password: process.env.COURSE_DB_PASSWORD, port: 5432,
      ssl: "disable", allowUnauthorizedCerts: false, sshTunnel: false
    }
  }]))' > "$credentials"
  n8n import:credentials --input="$credentials"
  n8n import:workflow --separate --input=/course-workflows
  touch /home/node/.n8n/.course-installed
  rm -f "$credentials"
  trap - EXIT
fi

exec n8n start
