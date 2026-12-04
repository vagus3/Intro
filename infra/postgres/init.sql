-- 로컬 개발용 초기화. 운영에서는 IaC(Terraform 등)로 역할을 만들고 비밀번호는 시크릿 매니저에 둔다.
--
-- intro_app: 애플리케이션 접속 계정
--   NOSUPERUSER, NOBYPASSRLS  → 행 수준 보안(RLS)이 반드시 적용됨
--   CREATEDB                  → 테스트 DB 생성용(개발 환경 한정, 운영에서는 제거)
CREATE ROLE intro_app LOGIN PASSWORD 'intro_dev_pw' NOSUPERUSER NOBYPASSRLS NOCREATEROLE CREATEDB;
CREATE DATABASE intro OWNER intro_app;
