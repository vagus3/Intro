"use client";

import { useState, type ReactNode } from "react";
import { Button, Chip, LinkButton } from "./ui";
import { Alert } from "./ui-feedback";
import { Field, Input, Select, Textarea } from "./ui-form";
import { Modal, Skeleton, Tabs, ToastProvider, useToast } from "./ui-overlay";

const TOKENS = [
  ["desk", "배경"], ["canvas", "페이지"], ["sheet", "카드·종이"], ["ink", "본문"], ["ink-soft", "보조 글"], ["rule", "가는 선"],
  ["accent", "주요 동작"], ["accent-wash", "선택 배경"], ["grid-ink", "원고지(글자수 전용)"], ["over", "분량 초과"], ["mark", "형광펜(키워드)"],
  ["danger", "오류"], ["warn", "주의"], ["ok", "완료"], ["info", "안내"],
] as const;

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="flex flex-col gap-4 border-b border-rule py-8">
      <h2 id={`${id}-h`} className="text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function ToastDemo() {
  const toast = useToast();
  return <Button onClick={() => toast.show({ tone: "success", title: "저장했어요", body: "이력서가 계정에 저장됐어요." })}>토스트 보이기</Button>;
}

function Catalog() {
  const [open, setOpen] = useState(false);
  return (
    <main className="mx-auto w-[min(100%,52rem)] px-5 py-10">
      <h1 className="text-[1.75rem] font-semibold">intro 디자인 시스템</h1>
      <p className="mt-2 text-ink-soft">쓰기 전에 여기서 맞는 컴포넌트가 있는지 먼저 확인하세요. 규칙은 docs/design/design-system.md에 있습니다.</p>

      <Section id="color" title="색 토큰">
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {TOKENS.map(([name, use]) => (
            <li key={name} className="flex items-center gap-3 text-sm">
              <span aria-hidden="true" className="h-8 w-8 shrink-0 rounded-chip border border-rule" style={{ background: `var(--color-${name})` }} />
              <span><code className="font-medium">{name}</code><br /><span className="text-ink-soft">{use}</span></span>
            </li>
          ))}
        </ul>
      </Section>

      <Section id="button" title="버튼과 칩">
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary">카드 변경하기</Button>
          <Button>보조</Button>
          <Button variant="quiet">조용히</Button>
          <Button variant="danger">삭제</Button>
          <LinkButton href="/design" size="sm">링크 버튼</LinkButton>
        </div>
        <div className="flex flex-wrap gap-2"><Chip>기본</Chip><Chip tone="accent">안내</Chip><Chip tone="grid">정상</Chip><Chip tone="over">초과</Chip><Chip tone="mark">키워드</Chip></div>
      </Section>

      <Section id="alert" title="Alert · Banner">
        <Alert tone="info" title="안내 제목">이유와 사용자가 할 일을 본문에 적어요.</Alert>
        <Alert tone="success" title="저장했어요" />
        <Alert tone="warning" title="카드 결제에 실패했어요" action={<Button variant="primary">카드 변경하기</Button>}>카드사가 결제를 거절했어요. 다른 카드로 바꾸면 바로 이어져요.</Alert>
        <Alert tone="danger" title="불러오지 못했어요" onDismiss={() => {}}>잠시 후 다시 시도하세요.</Alert>
        <Alert tone="danger" layout="banner" title="결제 실패 배너(화면 상단용)" action={<LinkButton href="/settings/billing" size="sm" variant="primary">카드 변경하기</LinkButton>} />
      </Section>

      <Section id="form" title="입력">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="이름" hint="지원서에 그대로 들어가요.">{(p) => <Input {...p} placeholder="홍길동" />}</Field>
          <Field label="이메일" error="형식이 올바르지 않아요.">{(p) => <Input {...p} defaultValue="abc" />}</Field>
          <Field label="분야">{(p) => <Select {...p}><option>개발</option><option>디자인</option></Select>}</Field>
          <Field label="메모">{(p) => <Textarea {...p} />}</Field>
        </div>
      </Section>

      <Section id="overlay" title="모달 · 토스트 · 로딩 · 탭">
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => setOpen(true)}>모달 열기</Button>
          <ToastDemo />
        </div>
        {open && <Modal title="모달 제목" onClose={() => setOpen(false)} footer={<Button variant="primary" onClick={() => setOpen(false)}>확인</Button>}>본문은 이유와 다음 행동을 먼저 적어요.</Modal>}
        <div className="flex flex-col gap-2"><Skeleton className="h-4 w-1/2" /><Skeleton className="h-4 w-3/4" /></div>
        <Tabs label="예시 탭" items={[{ id: "a", label: "첫째", panel: "첫째 탭 내용" }, { id: "b", label: "둘째", panel: "둘째 탭 내용" }]} />
      </Section>
    </main>
  );
}

export function DesignCatalog() {
  return <ToastProvider><Catalog /></ToastProvider>;
}
