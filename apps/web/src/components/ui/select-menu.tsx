/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { Show } from "solid-js";
import { cx } from "@/lib/cva";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectLabel,
  SelectPortal,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export type SelectMenuOption = {
  value: string;
  label: string;
  disabled?: boolean;
};

export type SelectMenuProps = {
  options: readonly SelectMenuOption[];
  value?: string | null;
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  disabled?: boolean;
  class?: string;
  contentClass?: string;
};

/**
 * Single-choice dropdown for forms and panels, using the editor's shared
 * Kobalte select primitives and styling.
 */
export function SelectMenu(props: SelectMenuProps) {
  const labelFor = (value: string) => props.options.find((option) => option.value === value)?.label;
  const selectedLabel = () => (props.value ? labelFor(props.value) : undefined);

  return (
    <Select<string>
      value={props.value ?? undefined}
      onChange={(value) => {
        if (value != null) props.onChange(value);
      }}
      options={props.options.map((option) => option.value)}
      optionTextValue={(value) => labelFor(value) ?? value}
      optionDisabled={(value) => props.options.find((option) => option.value === value)?.disabled ?? false}
      placeholder={props.placeholder}
      disabled={props.disabled}
      class={cx("min-w-0", props.class)}
      itemComponent={(itemProps) => (
        <SelectItem item={itemProps.item}>
          {labelFor(itemProps.item.rawValue) ?? itemProps.item.rawValue}
        </SelectItem>
      )}
    >
      <Show when={props.ariaLabel}>
        <SelectLabel class="sr-only">{props.ariaLabel}</SelectLabel>
      </Show>
      <SelectTrigger disabled={props.disabled}>
        <SelectValue>{selectedLabel() ?? props.placeholder ?? ""}</SelectValue>
      </SelectTrigger>
      <SelectPortal>
        <SelectContent class={cx("w-[var(--kb-popper-anchor-width)]", props.contentClass)} />
      </SelectPortal>
    </Select>
  );
}
