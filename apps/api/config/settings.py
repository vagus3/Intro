"""Django 설정.

원칙
- 모든 비밀값은 환경변수(운영: 시크릿 매니저)로 주입한다. 코드·저장소에 두지 않는다.
- 운영 기본값이 안전한 쪽(DEBUG 꺼짐, HTTPS 강제, 보안 쿠키)이 되도록 작성한다.
- 개인정보 본문은 DB에 평문으로 저장하지 않는다(intro.security.sealed 참고).
"""

import importlib.util
import os
from pathlib import Path

from django.core.exceptions import ImproperlyConfigured
from django.utils.csp import CSP

BASE_DIR = Path(__file__).resolve().parent.parent


def env(name: str, default: str | None = None) -> str | None:
    return os.environ.get(name, default)


def env_bool(name: str, default: bool = False) -> bool:
    value = os.environ.get(name)
    return default if value is None else value.strip().lower() in {"1", "true", "yes", "on"}


def env_list(name: str, default: str = "") -> list[str]:
    return [item.strip() for item in os.environ.get(name, default).split(",") if item.strip()]


# ---------------------------------------------------------------------------
# 기본
# ---------------------------------------------------------------------------
DEBUG = env_bool("DJANGO_DEBUG", False)
SECRET_KEY = env("DJANGO_SECRET_KEY") or ("dev-only-insecure-secret-key" if DEBUG else None)
if not SECRET_KEY:
    raise ImproperlyConfigured("DJANGO_SECRET_KEY 환경변수가 필요합니다(DEBUG가 꺼져 있을 때).")

ALLOWED_HOSTS = env_list("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1")
FRONTEND_URL = env("FRONTEND_URL", "http://localhost:3000")
# 관리자 경로를 추측하기 어렵게(운영에서는 VPN/IP 제한과 함께 사용)
ADMIN_URL = env("DJANGO_ADMIN_URL", "admin/")
# API 문서(Swagger UI와 openapi.json): public(누구나) | staff(관리자 계정만) | off(끔).
# 기본은 개발(DEBUG)이면 public, 아니면 staff. 그 밖의 값은 설정 오류입니다.
INTRO_API_DOCS = env("INTRO_API_DOCS", "public" if DEBUG else "staff")
if INTRO_API_DOCS not in ("public", "staff", "off"):
    raise ImproperlyConfigured("INTRO_API_DOCS는 public, staff, off 중 하나여야 합니다.")

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    # 인증: 소셜 로그인 + 이메일 코드 + 패스키(WebAuthn) + TOTP
    "allauth",
    "allauth.account",
    "allauth.socialaccount",
    "allauth.socialaccount.providers.google",
    "allauth.socialaccount.providers.kakao",
    "allauth.socialaccount.providers.naver",
    "allauth.mfa",
    "allauth.headless",
    "ninja",
    # 도메인
    "intro.accounts",
    "intro.security",
    "intro.audit",
    "intro.vault",
    "intro.applications",
    "intro.notify",
    "intro.support",
    "intro.billing",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "django.middleware.csp.ContentSecurityPolicyMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
    "allauth.account.middleware.AccountMiddleware",
    "intro.audit.middleware.RequestContextMiddleware",
]

ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"
ASGI_APPLICATION = "config.asgi.application"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
                "django.template.context_processors.csp",
            ],
        },
    }
]

# ---------------------------------------------------------------------------
# 데이터베이스
# 운영·개발 모두 PostgreSQL 권장(행 수준 보안 RLS 사용). 환경변수가 없으면 SQLite로 동작.
# 앱 접속 계정은 superuser가 아니어야 RLS가 적용됩니다(infra/postgres/init.sql 참고).
# ---------------------------------------------------------------------------
if env("POSTGRES_DB"):
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.postgresql",
            "NAME": env("POSTGRES_DB"),
            "USER": env("POSTGRES_USER"),
            "PASSWORD": env("POSTGRES_PASSWORD"),
            "HOST": env("POSTGRES_HOST", "localhost"),
            "PORT": env("POSTGRES_PORT", "5432"),
            "ATOMIC_REQUESTS": True,  # 요청 단위 트랜잭션 → RLS 컨텍스트(SET LOCAL)가 요청 안에서만 유효
            "CONN_MAX_AGE": int(env("POSTGRES_CONN_MAX_AGE", "60") or 60),
            "OPTIONS": {"sslmode": env("POSTGRES_SSLMODE", "prefer")},
        }
    }
else:
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.sqlite3",
            "NAME": BASE_DIR / "db.sqlite3",
            "ATOMIC_REQUESTS": True,
        }
    }

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
AUTH_USER_MODEL = "accounts.User"

