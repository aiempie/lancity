import { cn } from '@/lib/utils'

/** Square badge with the first letter of a workspace, like Plane's workspace logo fallback. */
export function WorkspaceLogo({ name, className }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        'flex size-6 shrink-0 items-center justify-center rounded-md bg-primary text-xs font-semibold text-primary-foreground uppercase',
        className
      )}
    >
      {name.trim().charAt(0) || '?'}
    </span>
  )
}

type LogoProps = { in_use?: string; emoji?: { value?: string }; icon?: { name?: string; color?: string } } | null

/** Project logo: the emoji the project chose, else a colored square with its identifier initial. */
export function ProjectLogo({
  logoProps,
  identifier,
  className
}: {
  logoProps: unknown
  identifier: string
  className?: string
}) {
  const logo = (logoProps ?? null) as LogoProps
  const emoji = logo?.in_use === 'emoji' ? logo.emoji?.value : undefined
  if (emoji) {
    const char = /^[0-9a-f-]+$/i.test(emoji)
      ? String.fromCodePoint(...emoji.split('-').map(part => parseInt(part, 16)))
      : emoji
    return (
      <span aria-hidden className={cn('flex size-5 shrink-0 items-center justify-center text-sm', className)}>
        {char}
      </span>
    )
  }
  return (
    <span
      aria-hidden
      style={{ backgroundColor: logo?.icon?.color ?? undefined }}
      className={cn(
        'flex size-5 shrink-0 items-center justify-center rounded bg-muted-foreground text-[10px] font-semibold text-white uppercase',
        className
      )}
    >
      {identifier.charAt(0)}
    </span>
  )
}

/** Round avatar with an image or the initial of the name. */
export function MemberAvatar({ name, image, className }: { name: string; image?: string | null; className?: string }) {
  return (
    <span
      title={name}
      className={cn(
        'flex size-5 shrink-0 items-center justify-center overflow-hidden rounded-full bg-secondary text-[10px] font-medium text-secondary-foreground uppercase ring-1 ring-background',
        className
      )}
    >
      {image ? (
        // eslint-disable-next-line @next/next/no-img-element -- user avatar of unknown size from the asset API
        <img src={image} alt='' className='size-full object-cover' />
      ) : (
        name.trim().charAt(0) || '?'
      )}
    </span>
  )
}
