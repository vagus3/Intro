"""고객센터 문의의 운영자 화면.

운영자 정책 범위(support)는 이 파일에서만 켠다(ADR-0008). 권한을 확인한 뒤 요청 트랜잭션 안에서만 켜진다.
- 목록에는 문의 번호·분류·상태만 보인다. 제목과 내용은 열 때만 보인다.
- 추가와 삭제는 할 수 없다. 운영자는 상태와 답변만 바꾼다.
- 열람과 답변은 감사 기록에 남는다.
"""

from __future__ import annotations

from django import forms
from django.contrib import admin
from django.utils import timezone

from intro.audit.service import record
from intro.security.rls import set_staff_scope

from .models import Inquiry


def enable_support_scope(request) -> None:
    user = request.user
    if (
        user.is_active
        and user.is_staff
        and (user.has_perm("support.view_inquiry") or user.has_perm("support.change_inquiry"))
    ):
        set_staff_scope("support")


class InquiryAdminForm(forms.ModelForm):
    answer = forms.CharField(
        label="답변", required=False, max_length=5000, widget=forms.Textarea(attrs={"rows": 12})
    )

    class Meta:
        model = Inquiry
        fields = ("status", "answer")

    def clean(self):
        cleaned = super().clean()
        if cleaned.get("status") == Inquiry.Status.ANSWERED and not (cleaned.get("answer") or "").strip():
            self.add_error("answer", "답변을 적어야 ‘답변 완료’로 바꿀 수 있어요.")
        return cleaned


@admin.register(Inquiry)
class InquiryAdmin(admin.ModelAdmin):
    form = InquiryAdminForm
    list_display = ("short_id", "created_at", "category", "lang", "status", "answered_at")
    list_filter = ("status", "category", "lang")
    ordering = ("-created_at",)
    actions = None
    fields = (
        "short_id",
        "owner",
        "created_at",
        "category",
        "lang",
        "subject",
        "body",
        "status",
        "answer",
        "answered_at",
    )
    readonly_fields = (
        "short_id",
        "owner",
        "created_at",
        "category",
        "lang",
        "subject",
        "body",
        "answered_at",
    )

    @admin.display(description="문의 번호")
    def short_id(self, obj: Inquiry) -> str:
        return str(obj.pk)[:8]

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False

    def get_queryset(self, request):
        enable_support_scope(request)
        return super().get_queryset(request).select_related("owner")

    def render_change_form(self, request, context, add=False, change=False, form_url="", obj=None):
        if request.method == "GET" and obj is not None:
            record("support.inquiry.staff_view", actor=request.user, subject_id=obj.owner_id, target=obj)
        return super().render_change_form(
            request, context, add=add, change=change, form_url=form_url, obj=obj
        )

    def save_model(self, request, obj, form, change):
        if obj.status == Inquiry.Status.ANSWERED:
            if "answer" in form.changed_data or "status" in form.changed_data or obj.answered_at is None:
                obj.answered_at = timezone.now()
        else:
            obj.answered_at = None
        super().save_model(request, obj, form, change)
        answered = obj.status == Inquiry.Status.ANSWERED
        record(
            "support.inquiry.answer" if answered else "support.inquiry.update",
            actor=request.user,
            subject_id=obj.owner_id,
            target=obj,
            meta={"status": obj.status, "chars": len(obj.answer)},
        )