AUTHENTICATION_BACKENDS = [
    "django.contrib.auth.backends.ModelBackend",
    "allauth.account.auth_backends.AuthenticationBackend",
]

# 비밀번호를 쓰는 경우(관리자 등) Argon2id 우선
PASSWORD_HASHERS = [
    "django.contrib.auth.hashers.Argon2PasswordHasher",
    "django.contrib.auth.hashers.PBKDF2PasswordHasher",
]
AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {
        "NAME": "django.contrib.auth.password_validation.MinimumLengthValidator",
        "OPTIONS": {"min_length": 12},
    },
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

LANGUAGE_CODE = "ko-kr"
TIME_ZONE = "Asia/Seoul"
USE_I18N = True
USE_TZ = True

STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"

# ---------------------------------------------------------------------------
# 세션·쿠키·HTTP 보안
# 브라우저는 Next.js(BFF)와 같은 출처로만 통신하고, 세션 쿠키는 HttpOnly로 JS에서 읽을 수 없다.
# ---------------------------------------------------------------------------
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SECURE = not DEBUG
SESSION_COOKIE_SAMESITE = "Lax"
SESSION_COOKIE_AGE = 60 * 60 * 8  # 8시간
SESSION_SAVE_EVERY_REQUEST = True  # 활동 기준 만료(유휴 세션 자동 종료)
CSRF_COOKIE_SECURE = not DEBUG
CSRF_COOKIE_SAMESITE = "Lax"
CSRF_TRUSTED_ORIGINS = env_list("DJANGO_CSRF_TRUSTED_ORIGINS", FRONTEND_URL or "")
# Next.js(BFF)는 rewrites로 넘길 때 사용자가 연 주소를 X-Forwarded-Host로 알려 준다.
# 소셜 로그인 콜백, 메일 속 사이트 주소, 패스키 RP ID를 그 주소 기준으로 만든다(값은 ALLOWED_HOSTS로 검증됨).
USE_X_FORWARDED_HOST = env_bool("DJANGO_USE_X_FORWARDED_HOST", True)

SECURE_SSL_REDIRECT = env_bool("DJANGO_SECURE_SSL_REDIRECT", not DEBUG)
if env_bool("DJANGO_BEHIND_PROXY", False):
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
SECURE_HSTS_SECONDS = 0 if DEBUG else 60 * 60 * 24 * 365 * 2
SECURE_HSTS_INCLUDE_SUBDOMAINS = not DEBUG
SECURE_HSTS_PRELOAD = not DEBUG
SECURE_REFERRER_POLICY = "same-origin"
SECURE_CROSS_ORIGIN_OPENER_POLICY = "same-origin"
X_FRAME_OPTIONS = "DENY"

# Django 6.0+ 내장 CSP. API 서버라 화면은 관리자 페이지 정도지만 기본을 엄격하게 둔다.
SECURE_CSP = {
    "default-src": [CSP.SELF],
    "script-src": [CSP.SELF, CSP.NONCE],
    "style-src": [CSP.SELF, CSP.UNSAFE_INLINE],
    "img-src": [CSP.SELF, "data:"],
    "object-src": [CSP.NONE],
    "base-uri": [CSP.SELF],
    "frame-ancestors": [CSP.NONE],
    "form-action": [CSP.SELF],
}

# ---------------------------------------------------------------------------
# 인증(django-allauth, headless 모드)
# - 비밀번호를 받지 않는다: 소셜 로그인 / 이메일 코드 / 패스키
# - 민감 작업(전체 내보내기·탈퇴)은 5분 내 재인증 필요
# ---------------------------------------------------------------------------
HEADLESS_ONLY = True
# allauth 명세(/_allauth/openapi.json)는 공개 모드이고 PyYAML이 설치된 경우에만 켠다(headless-spec 의존성).
HEADLESS_SERVE_SPECIFICATION = INTRO_API_DOCS == "public" and importlib.util.find_spec("yaml") is not None
HEADLESS_CLIENTS = ("browser",)  # 쿠키 세션 기반(BFF). 네이티브 앱을 만들면 "app" 추가
HEADLESS_FRONTEND_URLS = {
    "account_confirm_email": f"{FRONTEND_URL}/auth/verify-email/{{key}}",
    "account_reset_password_from_key": f"{FRONTEND_URL}/auth/password/reset/{{key}}",
    "account_signup": f"{FRONTEND_URL}/auth/signup",
    "socialaccount_login_error": f"{FRONTEND_URL}/auth/social-error",
}
ACCOUNT_USER_MODEL_USERNAME_FIELD = None
ACCOUNT_LOGIN_METHODS = {"email"}
ACCOUNT_SIGNUP_FIELDS = ["email*"]
ACCOUNT_EMAIL_VERIFICATION = "mandatory"
ACCOUNT_EMAIL_VERIFICATION_BY_CODE_ENABLED = True
ACCOUNT_LOGIN_BY_CODE_ENABLED = True
ACCOUNT_REAUTHENTICATION_TIMEOUT = 300
ACCOUNT_LOGOUT_ON_GET = False
ACCOUNT_DEFAULT_HTTP_PROTOCOL = "http" if DEBUG else "https"  # 소셜 로그인 콜백 주소의 스킴

