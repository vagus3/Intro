from django.contrib import admin

from .models import User


@admin.register(User)
class UserAdmin(admin.ModelAdmin):
    """운영자는 계정 메타데이터만 본다. 자소서·경험 등 본문은 관리자 화면에 등록하지 않는다."""

    list_display = ("email", "is_active", "is_staff", "date_joined")
    search_fields = ("email",)
    readonly_fields = ("id", "date_joined", "last_login", "ai_training_opt_in")
    exclude = ("password",)
