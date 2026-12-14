import { type RefObject, useMemo, useRef } from "react";

export function LineNumberedTextarea({
  id,
  value,
  onChange,
  placeholder,
  rows = 10,
  textareaRef,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  rows?: number;
  textareaRef?: RefObject<HTMLTextAreaElement | null>;
}) {
  const internalRef = useRef<HTMLTextAreaElement>(null);
  const textarea = textareaRef ?? internalRef;
  const gutterRef = useRef<HTMLPreElement>(null);
  const lineCount = Math.max(1, value.split("\n").length);
  const lineNumbers = useMemo(
    () => Array.from({ length: lineCount }, (_, index) => index + 1).join("\n"),
    [lineCount],
  );

  function syncScroll() {
    if (gutterRef.current && textarea.current) {
      gutterRef.current.scrollTop = textarea.current.scrollTop;
    }
  }

  return (
    <div className="line-editor">
      <pre ref={gutterRef} className="line-editor-gutter" aria-hidden="true">
        {lineNumbers}
      </pre>
      <textarea
        ref={textarea}
        id={id}
        rows={rows}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onScroll={syncScroll}
        placeholder={placeholder}
        spellCheck={false}
      />
    </div>
  );
}
