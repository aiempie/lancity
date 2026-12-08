import { mergeAttributes } from '@tiptap/core'
import { Image as BaseImageExtension } from '@tiptap/extension-image'
// constants
import { CORE_EXTENSIONS } from '@/components/editor/constants/extension'
// local imports
import { ECustomImageAttributeNames } from './types'
import type {
  CustomImageExtensionOptions,
  TCustomImageAttributes,
  CustomImageExtensionType,
  CustomImageExtensionStorage,
  InsertImageComponentProps
} from './types'
import { DEFAULT_CUSTOM_IMAGE_ATTRIBUTES } from './utils'

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    [CORE_EXTENSIONS.CUSTOM_IMAGE]: {
      insertImageComponent: ({ file, pos, event }: InsertImageComponentProps) => ReturnType
    }
  }
  interface Storage {
    [CORE_EXTENSIONS.CUSTOM_IMAGE]: CustomImageExtensionStorage
  }
}

export const CustomImageExtensionConfig: CustomImageExtensionType = BaseImageExtension.extend<
  CustomImageExtensionOptions,
  CustomImageExtensionStorage
>({
  name: CORE_EXTENSIONS.CUSTOM_IMAGE,
  group: 'block',
  atom: true,

  addAttributes() {
    const attributes = {
      ...this.parent?.(),
      ...Object.values(ECustomImageAttributeNames).reduce(
        (acc, value) => {
          acc[value] = {
            default: DEFAULT_CUSTOM_IMAGE_ATTRIBUTES[value]
          }
          // Lancity: asset ids are numbers like "12". TipTap parses numeric attribute strings into numbers, which
          // breaks every `src.startsWith` check, so the source is always read back as a string.
          if (value === ECustomImageAttributeNames.SOURCE)
            Object.assign(acc[value], { parseHTML: (element: HTMLElement) => element.getAttribute('src') })
          return acc
        },
        {} as Record<ECustomImageAttributeNames, { default: TCustomImageAttributes[ECustomImageAttributeNames] }>
      )
    }

    return attributes
  },

  parseHTML() {
    return [
      {
        tag: 'image-component'
      }
    ]
  },

  renderHTML({ HTMLAttributes }) {
    return ['image-component', mergeAttributes(HTMLAttributes)]
  }
})