MFA_SUPPORTED_TYPES = ["totp", "webauthn", "recovery_codes"]
MFA_PASSKEY_LOGIN_ENABLED = True
MFA_PASSKEY_SIGNUP_ENABLED = True
MFA_WEBAUTHN_ALLOW_INSECURE_ORIGIN = DEBUG  # localhost 개발용

SOCIALACCOUNT_EMAIL_AUTHENTICATION = (
    False  # 이메일만 같다고 기존 계정에 자동 로그인시키지 않음(계정 탈취 방지)
)
SOCIALACCOUNT_PROVIDERS: dict[str, dict] = {}
for _provider in ("google", "kakao", "naver"):
    _client_id = env(f"OAUTH_{_provider.upper()}_CLIENT_ID")
    if _client_id:
        SOCIALACCOUNT_PROVIDERS[_provider] = {
            "APPS": [{"client_id": _client_id, "secret": env(f"OAUTH_{_provider.upper()}_SECRET", "")}],
        }

# Django 6.1 사전형 메일 설정(EMAIL_BACKEND는 폐기 예정)
MAILERS = {
    "default": {
        "BACKEND": env("DJANGO_EMAIL_BACKEND", "django.core.mail.backends.console.EmailBackend"),
    }
}
DEFAULT_FROM_EMAIL = env("DJANGO_DEFAULT_FROM_EMAIL", "no-reply@localhost")

# ---------------------------------------------------------------------------
# 백그라운드 작업(Django 6.0+ 내장 Tasks API)
# 개발: 즉시 실행. 운영: DB/Redis 기반 백엔드로 교체(docs/04-architecture.md 참고)
# ---------------------------------------------------------------------------
TASKS = {
    "default": {"BACKEND": env("DJANGO_TASKS_BACKEND", "django.tasks.backends.immediate.ImmediateBackend")}
}

CACHES = {
    "default": {
        "BACKEND": env("DJANGO_CACHE_BACKEND", "django.core.cache.backends.locmem.LocMemCache"),
        "LOCATION": env("DJANGO_CACHE_LOCATION", "intro"),
    }
}

# ---------------------------------------------------------------------------
# 애플리케이션 설정
# ---------------------------------------------------------------------------
# 키 관리: local(개발 전용, 환경변수의 마스터키) | aws-kms(운영)
INTRO_KEY_PROVIDER = env("INTRO_KEY_PROVIDER", "local")
INTRO_LOCAL_KEK = env("INTRO_LOCAL_KEK")  # base64(32바이트). `python manage.py genkek`로 생성
# 로컬 KEK는 개발·테스트에서만. 운영(DEBUG 꺼짐)에서 실수로 쓰지 않도록 기본값을 DEBUG에 묶는다.
INTRO_ALLOW_LOCAL_KEK = env_bool("INTRO_ALLOW_LOCAL_KEK", DEBUG)
INTRO_AWS_KMS_KEY_ID = env("INTRO_AWS_KMS_KEY_ID")
INTRO_DEK_CACHE_SECONDS = int(env("INTRO_DEK_CACHE_SECONDS", "300") or 300)

# LLM: fake(개발·테스트) | openai_compatible(OpenAI, Upstage, vLLM, Ollama 등 /chat/completions 호환)
INTRO_LLM_PROVIDER = env("INTRO_LLM_PROVIDER", "fake")
INTRO_LLM_BASE_URL = env("INTRO_LLM_BASE_URL")
INTRO_LLM_API_KEY = env("INTRO_LLM_API_KEY")
INTRO_LLM_MODEL = env("INTRO_LLM_MODEL")
# 등급과 상관없는 시간당 안전 한도(남용·비용 폭주 방지). 등급 한도(Lite·Frontier 시간당 60회)보다 커야 한다.
# 단계별 경로(basic·advanced·frontier)와 예비 경로. JSON, 형식은 intro/ai/routing.py. 비우면 위 단일 제공자.
INTRO_LLM_ROUTES = env("INTRO_LLM_ROUTES", "") or ""
INTRO_AI_RATE_LIMIT_PER_HOUR = int(env("INTRO_AI_RATE_LIMIT_PER_HOUR", "120") or 120)
# 경험 근거 찾기(intro/ai/retrieval.py)의 의미 검색(선택). OpenAI 호환 /embeddings 주소
# (예: 맥 미니의 Ollama http://mac-mini.local:11434/v1, 모델 bge-m3). 비우면 키워드 검색(BM25)만 쓴다.
# 보내는 글은 개인정보를 가린 경험·문항이고, 결과 벡터는 프로세스 메모리에만 잠깐 둔다(저장하지 않음).
INTRO_EMBED_URL = env("INTRO_EMBED_URL")
INTRO_EMBED_MODEL = env("INTRO_EMBED_MODEL", "bge-m3")
INTRO_EMBED_API_KEY = env("INTRO_EMBED_API_KEY")
INTRO_EMBED_TIMEOUT = float(env("INTRO_EMBED_TIMEOUT", "8") or 8)

