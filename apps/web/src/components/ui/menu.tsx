import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

export type MenuItem = {
  label: string
  icon?: LucideIcon
  onSelect: () => void
  disabled?: boolean
  tone?: 'default' | 'danger'
}

type MenuProps = {
  label: string
  trigger: ReactNode
  triggerClassName?: string
  disabled?: boolean
  items: MenuItem[]
  header?: ReactNode
  align?: 'start' | 'end'
}

export function Menu({
  label,
  trigger,
  triggerClassName,
  disabled,
  items,
  header,
  align = 'end',
}: MenuProps) {
  const [open, setOpen] = useState(false)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const id = useId()

  useLayoutEffect(() => {
    const trigger = buttonRef.current
    const menu = menuRef.current
    if (!open || !trigger || !menu) return

    function positionMenu(trigger: HTMLButtonElement, menu: HTMLDivElement) {
      const margin = 8
      const anchor = trigger.getBoundingClientRect()
      const { clientWidth, clientHeight } = document.documentElement
      const below = clientHeight - anchor.bottom - 2 * margin
      const above = anchor.top - 2 * margin
      const height = menu.scrollHeight + menu.offsetHeight - menu.clientHeight
      const placeAbove = height > below && above > below
      const available = Math.max(0, placeAbove ? above : below)

      menu.style.maxHeight = available + 'px'
      const width = menu.offsetWidth
      const left = align === 'end' ? anchor.right - width : anchor.left
      menu.style.left =
        Math.max(margin, Math.min(left, clientWidth - width - margin)) + 'px'
      menu.style.top =
        (placeAbove
          ? anchor.top - margin - menu.offsetHeight
          : anchor.bottom + margin) + 'px'
    }

    const update = () => positionMenu(trigger, menu)
    update()
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, true)
    const observer = new ResizeObserver(update)
    observer.observe(trigger)
    observer.observe(menu)
    return () => {
      window.removeEventListener('resize', update)
      window.removeEventListener('scroll', update, true)
      observer.disconnect()
    }
  }, [align, open])

  useEffect(() => {
    if (!open) return
    menuRef.current
      ?.querySelector<HTMLElement>('[role="menuitem"]:not(:disabled)')
      ?.focus()
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node
      if (
        !menuRef.current?.contains(target) &&
        !buttonRef.current?.contains(target)
      ) {
        setOpen(false)
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [open])

  function close() {
    setOpen(false)
    buttonRef.current?.focus()
  }

  function onMenuKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const entries = Array.from(
      menuRef.current?.querySelectorAll<HTMLElement>(
        '[role="menuitem"]:not(:disabled)',
      ) ?? [],
    )
    const index = entries.indexOf(document.activeElement as HTMLElement)
    if (event.key === 'Escape') {
      event.preventDefault()
      close()
    } else if (event.key === 'ArrowDown') {
      event.preventDefault()
      entries[(index + 1) % entries.length]?.focus()
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      entries[(index - 1 + entries.length) % entries.length]?.focus()
    } else if (event.key === 'Home') {
      event.preventDefault()
      entries[0]?.focus()
    } else if (event.key === 'End') {
      event.preventDefault()
      entries[entries.length - 1]?.focus()
    } else if (event.key === 'Tab') {
      close()
    }
  }

  return (
    <div className="relative">
      <button
        ref={buttonRef}
        type="button"
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={label}
        className={triggerClassName}
        onClick={() => setOpen((value) => !value)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') {
            event.preventDefault()
            setOpen(true)
          }
        }}
      >
        {trigger}
      </button>
      {open &&
        createPortal(
          <div
            id={id}
            ref={menuRef}
            role="menu"
            aria-label={label}
            onKeyDown={onMenuKeyDown}
            className="fixed z-50 w-max min-w-[min(13rem,calc(100vw_-_16px))] max-w-[min(20rem,calc(100vw_-_16px))] overflow-y-auto rounded-xl border border-border bg-card p-1.5 shadow-xl shadow-black/10"
          >
            {header && (
              <div className="border-b border-border px-2.5 pb-2.5 pt-1.5">
                {header}
              </div>
            )}
            {items.map((item) => {
              const Icon = item.icon
              return (
                <button
                  key={item.label}
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  disabled={item.disabled}
                  onClick={() => {
                    close()
                    item.onSelect()
                  }}
                  className={cn(
                    'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm outline-none transition-colors hover:bg-secondary focus-visible:bg-secondary disabled:pointer-events-none disabled:opacity-55',
                    item.tone === 'danger' ? 'text-danger' : 'text-foreground',
                  )}
                >
                  {Icon && (
                    <Icon
                      aria-hidden="true"
                      size={16}
                      className="shrink-0 opacity-80"
                    />
                  )}
                  {item.label}
                </button>
              )
            })}
          </div>,
          document.body,
        )}
    </div>
  )
}
