// Copied from it-operations-forge-template (template/static/main/src/ui/Message.jsx); the one message component of the app
const PATHS = {
  info: 'M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1Zm0 2.75a1 1 0 1 1 0 2 1 1 0 0 1 0-2ZM7 7h2v5H7V7Z',
  success: 'M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1Zm3.53 5.03-4.25 4.25a.75.75 0 0 1-1.06 0l-1.75-1.75 1.06-1.06 1.22 1.22 3.72-3.72 1.06 1.06Z',
  warning: 'M8.87 1.5a1 1 0 0 0-1.74 0l-6.5 11.5A1 1 0 0 0 1.5 14.5h13a1 1 0 0 0 .87-1.5l-6.5-11.5ZM7.25 5.5h1.5v4.25h-1.5V5.5ZM8 11a1 1 0 1 1 0 2 1 1 0 0 1 0-2Z',
  danger: 'M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1ZM7.25 4h1.5v5h-1.5V4ZM8 10.25a1 1 0 1 1 0 2 1 1 0 0 1 0-2Z',
};

// Decorative unless it has a label: then it is an image that screen readers announce.
export function StatusIcon({ appearance, label }) {
  const a11y = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': 'true' };
  return (
    <svg className={`icon icon-${appearance}`} viewBox="0 0 16 16" width="16" height="16" fill="currentColor" {...a11y}>
      <path fillRule="evenodd" clipRule="evenodd" d={PATHS[appearance]} />
    </svg>
  );
}

export default function Message({ appearance = 'info', title, role, className, children, ...rest }) {
  return (
    <div className={`message message-${appearance}${className ? ` ${className}` : ''}`} role={role} {...rest}>
      <StatusIcon appearance={appearance} />
      <div className="message-body">
        {title && <strong>{title}</strong>}
        {children}
      </div>
    </div>
  );
}
