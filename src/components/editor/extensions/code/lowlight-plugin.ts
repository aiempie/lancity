// TODO: check all the type errors and fix them

import { findChildren } from '@tiptap/core'
import type { Node as ProsemirrorNode } from '@tiptap/pm/model'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import highlight from 'highlight.js/lib/core'
import { areLowlightLanguagesLoaded, loadLowlightLanguages } from './lazy-lowlight'

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- upstream typing of lowlight / ProseMirror internals kept
function parseNodes(nodes: any[], className: string[] = []): { text: string; classes: string[] }[] {
  return nodes.flatMap(node => {
    const classes = [...className, ...(node.properties ? node.properties.className : [])]

    if (node.children) {
      return parseNodes(node.children, classes)
    }

    return {
      text: node.value,
      classes
    }
  })
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- upstream typing of lowlight / ProseMirror internals kept
function getHighlightNodes(result: any) {
  // `.value` for lowlight v1, `.children` for lowlight v2
  return result.value || result.children || []
}

function registered(aliasOrLanguage: string) {
  return Boolean(highlight.getLanguage(aliasOrLanguage))
}

function getDecorations({
  doc,
  name,
  lowlight,
  defaultLanguage
}: {
  doc: ProsemirrorNode
  name: string
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- upstream typing of lowlight / ProseMirror internals kept
  lowlight: any
  defaultLanguage: string | null | undefined
}) {
  const decorations: Decoration[] = []
  // Lancity: nothing to highlight until the grammars arrive; the plugin view asks for them.
  if (!areLowlightLanguagesLoaded()) return DecorationSet.empty

  findChildren(doc, node => node.type.name === name).forEach(block => {
    let from = block.pos + 1
    const language = block.node.attrs.language || defaultLanguage
    const languages = lowlight.listLanguages()

    const nodes =
      language && (languages.includes(language) || registered(language))
        ? getHighlightNodes(lowlight.highlight(language, block.node.textContent))
        : getHighlightNodes(lowlight.highlightAuto(block.node.textContent))

    parseNodes(nodes).forEach(node => {
      const to = from + node.text.length

      if (node.classes.length) {
        const decoration = Decoration.inline(from, to, {
          class: node.classes.join(' ')
        })

        decorations.push(decoration)
      }

      from = to
    })
  })

  return DecorationSet.create(doc, decorations)
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- upstream typing of lowlight / ProseMirror internals kept
function isFunction(param: () => any) {
  return typeof param === 'function'
}

export function LowlightPlugin({
  name,
  lowlight,
  defaultLanguage
}: {
  name: string
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- upstream typing of lowlight / ProseMirror internals kept
  lowlight: any
  defaultLanguage: string | null | undefined
}) {
  if (!['highlight', 'highlightAuto', 'listLanguages'].every(api => isFunction(lowlight[api]))) {
    throw Error('You should provide an instance of lowlight to use the code-block-lowlight extension')
  }

  const key = new PluginKey('lowlight')
  const hasCodeBlock = (doc: ProsemirrorNode) => findChildren(doc, node => node.type.name === name).length > 0
  const lowlightPlugin: Plugin = new Plugin({
    key,

    // Lancity: load the grammars the first time a code block is shown, then re-highlight every code block.
    view(view) {
      let requested = false
      const request = (doc: ProsemirrorNode) => {
        if (requested || areLowlightLanguagesLoaded() || !hasCodeBlock(doc)) return
        requested = true
        void loadLowlightLanguages().then(() => {
          if (!view.isDestroyed) view.dispatch(view.state.tr.setMeta(key, 'loaded'))
        })
      }
      request(view.state.doc)
      return { update: updated => request(updated.state.doc) }
    },

    state: {
      init: (_, { doc }) =>
        getDecorations({
          doc,
          name,
          lowlight,
          defaultLanguage
        }),
      apply: (transaction, decorationSet, oldState, newState) => {
        const oldNodeName = oldState.selection.$head.parent.type.name
        const newNodeName = newState.selection.$head.parent.type.name
        const oldNodes = findChildren(oldState.doc, node => node.type.name === name)
        const newNodes = findChildren(newState.doc, node => node.type.name === name)

        if (transaction.getMeta(key) === 'loaded')
          return getDecorations({ doc: transaction.doc, name, lowlight, defaultLanguage })
        if (
          transaction.docChanged &&
          // Apply decorations if:
          // selection includes named node,
          ([oldNodeName, newNodeName].includes(name) ||
            // OR transaction adds/removes named node,
            newNodes.length !== oldNodes.length ||
            // OR transaction has changes that completely encapsulate a node
            // (for example, a transaction that affects the entire document).
            // Such transactions can happen during collab syncing via y-prosemirror, for example.
            transaction.steps.some(
              step =>
                // @ts-expect-error type error
                step.from !== undefined &&
                // @ts-expect-error type error
                step.to !== undefined &&
                oldNodes.some(
                  node =>
                    // @ts-expect-error type error
                    node.pos >= step.from &&
                    // @ts-expect-error type error
                    node.pos + node.node.nodeSize <= step.to
                )
            ))
        ) {
          return getDecorations({
            doc: transaction.doc,
            name,
            lowlight,
            defaultLanguage
          })
        }

        return decorationSet.map(transaction.mapping, transaction.doc)
      }
    },

    props: {
      decorations(state) {
        return lowlightPlugin.getState(state)
      }
    }
  })

  return lowlightPlugin
}
