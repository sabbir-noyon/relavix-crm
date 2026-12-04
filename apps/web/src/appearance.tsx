import { useState } from 'react';
import { Icon } from './design';

const preferences = ['system', 'light', 'dark'] as const;
type Appearance = (typeof preferences)[number];

function readAppearance(): Appearance {
  const value = document.documentElement.dataset.theme;
  return value === 'light' || value === 'dark' ? value : 'system';
}

export function AppearanceControl() {
  const [appearance, setAppearance] = useState(readAppearance);
  return (
    <label className="appearance-control">
      <Icon name="appearance" />
      <select
        aria-label="Appearance"
        value={appearance}
        onChange={(event) => {
          const next = preferences.find(
            (preference) => preference === event.currentTarget.value,
          );
          if (!next) return;
          document.documentElement.dataset.theme = next;
          setAppearance(next);
          try {
            localStorage.setItem('relavix-appearance', next);
          } catch {
            /* Session preference still applies. */
          }
        }}
      >
        <option value="system">System</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
    </label>
  );
}
