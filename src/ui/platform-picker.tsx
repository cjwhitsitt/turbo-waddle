// SPDX-License-Identifier: Apache-2.0
import type { Platform, RulesData } from '../contracts/index.ts';

interface Props {
  platforms: RulesData['platforms'];
  selected: Platform[];
  onChange(selected: Platform[]): void;
}

export function PlatformPicker({ platforms, selected, onChange }: Props) {
  return (
    <fieldset class="panel platforms">
      <legend>Platforms your app supports</legend>
      {platforms.map(({ id, label }) => (
        <label key={id} class="platform">
          <input
            type="checkbox"
            checked={selected.includes(id)}
            onChange={(event) => {
              const others = selected.filter((platform) => platform !== id);
              onChange(event.currentTarget.checked ? [...others, id] : others);
            }}
          />
          {label}
        </label>
      ))}
    </fieldset>
  );
}
