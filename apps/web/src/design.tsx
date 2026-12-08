import { type ReactNode, useId, useLayoutEffect, useRef } from 'react';

const paths = {
  overview: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  target:
    'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 18a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  users:
    'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-4m-3-12a4 4 0 0 1 0 8M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0z',
  building:
    'M4 21V5a2 2 0 0 1 2-2h8v18m0-12h4a2 2 0 0 1 2 2v10M2 21h20M8 7h2m-2 4h2m-2 4h2m7-2h1m-1 4h1',
  deals: 'm12 2 9 10-9 10-9-10zM3 12h18',
  pipeline: 'M3 5h18v14H3zM9 5v14m6-14v14M5.5 9h1m5 0h1m5 0h1',
  check: 'm5 12 4 4L19 6',
  tasks: 'M9 5h11M9 12h11M9 19h11M3 5l1 1 2-2M3 12l1 1 2-2M3 19l1 1 2-2',
  notes:
    'M6 3h12a2 2 0 0 1 2 2v11l-5 5H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM8 8h8m-8 4h8m-1 9v-5h5',
  copilot:
    'M12 2l2.5 6.5L21 11l-6.5 2.5L12 20l-2.5-6.5L3 11l6.5-2.5L12 2zM19 16v5m-2.5-2.5h5',
  chart: 'M4 4v16h16M8 15v-3m5 3V8m5 7V5',
  activity: 'M2 12h5l3-7 4 14 3-7h5',
  shield: 'M12 22s7-3 7-10V5l-7-3-7 3v7c0 7 7 10 7 10zm-3-10 2 2 4-4',
  settings: 'M5 5h14M5 12h14M5 19h14M8 3v4m8 3v4m-6 3v4',
  mail: 'M3 5h18v14H3zM3 6l9 7 9-7',
  menu: 'M4 6h16M4 12h16M4 18h16',
  close: 'm6 6 12 12M18 6 6 18',
  plus: 'M12 5v14M5 12h14',
  search: 'M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0zm-1.75 4.25L20 20',
  'chevron-right': 'm9 6 6 6-6 6',
  'chevron-left': 'm15 6-6 6 6 6',
  'chevron-down': 'm6 9 6 6 6-6',
  archive: 'M4 7v13h16V7M3 3h18v4H3zm6 9h6',
  restore: 'M4 7h7V0M4 7a9 9 0 1 1-.5 9',
  edit: 'm14 5 5 5M4 20l4-.7L20 7a2 2 0 0 0-3-3L5 16z',
  appearance:
    'M12 4v1m0 14v1M4 12h1m14 0h1M6 6l1 1m10 10 1 1M6 18l1-1M17 7l1-1m-2 5a4 4 0 1 1-8 0 4 4 0 0 1 8 0z',
  profile:
    'M4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0z',
  logout: 'M10 17v3H4V4h6v3m1 5h10m-4-4 4 4-4 4',
  status: 'M2 5h20v13H2zM8 22h8m-4-4v4',
  arrow: 'M5 12h14m-6-6 6 6-6 6',
} as const;

export type IconName = keyof typeof paths;

export function Icon({ name, size = 16 }: { name: IconName; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}

export function Brand() {
  return (
    <span className="brand">
      <span className="brand-mark" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      <span>
        Relavix <span className="brand-detail">CRM</span>
      </span>
    </span>
  );
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="page-head">
      <div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </header>
  );
}

export function RecordOverlay({
  title,
  children,
  onClose,
  variant = 'drawer',
  dismissible = true,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  variant?: 'drawer' | 'dialog';
  dismissible?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const headingId = useId();

  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const returnTo = document.activeElement;
    dialog.showModal();
    return () => {
      dialog.close();
      if (
        returnTo instanceof HTMLElement &&
        returnTo.isConnected &&
        !returnTo.matches(':disabled')
      )
        returnTo.focus();
      else document.getElementById('main-content')?.focus();
    };
  }, []);

  useLayoutEffect(() => {
    heading.current?.focus();
  }, [title]);

  return (
    <dialog
      ref={ref}
      className={`ui-overlay ui-overlay-${variant}`}
      aria-labelledby={headingId}
      onCancel={(event) => {
        event.preventDefault();
        if (dismissible) onClose();
      }}
    >
      <div className="ui-overlay-heading">
        <h2 id={headingId} ref={heading} tabIndex={-1}>
          {title}
        </h2>
        <button
          type="button"
          className="ui-icon-button"
          aria-label="Close dialog"
          onClick={onClose}
          disabled={!dismissible}
        >
          <Icon name="close" />
        </button>
      </div>
      <div className="ui-overlay-body">{children}</div>
    </dialog>
  );
}
