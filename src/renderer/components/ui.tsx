import type { ButtonHTMLAttributes, ReactNode } from 'react'

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ')
}

type Variant = 'primary' | 'ghost' | 'danger' | 'subtle'

interface BtnProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  active?: boolean
  title?: string
}

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-accent-500 text-cab-950 hover:bg-accent-400 font-semibold',
  ghost: 'bg-cab-800/80 text-slate-200 hover:bg-cab-700 border border-white/10 backdrop-blur',
  danger: 'bg-red-900/70 text-red-100 hover:bg-red-800 border border-red-500/30',
  subtle: 'bg-transparent text-slate-400 hover:text-slate-100 hover:bg-white/5',
}

export function Btn({ variant = 'ghost', active = false, className, title, 'aria-label': ariaLabel, ...props }: BtnProps) {
  return (
    <button
      type="button"
      title={title}
      aria-label={ariaLabel ?? title}
      className={cx(
        'inline-flex min-h-9 select-none items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium shadow-sm transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-40',
        VARIANTS[variant],
        active && 'ring-2 ring-accent-400 ring-offset-1 ring-offset-cab-900',
        className,
      )}
      {...props}
    />
  )
}

export function Panel({
  title,
  icon,
  actions,
  children,
  className,
}: {
  title: string
  icon?: ReactNode
  actions?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section className={cx('flex min-h-0 flex-col overflow-hidden rounded-xl border border-white/10 bg-cab-850/80 shadow-xl backdrop-blur', className)}>
      <header className="flex h-10 shrink-0 items-center justify-between border-b border-white/10 bg-cab-800/90 px-3">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-300">
          {icon}
          {title}
        </div>
        <div className="flex items-center gap-1">{actions}</div>
      </header>
      <div className="min-h-0 flex-1 overflow-auto">{children}</div>
    </section>
  )
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-xs font-semibold uppercase tracking-wide text-slate-400">
      {label}
      {children}
    </label>
  )
}

export const inputClass =
  'w-full rounded-lg bg-cab-950/80 px-3 py-2 text-xs text-slate-100 outline-none ring-1 ring-white/10 transition focus:ring-accent-500 focus:shadow-[0_0_0_3px_rgba(47,156,244,0.15)]'
