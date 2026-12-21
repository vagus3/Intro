"use client";
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { Bot, ChevronRight, FileText, ShieldCheck, UserRound } from "lucide-react";
import { type setDisplayPreference, useCopy } from "./display-preferences";
import { PreferenceSelect, useSystemPreferences } from "./preference-select";
import { PushAlertRow } from "./push-notifications";

interface ChoiceProps {
  name: Parameters<typeof setDisplayPreference>[0];
  title: string;
  description: string;
  choices: readonly [string, string];
  onSaved: (persistent: boolean) => void;
}
function Choice({name,title,description,choices,onSaved}: ChoiceProps) {
  return <div className="setting-row">
    <div><label id={name + "-label"} htmlFor={name}>{title}</label><p id={name + "-help"}>{description}</p></div>
    <PreferenceSelect id={name} name={name} choices={choices} descriptionId={name + "-help"} onSaved={onSaved}/>
  </div>;
}
function SettingsGroup({title,children}: {title:string;children:ReactNode}) {
  return <section className="settings-group"><h2>{title}</h2><div className="settings-list">{children}</div></section>;
}
export function SystemSettings({editor = false}: {editor?:boolean}) {
  const t = useCopy();
  const preferences = useSystemPreferences();
  const [saved, setSaved] = useState<boolean | null>(null);
  const title = editor ? t("작성 환경","Editor settings") : t("시스템 설정","System settings");
  return <div className="workspace-page settings-page" lang={t("ko","en")}>
    <header className="work-heading"><div><h1>{title}</h1>
      <p>{editor ? t("글을 읽고 쓰는 방식을 조정하세요.","Choose how text and motion appear while writing.") :
        t("작업실의 표시 언어와 배경, 알림을 관리하세요.","Manage your workspace language, background and alerts.")}</p></div></header>
    {editor ? <SettingsGroup title={t("편집기","Editor")}>
      <Choice name="largeWriting" title={t("본문 글자 크기","Writing text size")} description={t("이력서와 문항 편집기에 적용돼요.","Applies to your résumé and answer editors.")}
        choices={[t("기본","Standard"),t("크게","Large")]} onSaved={setSaved}/>
      <Choice name="reduceMotion" title={t("동작 효과","Motion")} description={t("작성 미리보기와 초안 표시 효과를 조정해요.","Control animations in the preview and draft editor.")}
        choices={[t("기기 설정 따르기","Use device setting"),t("동작 줄이기","Reduce motion")]} onSaved={setSaved}/>
    </SettingsGroup> : <>
      <SettingsGroup title={t("일반","General")}>
        <Choice name="english" {...preferences.english} description={t("작업실 메뉴, 원본 편집기, 양식 채우기와 설정에 적용돼요.","Applies to navigation, the résumé editor, form filling and settings.")} onSaved={setSaved}/>
        <Choice name="coolBackground" {...preferences.coolBackground} description={t("페이지 바탕에 사용할 색을 선택하세요.","Choose a background for your pages.")} onSaved={setSaved}/>
      </SettingsGroup>
      <SettingsGroup title={t("알림","Notifications")}>
        <Choice name="completionAlerts" {...preferences.completionAlerts} description={t("선택한 칸을 채우면 앱 안에 알림을 띄워요.","Show an in-app notification after selected fields are filled.")} onSaved={setSaved}/>
        <PushAlertRow/>
      </SettingsGroup>
      <SettingsGroup title={t("계정","Account")}>
        <Link href="/settings/account" className="policy-link"><UserRound size={18}/>{t("로그인·로그아웃·탈퇴","Sign in, sign out and delete account")}<ChevronRight size={17}/></Link>
      </SettingsGroup>
      <SettingsGroup title={t("AI 에이전트","AI agents")}>
        <Link href="/settings/agent" className="policy-link"><Bot size={18}/>{t("에이전트 연결 (읽기 전용 토큰)","Agent access (read-only tokens)")}<ChevronRight size={17}/></Link>
      </SettingsGroup>
      <SettingsGroup title={t("약관 및 정책","Terms and policies")}>
        <Link href="/settings/terms" className="policy-link"><FileText size={18}/>{t("이용약관","Terms of use")}<ChevronRight size={17}/></Link>
        <Link href="/settings/privacy" className="policy-link"><ShieldCheck size={18}/>{t("개인정보처리방침","Privacy policy")}<ChevronRight size={17}/></Link>
      </SettingsGroup>
    </>}
    <p className="settings-status" role="status">{saved === false ? t("저장소를 사용할 수 없어 현재 탭에만 적용했어요.","Storage is unavailable. Changes apply in this tab.") : saved ? t("설정을 저장했어요.","Settings saved.") : t("설정은 이 브라우저에 저장돼요.","Settings are saved in this browser.")}</p>
  </div>;
}
