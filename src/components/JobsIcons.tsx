import type { ReactNode } from "react";

/** Ícones em linha das páginas de Carreiras (traço 1.5, cor via currentColor). */
export function JobsIcon({ size, children, className = "jb-icon" }: { size: number; children: ReactNode; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

export const JOBS_ICONS = {
  person: (<><circle cx="12" cy="8" r="3.5" /><path d="M5 20c0-3.6 3.1-6 7-6s7 2.4 7 6" /></>),
  shield: (<path d="M12 3l7 3v5.5c0 4.4-3 7.9-7 9.5-4-1.6-7-5.1-7-9.5V6l7-3z" />),
  shieldCheck: (<><path d="M12 3l7 3v5.5c0 4.4-3 7.9-7 9.5-4-1.6-7-5.1-7-9.5V6l7-3z" /><path d="M9 12l2 2 4-4" /></>),
  search: (<><circle cx="11" cy="11" r="6.5" /><line x1="16" y1="16" x2="20.5" y2="20.5" /></>),
  play: (<><circle cx="12" cy="12" r="8.5" /><path d="M10.5 8.8l4.5 3.2-4.5 3.2z" /></>),
  briefcase: (<><rect x="3.5" y="7.5" width="17" height="12" rx="2" /><path d="M9 7.5V6a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 6v1.5" /><path d="M3.5 12.5h17" /></>),
  clipboard: (<><rect x="5" y="4.5" width="14" height="16" rx="2" /><path d="M9 4.5V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v.5" /><path d="M8.5 12.5l2 2 4-4" /></>),
  lock: (<><rect x="5" y="10.5" width="14" height="10" rx="2" /><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" /></>),
  megaphone: (<><path d="M4 10v4h3l7 4V6L7 10H4z" /><path d="M17.5 9.5a3.5 3.5 0 0 1 0 5" /><path d="M7 14l1.2 5H10l-.8-4.2" /></>),
  arrow: (<><line x1="5" y1="12" x2="19" y2="12" /><polyline points="13 6 19 12 13 18" /></>),
  people: (<><circle cx="9" cy="8.5" r="3" /><path d="M3.5 19c0-3 2.5-5 5.5-5s5.5 2 5.5 5" /><circle cx="16.5" cy="9.5" r="2.5" /><path d="M15.5 14.2c2.8-.3 5 1.6 5 4.3" /></>),
  health: (<><path d="M12 20s-7.5-4.4-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.6-7.5 10-7.5 10z" /><path d="M9 12h2l1-2 1.5 4 1-2h1.5" /></>),
  wave: (<><circle cx="12" cy="12" r="8.5" /><path d="M7 12.5c1.2-2 2.3-2 3.5 0s2.3 2 3.5 0 2.3-2 3.5 0" /></>),
  alert: (<><path d="M12 4l9 16H3l9-16z" /><line x1="12" y1="10" x2="12" y2="14" /><circle cx="12" cy="17" r="0.6" fill="currentColor" stroke="none" /></>),
  star: (<polygon points="12 3 14.5 9 21 9.3 16 13.5 17.7 20 12 16.3 6.3 20 8 13.5 3 9.3 9.5 9" />),
  check: (<><circle cx="12" cy="12" r="9" /><path d="M8.5 12.3l2.4 2.4 4.6-4.9" /></>),
  mail: (<><rect x="3.5" y="5.5" width="17" height="13" rx="2" /><path d="M4 7l8 6 8-6" /></>),
};
