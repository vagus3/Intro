# 빌드: 저장소 루트에서  docker build -f apps/api/Dockerfile -t intro-api .
# 기반 이미지는 태그로 고정하고 Dependabot(docker)이 갱신 PR을 올린다.
# 1단계: Rust 텍스트 규칙 엔진 wheel 빌드(런타임 이미지에는 Rust가 들어가지 않음)
FROM rust:1-slim-bookworm AS rust-build
RUN apt-get update && apt-get install -y --no-install-recommends python3 python3-pip \
    && rm -rf /var/lib/apt/lists/* \
    && pip3 install --break-system-packages "maturin>=1.9.4,<2"
WORKDIR /src
COPY Cargo.toml Cargo.lock ./
COPY crates ./crates
RUN maturin build --release -m crates/textrules-py/Cargo.toml -o /wheels

# 2단계: 런타임
FROM ghcr.io/astral-sh/uv:0.13 AS uv

FROM python:3.15-slim-bookworm
ARG VERSION=dev
ARG REVISION=unknown
LABEL org.opencontainers.image.title="intro-api" \
      org.opencontainers.image.description="intro API(Django)" \
      org.opencontainers.image.source="https://github.com/vagus3/intro" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.revision="${REVISION}"
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 UV_PROJECT_ENVIRONMENT=/opt/venv PATH="/opt/venv/bin:$PATH" APP_VERSION=${VERSION}
COPY --from=uv /uv /usr/local/bin/uv
WORKDIR /app
COPY apps/api/pyproject.toml apps/api/uv.lock ./
RUN uv sync --frozen --no-dev --extra server --extra aws --no-install-project
COPY --from=rust-build /wheels /wheels
RUN uv pip install --python /opt/venv/bin/python /wheels/*.whl && rm -rf /wheels
COPY apps/api/ ./
RUN useradd --create-home --uid 10001 app \
    && DJANGO_SECRET_KEY=collectstatic-only python manage.py collectstatic --noinput
USER app
EXPOSE 8000
# 마이그레이션은 별도 1회성 실행으로 돌린다: docker run --rm intro-api python manage.py migrate
HEALTHCHECK --interval=15s --timeout=3s --start-period=15s --retries=3 \
  CMD ["python", "-c", "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/healthz', timeout=2).status == 200 else 1)"]
# 관리자 화면 정적 파일은 Granian이 직접 서빙(/static). Django는 ASGI lifespan을 쓰지 않으므로 asginl
CMD ["granian", "--interface", "asginl", "--host", "0.0.0.0", "--port", "8000", \
     "--static-path-route", "/static", "--static-path-mount", "/app/staticfiles", \
     "config.asgi:application"]
