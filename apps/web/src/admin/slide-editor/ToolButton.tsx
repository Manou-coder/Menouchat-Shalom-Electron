import type { ReactNode } from 'react';

export const controlClass =
  'min-h-11 shrink-0 rounded-xl border border-border bg-surface text-text focus-visible:outline-3 focus-visible:outline-focus disabled:opacity-50';

const activeClass =
  'aria-pressed:border-accent aria-pressed:bg-accent-soft aria-pressed:text-accent aria-expanded:border-accent aria-expanded:bg-accent-soft aria-expanded:text-accent';

/** A button of the editor's bars; pressing it leaves the caret in the text being typed. */
export function ToolButton({
  label,
  pressed,
  expanded,
  disabled = false,
  withText = false,
  onPress,
  children,
}: {
  label: string;
  /** For a setting that is on or off; left out for a plain action. */
  pressed?: boolean;
  /** For a button that opens a panel. */
  expanded?: boolean;
  disabled?: boolean;
  /** Writes the label beside the icon. */
  withText?: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      aria-expanded={expanded}
      disabled={disabled}
      onMouseDown={(event) => {
        event.preventDefault();
      }}
      onClick={onPress}
      className={`${controlClass} ${activeClass} ${withText ? 'flex items-center gap-2 px-3 font-medium whitespace-nowrap' : 'grid min-w-11 place-items-center'}`}
    >
      {children}
      {withText && label}
    </button>
  );
}
