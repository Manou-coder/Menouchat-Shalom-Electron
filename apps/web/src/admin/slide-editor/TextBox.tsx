import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react';

import { strings, type SlideText } from '@menouchat/shared';

import { FONT_FAMILIES, moveText, resizeText, TEXT_LINE_HEIGHT } from './design.ts';
import { fromEditorDocument, slideTextExtensions, toEditorContent } from './rich-text.ts';

type DragKind = 'move' | 'left' | 'right';

/** A press that moves less than this, in page pixels, is a click. */
const CLICK_TOLERANCE = 4;

/**
 * A text of the slide, typed and styled in place. It is laid out in the design's own pixels
 * and scaled down as a whole, so its lines wrap the same on every screen. Once selected, its
 * border moves it, or selects all of it when clicked, and the handles on its sides change
 * where lines wrap.
 */
export function TextBox({
  text,
  scale,
  isSelected,
  startTyping,
  onSelect,
  onChange,
}: {
  text: SlideText;
  /** Page pixels for one design pixel. */
  scale: number;
  isSelected: boolean;
  /** For a new text: the caret goes in it at once. */
  startTyping: boolean;
  onSelect: (editor: Editor) => void;
  onChange: (change: Partial<SlideText>) => void;
}) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ kind: DragKind; pageX: number; pageY: number; from: SlideText }>(null);
  const [height, setHeight] = useState(0);

  const editor = useEditor({
    extensions: slideTextExtensions(text.fontSize),
    content: toEditorContent(text),
    // Typing ** or __ writes just that.
    enableInputRules: false,
    enablePasteRules: false,
    editorProps: {
      attributes: { 'aria-label': strings.admin.editor.textBox, dir: 'rtl' },
      // The browser would scroll the clipped picture to a text near its edge.
      handleScrollToSelection: () => true,
    },
    onFocus: ({ editor: focused }) => {
      onSelect(focused);
    },
    onUpdate: ({ editor: updated }) => {
      onChange({ paragraphs: fromEditorDocument(updated.state.doc) });
    },
  });

  // Before the browser paints, within the user's own click: phones only open their keyboard
  // for a focus made then.
  const focusOnMount = useRef(startTyping);
  useLayoutEffect(() => {
    if (focusOnMount.current) {
      focusOnMount.current = false;
      editor.view.focus();
    }
  }, [editor]);

  useEffect(() => {
    const body = bodyRef.current;
    if (body === null) {
      return undefined;
    }
    const observer = new ResizeObserver(() => {
      setHeight(body.offsetHeight);
    });
    observer.observe(body);
    return () => {
      observer.disconnect();
    };
  }, []);

  function startDrag(event: PointerEvent<HTMLElement>, kind: DragKind) {
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { kind, pageX: event.clientX, pageY: event.clientY, from: text };
  }

  function followDrag(event: PointerEvent<HTMLElement>) {
    if (drag.current === null) {
      return;
    }
    const { kind, pageX, pageY, from } = drag.current;
    const x = (event.clientX - pageX) / scale;
    const y = (event.clientY - pageY) / scale;
    const box =
      kind === 'move'
        ? moveText(from, { x: from.x + x, y: from.y + y })
        : resizeText(from, kind, x);
    onChange({ x: box.x, y: box.y, width: box.width });
  }

  function endDrag(event: PointerEvent<HTMLElement>) {
    if (drag.current === null) {
      return;
    }
    const { kind, pageX, pageY } = drag.current;
    drag.current = null;
    const moved = Math.hypot(event.clientX - pageX, event.clientY - pageY) > CLICK_TOLERANCE;
    if (kind === 'move' && !moved) {
      editor.commands.selectAll();
      editor.view.focus();
    }
  }

  function grip(kind: DragKind, className: string) {
    return (
      <div
        onPointerDown={(event) => {
          startDrag(event, kind);
        }}
        onPointerMove={followDrag}
        onPointerUp={endDrag}
        onPointerCancel={() => {
          drag.current = null;
        }}
        // Keeps the caret in the text while its frame is dragged.
        onMouseDown={(event) => {
          event.preventDefault();
        }}
        className={`absolute touch-none ${className}`}
      >
        {kind !== 'move' && (
          <span className="size-4 rounded-full border-2 border-[#b8892f] bg-white shadow-sm" />
        )}
      </div>
    );
  }

  const handle = 'top-1/2 grid size-8 -translate-y-1/2 cursor-ew-resize place-items-center';

  return (
    <div
      dir="ltr"
      className="group absolute"
      style={{
        left: text.x * scale,
        top: text.y * scale,
        width: text.width * scale,
        height: height * scale,
      }}
    >
      <div
        aria-hidden
        className={`pointer-events-none absolute -inset-1 rounded-sm border-2 ${isSelected ? 'border-[#d6a64d]' : 'border-transparent group-hover:border-dashed group-hover:border-[#d6a64d]'}`}
      />
      <div
        ref={bodyRef}
        dir="rtl"
        className="slide-text absolute top-0 left-0 origin-top-left"
        style={{
          width: text.width,
          transform: `scale(${String(scale)})`,
          color: text.color,
          fontFamily: `"${FONT_FAMILIES[text.font]}"`,
          fontSize: text.fontSize,
          fontWeight: 400,
          lineHeight: TEXT_LINE_HEIGHT,
        }}
      >
        <EditorContent editor={editor} />
      </div>
      {isSelected && (
        <>
          {grip('move', '-inset-x-4 -top-4 h-4 cursor-move')}
          {grip('move', '-inset-x-4 -bottom-4 h-4 cursor-move')}
          {grip('move', 'inset-y-0 -left-4 w-4 cursor-move')}
          {grip('move', 'inset-y-0 -right-4 w-4 cursor-move')}
          {grip('left', `${handle} -left-5`)}
          {grip('right', `${handle} -right-5`)}
        </>
      )}
    </div>
  );
}
