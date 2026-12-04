"use client";

import { Check, ChevronDown } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";

type Option<T> = { value: T; label: string };

type Props<T extends string> = {
  id: string;
  value: T;
  options: readonly Option<T>[];
  onChange: (value: T) => void;
  descriptionId?: string;
  disabled?: boolean;
};

export function Dropdown<T extends string>({ id, value, options, onChange, descriptionId, disabled }: Props<T>) {
  const listId = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const search = useRef({ text: "", time: 0 });
  const [highlight, setHighlight] = useState<T | null>(null);
  const selected = options.find(option => option.value === value);
  const open = highlight !== null && !disabled && options.length > 0;
  const active = options.find(option => option.value === highlight) ?? selected ?? options[0];
  const index = options.indexOf(active);

  function show() {
    trigger.current?.focus({ preventScroll: true });
    setHighlight((selected ?? options[0]).value);
  }
  function choose(option: Option<T>) {
    setHighlight(null);
    if (option.value !== value) onChange(option.value);
  }

  useEffect(() => {
    if (!open) return;
    function onOutside(event: PointerEvent) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setHighlight(null);
    }
    document.addEventListener("pointerdown", onOutside, true);
    return () => document.removeEventListener("pointerdown", onOutside, true);
  }, [open]);

  useLayoutEffect(() => {
    const menu = list.current;
    if (open && menu && menu.getBoundingClientRect().bottom > window.innerHeight) {
      menu.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }, [open]);

  useLayoutEffect(() => {
    const menu = list.current;
    const item = menu?.children[index];
    if (!open || !menu || !(item instanceof HTMLElement)) return;
    if (item.offsetTop < menu.scrollTop) menu.scrollTop = item.offsetTop;
    else if (item.offsetTop + item.offsetHeight > menu.scrollTop + menu.clientHeight) {
      menu.scrollTop = item.offsetTop + item.offsetHeight - menu.clientHeight;
    }
  }, [open, index]);

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.ctrlKey || event.metaKey || event.nativeEvent.isComposing) return;
    const key = event.key;
    if (key === "Escape" && open) {
      event.preventDefault();
      event.stopPropagation();
      setHighlight(null);
    } else if (key === "Enter" || key === " ") {
      event.preventDefault();
      if (!event.repeat) { if (open) choose(active); else show(); }
    } else if (key === "ArrowDown" || key === "ArrowUp" || key === "Home" || key === "End") {
      event.preventDefault();
      if (key === "Home") setHighlight(options[0].value);
      else if (key === "End") setHighlight(options[options.length - 1].value);
      else if (!open) show();
      else setHighlight(options[Math.max(0, Math.min(options.length - 1, index + (key === "ArrowDown" ? 1 : -1)))].value);
    } else if (key.length === 1 && !event.altKey) {
      const now = Date.now();
      const letter = key.toLocaleLowerCase();
      const prefix = now - search.current.time < 650 ? search.current.text + letter : letter;
      search.current = { text: prefix, time: now };
      const cycle = Array.from(prefix).every(character => character === letter);
      const start = cycle ? index + 1 : index;
      for (let offset = 0; offset < options.length; offset++) {
        const option = options[(start + offset) % options.length];
        if (option.label.toLocaleLowerCase().startsWith(cycle ? letter : prefix)) {
          event.preventDefault();
          setHighlight(option.value);
          break;
        }
      }
    }
  }

  return <div className="dropdown" ref={root}>
    <button ref={trigger} id={id} type="button" role="combobox" className="dropdown-trigger"
      aria-labelledby={id + "-label"} aria-describedby={descriptionId} aria-haspopup="listbox"
      aria-expanded={open} aria-controls={listId} aria-activedescendant={open ? listId + "-" + index : undefined}
      disabled={disabled || options.length === 0} onClick={() => open ? setHighlight(null) : show()}
      onBlur={() => { setHighlight(null); search.current.text = ""; }} onKeyDown={onKeyDown}>
      <span title={selected?.label}>{selected?.label}</span><ChevronDown size={16} aria-hidden="true" className="dropdown-chevron"/>
    </button>
    <ul id={listId} ref={list} role="listbox" aria-labelledby={id + "-label"} className="dropdown-list" hidden={!open}>
      {options.map((option, i) => <li id={listId + "-" + i} key={option.value} role="option"
        aria-selected={option.value === value} data-active={open && i === index || undefined}
        onMouseDown={event => event.preventDefault()} onClick={() => choose(option)}>
        <span>{option.label}</span>{option.value === value && <Check size={16} aria-hidden="true"/>}
      </li>)}
    </ul>
  </div>;
}
