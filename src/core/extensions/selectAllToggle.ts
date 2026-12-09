import { createChainableState, type AnyExtension, type CommandProps } from '@tiptap/core'
import StarterKit, { type StarterKitOptions } from '@tiptap/starter-kit'
import { AllSelection, Selection, TextSelection } from '@tiptap/pm/state'

type Command = (...args: unknown[]) => (props: CommandProps) => boolean
type Extendable = { extend(config: Record<string, unknown>): AnyExtension }

const TOGGLES: Record<string, string> = { bulletList: 'toggleBulletList', orderedList: 'toggleOrderedList', blockquote: 'toggleBlockquote' }

/**
 * After select-all (Ctrl/Cmd+A) the selection is a ProseMirror `AllSelection`, which sits at depth 0. Tiptap's list and quote
 * toggles only lift a block out when the selection is inside it, so a second press wrapped again instead of turning the list or
 * quote off. Turning it into a text selection over the same content first makes it behave like a drag selection.
 */
function withTextSelection(props: CommandProps): CommandProps {
  const { tr } = props
  if (!(tr.selection instanceof AllSelection)) return props
  tr.setSelection(TextSelection.between(Selection.atStart(tr.doc).$from, Selection.atEnd(tr.doc).$to))
  // The command reads `state.selection`, a snapshot of the transaction taken when the state was created.
  return { ...props, state: createChainableState({ state: props.state, transaction: tr }) }
}

/**
 * The Tiptap starter kit, with its list and quote toggles (buttons and shortcuts alike) working after select-all.
 * `options` is the starter kit's own option object. It is given to `configure` first: configuring an extended kit would drop it.
 */
export const createDocumentStarterKit = (options: Partial<StarterKitOptions>) =>
  StarterKit.configure(options).extend({
    addExtensions() {
      return (this.parent?.() ?? []).map((extension: AnyExtension) => {
        const command = TOGGLES[extension.name]
        if (!command) return extension
        return (extension as unknown as Extendable).extend({
          addOptions: () => extension.options,
          addCommands(this: { parent?: () => Record<string, Command> }) {
            const parent = this.parent?.() ?? {}
            const original = parent[command]
            return {
              ...parent,
              [command]:
                (...args: unknown[]) =>
                (props: CommandProps) =>
                  original?.(...args)(withTextSelection(props)) ?? false,
            }
          },
        })
      })
    },
  })
