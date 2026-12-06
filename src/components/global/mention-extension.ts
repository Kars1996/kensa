import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Node, mergeAttributes } from '@tiptap/react';

import {
  mentionLabel,
  mentionQuery,
  mentionSyntax,
  readMention,
  type MentionHost,
  type MentionPerson
} from '@/lib/mention-model';
import { nameOfMention } from '@/lib/mention-names';

/** The word being typed after an `@`, and where it is, as the popup needs it. */
export type MentionState = {
  query: string;
  /** The range the chosen mention replaces, `@` included. */
  from: number;
  to: number;
  /** The caret's box on screen, for placing the popup. */
  rect: () => DOMRect;
};

export type MentionOptions = {
  /** The host of the text, read when needed. Without one (a personal note) nothing is a mention. */
  host: () => MentionHost | null;
  /** Called as the typed word changes, and with null when it ends. */
  onState: (state: MentionState | null) => void;
  /** Called for a key while the popup is open. True means it was used. */
  onKey: (event: KeyboardEvent) => boolean;
};

const key = new PluginKey('kensa-mention');

/**
 * A person in the text: a chip in the editor, `@name` or `@<id>` in the saved markdown. Typing `@`
 * opens a popup through `onState`. The popup itself is React, in `MentionPopup`.
 */
export function createMention(options: MentionOptions) {
  return Node.create({
    name: 'mention',
    group: 'inline',
    inline: true,
    atom: true,
    selectable: true,

    addAttributes() {
      return {
        raw: { default: '' },
        label: { default: '' }
      };
    },

    parseHTML() {
      return [{ tag: 'span[data-mention]' }];
    },

    renderHTML({ node, HTMLAttributes }) {
      return [
        'span',
        mergeAttributes(HTMLAttributes, { 'data-mention': '', class: 'kensa-mention' }),
        node.attrs.label as string
      ];
    },

    renderText({ node }) {
      return node.attrs.raw as string;
    },

    markdownTokenizer: {
      name: 'mention',
      level: 'inline',
      // Only an `@` after a space or a bracket is a mention, so an email address is not.
      start: (src: string) => {
        const match = /(^|[\s([,;:"'])@/.exec(src);
        return match ? match.index + match[1].length : -1;
      },
      tokenize: (src: string) => {
        const host = options.host();
        const found = host && readMention(host, src);
        if (!host || !found) return undefined;
        return { type: 'mention', raw: found.raw, label: labelFor(host, found.raw) };
      }
    },

    parseMarkdown(token, helpers) {
      void helpers;
      const raw = String(token.raw ?? '');
      const label = String(token.label ?? raw);
      return { type: 'mention', attrs: { raw, label } };
    },

    renderMarkdown(node) {
      return String(node.attrs?.raw ?? '');
    },

    addProseMirrorPlugins() {
      let dismissedAt = -1;
      return [
        new Plugin({
          key,
          view: () => ({
            update: (view) => {
              const { selection } = view.state;
              const { $from } = selection;
              if (!options.host() || !selection.empty || $from.parent.type.spec.code) {
                return options.onState(null);
              }
              const before = $from.parent.textBetween(0, $from.parentOffset, undefined, '￼');
              const asked = mentionQuery(before);
              if (!asked) return options.onState(null);
              const from = $from.start() + asked.from;
              if (from === dismissedAt) return options.onState(null);
              options.onState({
                query: asked.query,
                from,
                to: $from.pos,
                rect: () => {
                  const box = view.coordsAtPos($from.pos);
                  return new DOMRect(box.left, box.top, 0, box.bottom - box.top);
                }
              });
            },
            destroy: () => options.onState(null)
          }),
          props: {
            handleKeyDown: (view, event) => {
              if (event.key === 'Escape') {
                const { $from } = view.state.selection;
                const before = $from.parent.textBetween(0, $from.parentOffset, undefined, '￼');
                const asked = mentionQuery(before);
                if (asked) {
                  dismissedAt = $from.start() + asked.from;
                  options.onState(null);
                }
                return options.onKey(event);
              }
              return options.onKey(event);
            }
          }
        })
      ];
    }
  });
}

/** The node for a person, as the host writes it. */
export function mentionNode(host: MentionHost, person: MentionPerson) {
  return {
    type: 'mention',
    attrs: { raw: mentionSyntax(host, person), label: mentionLabel(person) }
  };
}

/** The chip text for a mention read from saved markdown. */
export function labelFor(host: MentionHost, raw: string): string {
  const found = readMention(host, raw);
  if (!found) return raw;
  return `@${nameOfMention(host, found.key) ?? raw.replace(/^@<?|>$/g, '')}`;
}
