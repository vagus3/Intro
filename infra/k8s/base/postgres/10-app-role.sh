#!/bin/sh
# DB를 처음 만들 때(데이터 폴더가 비어 있을 때) 한 번만 실행됩니다.
# compose의 infra/postgres/init.sql과 같은 일을 하되, 앱 비밀번호를 Secret(INTRO_APP_PASSWORD)에서 받습니다.
#
# intro_app: 애플리케이션 접속 계정
#   NOSUPERUSER, NOBYPASSRLS → 행 수준 보안(RLS)이 반드시 적용됨
#   CREATEDB는 주지 않습니다(테스트 DB는 클러스터 밖에서 만듭니다).
set -eu
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres \
  -v app_password="$INTRO_APP_PASSWORD" <<'SQL'
CREATE ROLE intro_app LOGIN PASSWORD :'app_password' NOSUPERUSER NOBYPASSRLS NOCREATEROLE;
CREATE DATABASE intro OWNER intro_app;
SQL
