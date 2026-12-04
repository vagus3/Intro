"""테스트 설정: 개발용 기본값을 채운 뒤 본 설정을 불러온다."""

import base64
import os

os.environ.setdefault("DJANGO_DEBUG", "1")
os.environ.setdefault("DJANGO_SECRET_KEY", "test-secret-key-not-for-production")
os.environ.setdefault("DJANGO_SECURE_SSL_REDIRECT", "0")
os.environ.setdefault("INTRO_KEY_PROVIDER", "local")
os.environ.setdefault("INTRO_LOCAL_KEK", base64.b64encode(b"\x01" * 32).decode())
os.environ.setdefault("INTRO_LLM_PROVIDER", "fake")

from .settings import *  # noqa: E402,F403

PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]  # 테스트 속도용
