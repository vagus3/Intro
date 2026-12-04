# 빌드: 저장소 루트에서  docker build -f apps/api/Dockerfile -t intro-api .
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
FROM python:3.13-slim-bookworm
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 UV_PROJECT_ENVIRONMENT=/opt/venv PATH="/opt/venv/bin:$PATH"
COPY --from=ghcr.io/astral-sh/uv:latest /uv /usr/local/bin/uv
WORKDIR /app
COPY apps/api/pyproject.toml apps/api/uv.lock ./
RUN uv sync --frozen --no-dev --extra server --no-install-project
COPY --from=rust-build /wheels /wheels
RUN uv pip install --python /opt/venv/bin/python /wheels/*.whl && rm -rf /wheels
COPY apps/api/ ./
RUN useradd --create-home --uid 10001 app \
    && DJANGO_SECRET_KEY=collectstatic-only python manage.py collectstatic --noinput
USER app
EXPOSE 8000
# 관리자 화면 정적 파일은 Granian이 직접 서빙(/static). Django는 ASGI lifespan을 쓰지 않으므로 asginl
CMD ["granian", "--interface", "asginl", "--host", "0.0.0.0", "--port", "8000", \
     "--static-path-route", "/static", "--static-path-mount", "/app/staticfiles", \
     "config.asgi:application"]
