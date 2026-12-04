# 빌드: 저장소 루트에서  docker build -f apps/web/Dockerfile -t intro-web .
# Next.js standalone 출력(.next/standalone)만 런타임 이미지에 담는다. node_modules 전체가 들어가지 않는다.
ARG NODE_IMAGE=node:22-bookworm-slim

FROM ${NODE_IMAGE} AS deps
WORKDIR /app
COPY apps/web/package.json apps/web/package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM ${NODE_IMAGE} AS build
WORKDIR /app
# rewrites(/api/v1, /_allauth, /accounts)의 대상 주소는 빌드할 때 정해진다.
# compose와 같은 네트워크의 서비스 이름(api)이 기본값. 다른 환경은 --build-arg로 바꾼다.
ARG API_ORIGIN=http://api:8000
ARG HTTPS_ONLY=0
ENV NEXT_TELEMETRY_DISABLED=1 NEXT_STANDALONE=1 API_ORIGIN=${API_ORIGIN} HTTPS_ONLY=${HTTPS_ONLY}
COPY --from=deps /app/node_modules ./node_modules
COPY apps/web/ ./
RUN npm run build

FROM ${NODE_IMAGE}
ARG VERSION=dev
ARG REVISION=unknown
LABEL org.opencontainers.image.title="intro-web" \
      org.opencontainers.image.description="intro 웹(Next.js)" \
      org.opencontainers.image.source="https://github.com/vagus3/intro" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.revision="${REVISION}"
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0 APP_VERSION=${VERSION}
WORKDIR /app
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "server.js"]
