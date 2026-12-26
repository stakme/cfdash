import { useEffect, useRef } from "react";
import { EditorState, Compartment } from "@codemirror/state";
import { EditorView, keymap, lineNumbers, highlightActiveLineGutter, highlightActiveLine } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { sql, StandardSQL } from "@codemirror/lang-sql";
import { oneDark } from "@codemirror/theme-one-dark";
import { defaultHighlightStyle, syntaxHighlighting } from "@codemirror/language";

const lightBaseTheme = EditorView.theme({
  "&": {
    backgroundColor: "var(--color-surface)",
    color: "var(--gray-12)",
  },
  ".cm-content": {
    padding: "10px 0",
    caretColor: "var(--accent-9)",
  },
  ".cm-line": {
    padding: "0 14px",
  },
  ".cm-activeLine": {
    backgroundColor: "var(--gray-a2)",
  },
  ".cm-activeLineGutter": {
    backgroundColor: "var(--gray-a3)",
    color: "var(--gray-12)",
  },
  ".cm-gutters": {
    color: "var(--gray-9)",
    minWidth: "40px",
  },
  ".cm-lineNumbers .cm-gutterElement": {
    padding: "0 10px 0 8px",
  },
});

const darkBaseTheme = EditorView.theme({
  "&": {
    fontSize: "13px",
  },
  ".cm-content": {
    padding: "10px 0",
  },
  ".cm-line": {
    padding: "0 14px",
  },
  ".cm-gutters": {
    minWidth: "40px",
  },
});

export function SqlEditor({ value, theme, onChange, onRun, onSave, editorRef }) {
  const hostRef = useRef(null);
  const viewRef = useRef(null);
  const themeCompartment = useRef(new Compartment());
  const callbacksRef = useRef({ onChange, onRun, onSave });

  useEffect(() => {
    callbacksRef.current = { onChange, onRun, onSave };
  }, [onChange, onRun, onSave]);

  useEffect(() => {
    if (!hostRef.current) return undefined;

    const runKeymap = keymap.of([
      {
        key: "Mod-Enter",
        run: () => {
          callbacksRef.current.onRun?.();
          return true;
        },
      },
      {
        key: "Mod-s",
        preventDefault: true,
        run: () => {
          callbacksRef.current.onSave?.();
          return true;
        },
      },
    ]);

    const startState = EditorState.create({
      doc: value || "",
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightActiveLine(),
        history(),
        sql({ dialect: StandardSQL }),
        runKeymap,
        keymap.of([indentWithTab, ...defaultKeymap, ...historyKeymap]),
        themeCompartment.current.of(
          theme === "dark"
            ? [oneDark, darkBaseTheme]
            : [syntaxHighlighting(defaultHighlightStyle, { fallback: true }), lightBaseTheme],
        ),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            callbacksRef.current.onChange?.(update.state.doc.toString());
          }
        }),
      ],
    });

    const view = new EditorView({
      state: startState,
      parent: hostRef.current,
    });
    viewRef.current = view;
    if (editorRef) {
      editorRef.current = {
        insertAtCursor(snippet) {
          const sel = view.state.selection.main;
          const doc = view.state.doc;
          const before = sel.from > 0 ? doc.sliceString(sel.from - 1, sel.from) : "";
          const after = sel.to < doc.length ? doc.sliceString(sel.to, sel.to + 1) : "";
          const needsLeading = before && /[A-Za-z0-9_"`]/.test(before);
          const needsTrailing = after && /[A-Za-z0-9_"`]/.test(after);
          const text = `${needsLeading ? " " : ""}${snippet}${needsTrailing ? " " : ""}`;
          view.dispatch({
            changes: { from: sel.from, to: sel.to, insert: text },
            selection: { anchor: sel.from + text.length },
          });
          view.focus();
        },
      };
    }

    return () => {
      if (editorRef) editorRef.current = null;
      view.destroy();
      viewRef.current = null;
    };
  }, []);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (value !== current) {
      view.dispatch({
        changes: { from: 0, to: current.length, insert: value || "" },
      });
    }
  }, [value]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: themeCompartment.current.reconfigure(
        theme === "dark"
          ? [oneDark, darkBaseTheme]
          : [syntaxHighlighting(defaultHighlightStyle, { fallback: true }), lightBaseTheme],
      ),
    });
  }, [theme]);

  return <div ref={hostRef} className="cm-host" />;
}