# Web Push(VAPID). 두 키는 `python manage.py vapid`로 만든다. 개인키는 시크릿 매니저에 둔다.
# 키가 없으면 푸시는 꺼진 상태로 동작하고(설정 API 503), 나머지 기능에는 영향이 없다.
VAPID_PUBLIC_KEY = env("VAPID_PUBLIC_KEY")
VAPID_PRIVATE_KEY = env("VAPID_PRIVATE_KEY")
VAPID_SUBJECT = env("VAPID_SUBJECT", "mailto:no-reply@localhost")

# 고객센터: 새 문의가 오면 이 주소로 알림 메일을 보낸다(문의 번호와 분류만 담음). 비우면 알림을 보내지 않는다.
# 문의 내용은 행 수준 보안(운영자 정책)으로만 읽히므로, ATOMIC_REQUESTS를 끄면 운영자 범위가 바로 사라진다.
INTRO_SUPPORT_EMAIL = env("INTRO_SUPPORT_EMAIL", "") or ""

# 구독·결제(docs/design/billing.md)
# - INTRO_BILLING_PROVIDER: off(기본, 결제 준비 중) | fake(개발·테스트 전용, 돈이 오가지 않음)
#   | toss(토스페이먼츠)
# - 시크릿 키는 서버에만 둔다. 클라이언트 키만 /api/v1/billing/config로 내려간다.
# - 일반 결제와 자동결제(빌링)는 토스에서 키 세트가 따로 나온다. 빌링 키를 비우면 일반 키를 쓴다.
# - 결제를 켜야(fake·toss) 등급 한도(Free 하루 5회 등)를 적용한다. 꺼져 있으면 시간당 안전 한도만 쓴다.
INTRO_BILLING_PROVIDER = env("INTRO_BILLING_PROVIDER", "off") or "off"
INTRO_TOSS_CLIENT_KEY = env("INTRO_TOSS_CLIENT_KEY", "") or ""
INTRO_TOSS_SECRET_KEY = env("INTRO_TOSS_SECRET_KEY", "") or ""
INTRO_TOSS_BILLING_CLIENT_KEY = env("INTRO_TOSS_BILLING_CLIENT_KEY", "") or ""
INTRO_TOSS_BILLING_SECRET_KEY = env("INTRO_TOSS_BILLING_SECRET_KEY", "") or ""
INTRO_TOSS_WEBHOOK_SECRET = env("INTRO_TOSS_WEBHOOK_SECRET", "") or ""
# 휴대폰 본인확인: off(요구하지 않음, 체험도 닫힘) | fake(개발·테스트) | toss_cert(토스인증, 계약 필요)
INTRO_IDENTITY_PROVIDER = env("INTRO_IDENTITY_PROVIDER", "off") or "off"
INTRO_TOSS_CERT_CLIENT_ID = env("INTRO_TOSS_CERT_CLIENT_ID", "") or ""
INTRO_TOSS_CERT_CLIENT_SECRET = env("INTRO_TOSS_CERT_CLIENT_SECRET", "") or ""
# CI를 그대로 두지 않고 이 비밀값으로 HMAC한 값만 저장한다. 바꾸면 체험 중복 확인이 초기화된다.
INTRO_IDENTITY_PEPPER = env("INTRO_IDENTITY_PEPPER", "") or ""

# ---------------------------------------------------------------------------
# 로깅 — 로그에 개인정보가 남지 않도록 마스킹 필터를 기본 적용
# ---------------------------------------------------------------------------
LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "filters": {"pii": {"()": "intro.security.logging.PiiScrubFilter"}},
    "handlers": {"console": {"class": "logging.StreamHandler", "filters": ["pii"]}},
    "root": {"handlers": ["console"], "level": env("DJANGO_LOG_LEVEL", "INFO")},
}
