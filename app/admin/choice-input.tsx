"use client";

import { Combobox } from "@base-ui/react/combobox";
import { approvedChoice, entryChoices, type ChoiceField } from "../../lib/entry-choices";

export function ChoiceInput({ name, label, value, error, onChange }: {
  name: ChoiceField;
  label: string;
  value: string;
  error?: string;
  onChange: (value: string) => void;
}) {
  const selected = approvedChoice(name, value);
  const legacy = value && !selected;
  const id = `entry-${name}`;
  const description = [legacy && `${id}-legacy`, error && `${id}-error`].filter(Boolean).join(" ");
  return <div className="entry-choice">
    <label htmlFor={id}>{label}</label>
    <input type="hidden" name={name} value={selected ?? value}/>
    <Combobox.Root items={entryChoices[name]} value={selected ?? null} onValueChange={choice => onChange(choice ?? "")}>
      <div className="entry-choice-controls">
        <Combobox.Input id={id} placeholder={`Search ${label.toLowerCase()}`} aria-invalid={error ? true : undefined} aria-describedby={description || undefined}/>
        <Combobox.Clear className="entry-choice-button" aria-label={`Clear ${label.toLowerCase()}`}>×</Combobox.Clear>
        <Combobox.Trigger className="entry-choice-button" aria-label={`Show ${label.toLowerCase()} choices`}>▾</Combobox.Trigger>
      </div>
      <Combobox.Portal>
        <Combobox.Positioner sideOffset={4} className="entry-choice-positioner">
          <Combobox.Popup className="entry-choice-popup">
            <Combobox.Empty className="entry-choice-empty">No matching choices</Combobox.Empty>
            <Combobox.List>
              {(choice: string) => <Combobox.Item key={choice} value={choice} className="entry-choice-option">
                {choice}<Combobox.ItemIndicator aria-hidden="true">✓</Combobox.ItemIndicator>
              </Combobox.Item>}
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
    {legacy && <div id={`${id}-legacy`} className="entry-choice-legacy">
      <span>Current value: {value}. Choose a replacement before publishing.</span>
      <button type="button" onClick={() => onChange("")}>Clear current value</button>
    </div>}
    {error && <span id={`${id}-error`} className="entry-field-error" role="alert">{error}</span>}
  </div>;
}
