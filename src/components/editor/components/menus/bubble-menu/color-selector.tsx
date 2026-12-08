import { useEditorTranslations } from '@/components/editor/i18n'
import type { Editor } from '@tiptap/react'
import { DeactivatedOutline, TextOutline } from '@/components/editor/icons'
import { useMemo } from 'react'
import { Icon } from '@/components/editor/propel/components/icon'
import { IconButton } from '@/components/editor/propel/elements/icon-button'
import { PopoverPopup } from '@/components/editor/propel/elements/popover'
import { ToolbarMenuTriggerButton, ToolbarMenuTriggerLabel } from '@/components/editor/propel/elements/toolbar'
// editor utils
import { cn } from '@/lib/utils'
// constants
import { COLORS_LIST } from '@/components/editor/constants/common'
// local imports
import { FloatingMenuRoot } from '../floating-menu/root'
import { useFloatingMenu } from '../floating-menu/use-floating-menu'
import { BackgroundColorItem, TextColorItem } from '../menu-items'
import type { EditorStateType } from './root'

type Props = {
  editor: Editor
  editorState: EditorStateType
}

export function BubbleMenuColorSelector(props: Props) {
  const { editor, editorState } = props
  const t = useEditorTranslations()
  // floating ui
  const { options, getReferenceProps, getFloatingProps } = useFloatingMenu({})

  const activeTextColor = useMemo(() => editorState.color, [editorState.color])
  const activeBackgroundColor = useMemo(() => editorState.backgroundColor, [editorState.backgroundColor])

  return (
    <FloatingMenuRoot
      classNames={{
        buttonContainer: 'h-full'
      }}
      renderButton={buttonProps => (
        <ToolbarMenuTriggerButton {...buttonProps} size='sm' data-popup-open={options.context.open ? '' : undefined} />
      )}
      menuButton={
        <>
          <ToolbarMenuTriggerLabel>{t('colors.color')}</ToolbarMenuTriggerLabel>
          <span
            className={cn('grid size-6 flex-shrink-0 place-items-center rounded-sm border-[0.5px] border-strong', {
              'bg-surface-1': !activeBackgroundColor
            })}
            style={{
              backgroundColor: activeBackgroundColor ? activeBackgroundColor.backgroundColor : 'transparent'
            }}
          >
            <TextOutline
              className={cn('size-3.5', {
                'text-fg-primary': !activeTextColor
              })}
              style={{
                color: activeTextColor ? activeTextColor.textColor : 'inherit'
              }}
            />
          </span>
        </>
      }
      options={options}
      getFloatingProps={getFloatingProps}
      getReferenceProps={getReferenceProps}
    >
      <PopoverPopup variant='rich' render={<section className='mt-1' />}>
        <div className='space-y-1.5'>
          <p className='text-body-xs-medium text-fg-secondary'>{t('colors.textColors')}</p>
          <div role='group' aria-label={t('colors.textColors')} className='flex items-center gap-2'>
            {COLORS_LIST.map(color => (
              <button
                key={color.key}
                type='button'
                aria-label={t('colors.textColorOf', { color: color.label })}
                aria-pressed={activeTextColor?.key === color.key}
                className={cn(
                  'size-6 shrink-0 cursor-pointer rounded-sm border-xs border-subtle transition-opacity outline-none hover:opacity-60 focus-visible:ring-2 focus-visible:ring-accent-strong focus-visible:ring-offset-1',
                  activeTextColor?.key === color.key && 'ring-2 ring-accent-strong ring-offset-1'
                )}
                style={{
                  backgroundColor: color.textColor
                }}
                onClick={() => TextColorItem(editor).command({ color: color.key })}
              />
            ))}
            <IconButton
              type='button'
              variant='secondary'
              size='sm'
              aria-label={t('colors.clearTextColor')}
              onClick={() => TextColorItem(editor).command({ color: undefined })}
            >
              <Icon icon={DeactivatedOutline} />
            </IconButton>
          </div>
        </div>
        <div className='space-y-1.5'>
          <p className='text-body-xs-medium text-fg-secondary'>{t('colors.backgroundColors')}</p>
          <div role='group' aria-label={t('colors.backgroundColors')} className='flex items-center gap-2'>
            {COLORS_LIST.map(color => (
              <button
                key={color.key}
                type='button'
                aria-label={t('colors.backgroundColorOf', { color: color.label })}
                aria-pressed={activeBackgroundColor?.key === color.key}
                className={cn(
                  'size-6 shrink-0 cursor-pointer rounded-sm border-xs border-subtle transition-opacity outline-none hover:opacity-60 focus-visible:ring-2 focus-visible:ring-accent-strong focus-visible:ring-offset-1',
                  activeBackgroundColor?.key === color.key && 'ring-2 ring-accent-strong ring-offset-1'
                )}
                style={{
                  backgroundColor: color.backgroundColor
                }}
                onClick={() => BackgroundColorItem(editor).command({ color: color.key })}
              />
            ))}
            <IconButton
              type='button'
              variant='secondary'
              size='sm'
              aria-label={t('colors.clearBackgroundColor')}
              onClick={() => BackgroundColorItem(editor).command({ color: undefined })}
            >
              <Icon icon={DeactivatedOutline} />
            </IconButton>
          </div>
        </div>
      </PopoverPopup>
    </FloatingMenuRoot>
  )
}
