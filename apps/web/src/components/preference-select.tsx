import { setDisplayPreference, useCopy, useDisplayPreference } from "./display-preferences";
import { Dropdown } from "./dropdown";

type Preference = Parameters<typeof setDisplayPreference>[0];
type OptionLabels = readonly [string, string];

export function useSystemPreferences() {
  const t = useCopy();
  return {
    english: {
      title: t("작업실 표시 언어", "Workspace language"),
      choices: ["한국어", "English"],
    },
    coolBackground: {
      title: t("배경색", "Background"),
      choices: [t("화이트", "White"), t("쿨 그레이", "Cool gray")],
    },
    completionAlerts: {
      title: t("지원서 입력 완료 알림", "Application completion alerts"),
      choices: [t("끄기", "Off"), t("켜기", "On")],
    },
  } as const;
}

type SelectProps = {
  name: Preference;
  id: string;
  choices: OptionLabels;
  descriptionId?: string;
  onSaved: (persistent: boolean) => void;
};

export function PreferenceSelect({ name, id, choices, descriptionId, onSaved }: SelectProps) {
  const selected = useDisplayPreference(name);
  return (
    <Dropdown id={id} descriptionId={descriptionId} value={selected ? "1" : "0"}
      options={[{value:"0", label:choices[0]}, {value:"1", label:choices[1]}]}
      onChange={value => onSaved(setDisplayPreference(name, value === "1"))}/>
  );
}
