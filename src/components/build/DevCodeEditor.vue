<script setup lang="ts">
import { autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap } from '@codemirror/autocomplete'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { css } from '@codemirror/lang-css'
import { html } from '@codemirror/lang-html'
import { php } from '@codemirror/lang-php'
import { sql } from '@codemirror/lang-sql'
import { bracketMatching, defaultHighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { EditorState, type Extension } from '@codemirror/state'
import { oneDark } from '@codemirror/theme-one-dark'
import { EditorView, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers } from '@codemirror/view'
import { onMounted, onUnmounted, ref, watch } from 'vue'

const props = defineProps<{
  modelValue: string
  lang: string
}>()

const emit = defineEmits<{ 'update:modelValue': [string]; save: [] }>()

const host = ref<HTMLElement | null>(null)
let view: EditorView | null = null
let syncing = false

function langExtension(lang: string): Extension {
  switch (lang) {
    case 'HTML':
      return html({ autoCloseTags: true, matchClosingTags: true })
    case 'PHP':
      return php()
    case 'CSS':
      return css()
    case 'SQL':
      return sql()
    default:
      return html()
  }
}

function buildExtensions(lang: string): Extension[] {
  return [
    lineNumbers(),
    highlightActiveLineGutter(),
    highlightActiveLine(),
    langExtension(lang),
    bracketMatching(),
    closeBrackets(),
    autocompletion({ activateOnTyping: true }),
    history(),
    syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
    oneDark,
    EditorView.lineWrapping,
    keymap.of([
      ...closeBracketsKeymap,
      ...completionKeymap,
      ...defaultKeymap,
      ...historyKeymap,
      indentWithTab,
      {
        key: 'Mod-s',
        run: () => {
          emit('save')
          return true
        }
      }
    ]),
    EditorView.theme({
      '&': { height: '100%' },
      '.cm-scroller': {
        fontFamily: 'Consolas, Menlo, monospace',
        fontSize: '12.5px',
        lineHeight: '1.72'
      },
      '.cm-content': { padding: '12px 0 var(--dev-foot-h, 108px)' },
      '.cm-gutters': {
        background: '#151b22',
        border: 'none',
        color: '#64748b'
      },
      '&.cm-focused': { outline: 'none' }
    }),
    EditorView.updateListener.of((update) => {
      if (!update.docChanged) return
      syncing = true
      emit('update:modelValue', update.state.doc.toString())
      queueMicrotask(() => {
        syncing = false
      })
    })
  ]
}

function createView() {
  if (!host.value) return
  view?.destroy()
  view = new EditorView({
    state: EditorState.create({
      doc: props.modelValue,
      extensions: buildExtensions(props.lang)
    }),
    parent: host.value
  })
}

onMounted(createView)

watch(
  () => props.modelValue,
  (value) => {
    if (!view || syncing) return
    const cur = view.state.doc.toString()
    if (value === cur) return
    view.dispatch({
      changes: { from: 0, to: cur.length, insert: value }
    })
  }
)

watch(
  () => props.lang,
  () => createView()
)

onUnmounted(() => {
  view?.destroy()
  view = null
})
</script>

<template>
  <div ref="host" class="dev-cm-host" />
</template>

<style scoped>
.dev-cm-host{
  height:100%;min-height:100%;width:100%;
  background:#1e293b;
}
.dev-cm-host :deep(.cm-editor){height:100%;}
.dev-cm-host :deep(.cm-scroller){overflow:auto;}
</style>
