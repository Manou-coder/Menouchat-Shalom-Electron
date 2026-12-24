import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import { Copy, Move, Trash2 } from 'lucide-react';
import {
  Fragment,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';

import { SLIDE_DESIGN_SIZE, strings, type SlideText } from '@menouchat/shared';

import {
  FONT_FAMILIES,
  isBlank,
  moveText,
  resizeText,
  stretchText,
  TEXT_LINE_HEIGHT,
  type Corner,
} from './design.ts';
import { FrameCanvas } from './FrameCanvas.tsx';
import { FRAMES } from './frames.ts';
import type { StepGroup } from './history.ts';
import {
  fromEditorDocument,
  letterSizes,
  scaleLetters,
  slideTextExtensions,
  toEditorContent,
} from './rich-text.ts';
import { snapMove, type Box, type Guides } from './spacing.ts';

const labels = strings.admin.editor;

type DragKind = 'move' | 'left' | 'right' | Corner;

const CORNERS: Record<Corner, string> = {
  'top-left': '-top-5 -left-5 cursor-nwse-resize',
  'top-right': '-top-5 -right-5 cursor-nesw-resize',
  'bottom-left': '-bottom-5 -left-5 cursor-nesw-resize',
  'bottom-right': '-right-5 -bottom-5 cursor-nwse-resize',
};

function isCorner(kind: DragKind): kind is Corner {
  return kind in CORNERS;
}

/** Below this height, in page pixels, a side has no room for a handle and two corners. */
const SHORT_FRAME = 72;

/** A press that moves less than this, in page pixels, is a click. */
const CLICK_TOLERANCE = 4;

/** How close to a line a dragged text snaps to it, in page pixels. */
const SNAP_DISTANCE = 6;

/** Half the width of the buttons under a text, in page pixels. */
const ACTIONS_HALF_WIDTH = 74;

/** The room the buttons under a text take beyond the frame, in page pixels. */
const ACTIONS_ROOM = 56;

/** Where the buttons fit in the picture: under the text, else over it, else inside. */
function actionsPlace(top: number, height: number, pictureHeight: number): string {
  if (top + height + ACTIONS_ROOM <= pictureHeight) {
    return 'top-full mt-2.5';
  }
  return top >= ACTIONS_ROOM ? 'bottom-full mb-2.5' : 'bottom-1';
}

/**
 * A text of the slide, typed and styled in place. It is laid out in the design's own pixels
 * and scaled down as a whole, so its lines wrap the same on every screen. Once selected, its
 * border moves it, or selects all of it when clicked, the handles on its sides change where
 * lines wrap, and its corners make the letters larger or smaller. Buttons under it copy and
 * remove it, with a larger handle to move it on touch screens: the border is thin for a finger.
 */
export function TextBox({
  text,
  height,
  others,
  scale,
  isSelected,
  startTyping,
  onSelect,
  onChange,
  onHeight,
  onDuplicate,
  onRemove,
}: {
  text: SlideText;
  /** The height of its lines, in design pixels, as last given to `onHeight`. */
  height: number;
  /** The slide's other texts, to line this one up with. */
  others: readonly Box[];
  /** Page pixels for one design pixel. */
  scale: number;
  isSelected: boolean;
  /** For a new text: the caret goes in it at once. */
  startTyping: boolean;
  onSelect: (editor: Editor) => void;
  /** Changes of the same group are undone together. */
  onChange: (change: Partial<SlideText>, group?: StepGroup) => void;
  onHeight: (height: number) => void;
  /** Left out when there is nothing to copy, or no room for a copy. */
  onDuplicate: (() => void) | undefined;
  onRemove: () => void;
}) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{
    kind: DragKind;
    pageX: number;
    pageY: number;
    from: SlideText;
    sizes: number[];
    group: StepGroup;
  }>(null);
  /** While a corner is dragged: the box it makes, shown by scaling the text as it is. */
  const [stretch, setStretch] = useState<ReturnType<typeof stretchText>>();
  const [guides, setGuides] = useState<Guides>({});
  /** Set through a drag, so that the move handle stays under the finger. */
  const [heldPlace, setHeldPlace] = useState<string>();

  /** The paragraphs the editor holds, to tell when an undo puts others in their place. */
  const held = useRef(text.paragraphs);
  /** While the editor is changed as part of a drag. */
  const dragGroup = useRef<StepGroup>(undefined);

  const editor = useEditor({
    extensions: slideTextExtensions(text.fontSize),
    content: toEditorContent(text),
    // Typing ** or __ writes just that.
    enableInputRules: false,
    enablePasteRules: false,
    editorProps: {
      attributes: { 'aria-label': labels.textBox, dir: 'rtl' },
      // The browser would scroll the clipped picture to a text near its edge.
      handleScrollToSelection: () => true,
      handleDOMEvents: {
        // A phone's own undo gesture would undo typing behind the editor's back.
        beforeinput: (_view, event) => {
          const isHistory = event.inputType.startsWith('history');
          if (isHistory) {
            event.preventDefault();
          }
          return isHistory;
        },
      },
    },
    onFocus: ({ editor: focused }) => {
      onSelect(focused);
    },
    onUpdate: ({ editor: updated }) => {
      held.current = fromEditorDocument(updated.state.doc);
      onChange({ paragraphs: held.current }, dragGroup.current);
    },
  });

  useEffect(() => {
    if (text.paragraphs !== held.current) {
      held.current = text.paragraphs;
      const caret = editor.state.selection.from;
      editor
        .chain()
        .setContent(toEditorContent(text), { emitUpdate: false })
        .setTextSelection(caret)
        .run();
    }
  }, [editor, text]);

  // Before the browser paints, within the user's own click: phones only open their keyboard
  // for a focus made then.
  const focusOnMount = useRef(startTyping);
  useLayoutEffect(() => {
    if (focusOnMount.current) {
      focusOnMount.current = false;
      editor.view.focus();
    }
  }, [editor]);

  const reportHeight = useEffectEvent(onHeight);
  useEffect(() => {
    const body = bodyRef.current;
    if (body === null) {
      return undefined;
    }
    const observer = new ResizeObserver(() => {
      reportHeight(body.offsetHeight);
    });
    observer.observe(body);
    return () => {
      observer.disconnect();
    };
  }, []);

  const shown = stretch ?? { ratio: 1, x: text.x, y: text.y, width: text.width };
  const shownHeight = height * shown.ratio * scale;

  const place =
    heldPlace ?? actionsPlace(text.y * scale, height * scale, SLIDE_DESIGN_SIZE.height * scale);

  function startDrag(event: PointerEvent<HTMLElement>, kind: DragKind) {
    event.currentTarget.setPointerCapture(event.pointerId);
    const sizes = letterSizes(editor, text.fontSize);
    drag.current = {
      kind,
      pageX: event.clientX,
      pageY: event.clientY,
      from: text,
      sizes,
      group: { name: `drag-${text.id}-${String(event.timeStamp)}`, pause: Infinity },
    };
    setHeldPlace(place);
  }

  function followDrag(event: PointerEvent<HTMLElement>) {
    if (drag.current === null) {
      return;
    }
    const { kind, pageX, pageY, from, sizes, group } = drag.current;
    const x = (event.clientX - pageX) / scale;
    const y = (event.clientY - pageY) / scale;
    if (isCorner(kind)) {
      setStretch(stretchText({ ...from, height }, sizes, kind, { x, y }));
      return;
    }
    if (kind === 'move') {
      const to = { x: from.x + x, y: from.y + y };
      const snap = snapMove(to, { width: from.width, height }, others, SNAP_DISTANCE / scale);
      const moved = moveText(from, snap);
      setGuides(snap.guides);
      onChange({ x: moved.x, y: moved.y }, group);
    } else {
      const resized = resizeText(from, kind, x);
      onChange({ x: resized.x, y: resized.y, width: resized.width }, group);
    }
  }

  function leaveDrag() {
    drag.current = null;
    setHeldPlace(undefined);
    setStretch(undefined);
    setGuides({});
  }

  function endDrag(event: PointerEvent<HTMLElement>) {
    if (drag.current === null) {
      return;
    }
    const { kind, pageX, pageY, group } = drag.current;
    leaveDrag();
    const moved = Math.hypot(event.clientX - pageX, event.clientY - pageY) > CLICK_TOLERANCE;
    if (stretch !== undefined) {
      const { x, y, width } = moveText({ ...text, width: stretch.width }, stretch);
      onChange({ x, y, width }, group);
      dragGroup.current = group;
      scaleLetters(editor, text.fontSize, stretch.ratio);
      dragGroup.current = undefined;
    }
    if (kind === 'move' && !moved) {
      editor.commands.selectAll();
      editor.view.focus();
    }
  }

  /** For what is pressed around the text while typing in it. */
  const keepCaret = (event: MouseEvent<HTMLElement>) => {
    event.preventDefault();
  };

  function grip(kind: DragKind, className: string, knob?: ReactNode) {
    return (
      <div
        onPointerDown={(event) => {
          startDrag(event, kind);
        }}
        onPointerMove={followDrag}
        onPointerUp={endDrag}
        onPointerCancel={leaveDrag}
        onMouseDown={keepCaret}
        className={`touch-none ${className}`}
      >
        {knob}
      </div>
    );
  }

  const knobClass = 'border-2 border-[#b8892f] bg-white shadow-sm';
  const sideKnob = <span className={`h-5 w-2.5 rounded-full ${knobClass}`} />;
  const cornerKnob = <span className={`size-4 rounded-full ${knobClass}`} />;
  // A short frame gets one of each, on opposite sides, for fingers not to mix them up.
  const isShort = shownHeight < SHORT_FRAME;
  const allCorners: Corner[] = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];
  // Of the two bottom corners, one that is still in the picture.
  const sizeOnLeft = shown.x + shown.width > SLIDE_DESIGN_SIZE.width && shown.x >= 0;
  const shortCorner: Corner = sizeOnLeft ? 'bottom-left' : 'bottom-right';
  const corners = isBlank(text) ? [] : isShort ? [shortCorner] : allCorners;
  const hasBothSides = !isShort || corners.length === 0;
  // Kept inside the picture, which clips them, when the text is near one of its sides.
  const pictureWidth = SLIDE_DESIGN_SIZE.width * scale;
  const actionsCentre =
    Math.min(
      Math.max((shown.x + shown.width / 2) * scale, ACTIONS_HALF_WIDTH),
      pictureWidth - ACTIONS_HALF_WIDTH,
    ) -
    shown.x * scale;
  const actionClass = `grid size-11 place-items-center rounded-full border border-border bg-white text-[#2b2219] shadow-md focus-visible:outline-3 focus-visible:outline-focus disabled:opacity-60 ${heldPlace === undefined ? '' : 'invisible'}`;
  const handle =
    'absolute top-1/2 grid size-8 -translate-y-1/2 cursor-ew-resize place-items-center';

  return (
    <div
      dir="ltr"
      // Its buttons over the texts around it.
      className={`group absolute ${isSelected ? 'z-10' : ''}`}
      style={{
        left: shown.x * scale,
        top: shown.y * scale,
        width: shown.width * scale,
        height: shownHeight,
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
          padding: text.frame === undefined ? undefined : FRAMES[text.frame].padding,
          transform: `scale(${String(scale * shown.ratio)})`,
          color: text.color,
          fontFamily: `"${FONT_FAMILIES[text.font]}"`,
          fontSize: text.fontSize,
          fontWeight: 400,
          lineHeight: TEXT_LINE_HEIGHT,
        }}
      >
        {text.frame !== undefined && (
          <FrameCanvas
            frame={text.frame}
            width={text.width}
            height={height}
            scale={scale * shown.ratio}
          />
        )}
        {/* Over its frame. */}
        <EditorContent editor={editor} className="relative" />
      </div>
      {guides.x !== undefined && (
        <div
          aria-hidden
          className="pointer-events-none absolute w-px bg-[#e0218a]"
          style={{
            left: (guides.x - shown.x) * scale,
            top: -shown.y * scale,
            height: SLIDE_DESIGN_SIZE.height * scale,
          }}
        />
      )}
      {guides.y !== undefined && (
        <div
          aria-hidden
          className="pointer-events-none absolute h-px bg-[#e0218a]"
          style={{
            left: -shown.x * scale,
            top: (guides.y - shown.y) * scale,
            width: SLIDE_DESIGN_SIZE.width * scale,
          }}
        />
      )}
      {guides.gaps?.map(({ from, to }) => (
        <div
          key={from}
          aria-hidden
          className="pointer-events-none absolute left-1/4 w-3 -translate-x-1/2 border-y-2 border-[#e0218a]"
          style={{ top: (from - shown.y) * scale, height: (to - from) * scale }}
        >
          <div className="mx-auto h-full w-0 border-l-2 border-dashed border-[#e0218a]" />
        </div>
      ))}
      {isSelected && (
        <>
          {grip('move', 'absolute -inset-x-4 -top-4 h-4 cursor-move')}
          {grip('move', 'absolute -inset-x-4 -bottom-4 h-4 cursor-move')}
          {grip('move', 'absolute inset-y-0 -left-4 w-4 cursor-move')}
          {grip('move', 'absolute inset-y-0 -right-4 w-4 cursor-move')}
          {(hasBothSides || !sizeOnLeft) && grip('left', `${handle} -left-5`, sideKnob)}
          {(hasBothSides || sizeOnLeft) && grip('right', `${handle} -right-5`, sideKnob)}
          {corners.map((corner) => (
            <Fragment key={corner}>
              {grip(
                corner,
                `absolute grid size-8 place-items-center ${CORNERS[corner]}`,
                cornerKnob,
              )}
            </Fragment>
          ))}
          <div
            dir="rtl"
            className={`pointer-events-none absolute flex -translate-x-1/2 gap-2 *:pointer-events-auto ${place}`}
            style={{ left: actionsCentre }}
          >
            <button
              type="button"
              aria-label={labels.duplicateText}
              title={labels.duplicateText}
              disabled={onDuplicate === undefined}
              onMouseDown={keepCaret}
              onClick={onDuplicate}
              className={actionClass}
            >
              <Copy aria-hidden className="size-5" />
            </button>
            {grip(
              'move',
              'hidden size-11 cursor-move place-items-center rounded-full border-2 border-[#b8892f] bg-white text-[#2b2219] shadow-md any-pointer-coarse:grid',
              <Move aria-hidden className="size-5" />,
            )}
            <button
              type="button"
              aria-label={labels.removeText}
              title={labels.removeText}
              onMouseDown={keepCaret}
              onClick={onRemove}
              className={actionClass}
            >
              <Trash2 aria-hidden className="size-5" />
            </button>
          </div>
        </>
      )}
    </div>
  );
}
