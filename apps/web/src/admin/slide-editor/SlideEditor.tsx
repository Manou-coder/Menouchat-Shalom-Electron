import type { Editor as TextEditor } from '@tiptap/react';
import { Redo2, Undo2, X } from 'lucide-react';
import { useEffect, useRef, useState, type MouseEvent, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { Dialog, Heading, Modal, ModalOverlay } from 'react-aria-components';

import {
  MAX_SLIDE_TEXTS,
  SLIDE_DESIGN_SIZE,
  SLIDE_FONTS,
  TEMPLATE_UPLOAD_FIELDS,
  strings,
  type SlideDesign,
  type SlideFrame,
  type SlideText,
  type LibraryItem,
} from '@menouchat/shared';

import { useApiClient } from '../../api/api-client.ts';
import { Button } from '../../components/Button.tsx';
import { errorMessage } from '../errors.ts';
import { ErrorMessage } from '../ui/Card.tsx';
import { itemBackgroundUrl, type TemplateItem } from '../pictures/library.ts';
import { LibraryPicker } from '../pictures/LibraryPicker.tsx';
import { SmallDialog } from '../pictures/SmallDialog.tsx';
import { TextInput } from '../ui/fields.tsx';
import { BackgroundPanel } from './BackgroundPanel.tsx';
import { backgroundTextColor, renderBackground, type BackgroundId } from './backgrounds.ts';
import { closeUp, makeRoom, putAt } from './blocks.ts';
import {
  coverCrop,
  createText,
  designTitle,
  duplicateText,
  plainText,
  FONT_FAMILIES,
  isBlank,
  newTextId,
  withoutBlankTexts,
} from './design.ts';
import { FRAMES } from './frames.ts';
import { amend, record, redo, startHistory, undo, type StepGroup } from './history.ts';
import { ModelChooser } from './ModelChooser.tsx';
import { renderSlide } from './render-slide.ts';
import { spaceEvenly } from './spacing.ts';
import { SlideToolbar } from './SlideToolbar.tsx';
import { TextBox } from './TextBox.tsx';
import { TextToolbar } from './TextToolbar.tsx';
import { ToolButton } from './ToolButton.tsx';
import './slide-editor.css';

const labels = strings.admin.editor;

type Background =
  | { kind: 'builtin'; id: BackgroundId }
  | { kind: 'file'; file: File }
  /** The background of a template being edited again, as stored on the server. */
  | { kind: 'saved'; url: string };

/** The background as a file to upload with the template. */
async function backgroundFile(background: Background): Promise<File> {
  switch (background.kind) {
    case 'builtin':
      return new File([await renderBackground(background.id)], 'background.png', {
        type: 'image/png',
      });
    case 'file':
      return background.file;
    case 'saved': {
      const blob = await (await fetch(background.url)).blob();
      return new File([blob], 'background', { type: blob.type });
    }
  }
}

/** Loads the background into an image element for the canvas. */
function useBackgroundImage(background: Background) {
  const [image, setImage] = useState<HTMLImageElement>();
  const [failedFor, setFailedFor] = useState<Background>();

  useEffect(() => {
    const run = { cancelled: false, objectUrl: undefined as string | undefined };
    void (async () => {
      try {
        let url: string;
        if (background.kind === 'saved') {
          url = background.url;
        } else {
          url = URL.createObjectURL(
            background.kind === 'file' ? background.file : await renderBackground(background.id),
          );
          run.objectUrl = url;
          if (run.cancelled) {
            URL.revokeObjectURL(url);
            return;
          }
        }
        const element = new window.Image();
        element.src = url;
        await element.decode();
        if (!run.cancelled) {
          setImage(element);
        }
      } catch {
        if (!run.cancelled) {
          setFailedFor(background);
        }
      }
    })();
    return () => {
      run.cancelled = true;
      // The decoded picture stays drawable; only the blob behind the URL is let go.
      if (run.objectUrl !== undefined) {
        URL.revokeObjectURL(run.objectUrl);
      }
    };
  }, [background]);

  const failed = failedFor === background;
  return { image, failed };
}

/** True once every editor font has loaded, so the texts are laid out and drawn with them. */
function useFontsReady(): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let active = true;
    const loads = SLIDE_FONTS.flatMap((font) =>
      ['400', '700'].map((weight) =>
        document.fonts.load(`${weight} 40px "${FONT_FAMILIES[font]}"`, 'אבג abc'),
      ),
    );
    void Promise.allSettled(loads).then(() => {
      if (active) {
        setReady(true);
      }
    });
    return () => {
      active = false;
    };
  }, []);
  return ready;
}

/** The width available to the picture, followed as the window resizes. */
function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const element = ref.current;
    if (element === null) {
      return undefined;
    }
    const observer = new ResizeObserver(([entry]) => {
      setWidth(entry?.contentRect.width ?? 0);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, []);
  return { ref, width };
}

const MAX_NAME_LENGTH = 100;

const HINT_SEEN = 'menouchat.editor-hint-seen';

/** Whether this device opens the editor for the first time: only then is its hint shown. */
function useFirstTime(): boolean {
  const [isFirst] = useState(() => {
    try {
      return localStorage.getItem(HINT_SEEN) === null;
    } catch {
      // Storage turned off: better the hint every time than never.
      return true;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(HINT_SEEN, 'yes');
    } catch {
      // Shown again next time.
    }
  }, []);
  return isFirst;
}

/** What undoing goes back to. */
interface Slide {
  background: Background;
  texts: readonly SlideText[];
}

function isSameSlide(a: Slide, b: Slide): boolean {
  return a.background === b.background && JSON.stringify(a.texts) === JSON.stringify(b.texts);
}

/** The slide without where its texts are, to tell what was written from what was moved. */
function withoutPlaces(slide: Slide): Slide {
  return { ...slide, texts: slide.texts.map((text) => ({ ...text, x: 0, y: 0, width: 0 })) };
}

/** Letters typed with shorter pauses than this, in milliseconds, are undone together. */
const TYPING_PAUSE = 1000;

/** When a change is made; only ever read from the handler of an event. */
function timeOfChange(): number {
  return performance.now();
}

/** Two clicks this close, in milliseconds and in page pixels, are a double-click. */
const DOUBLE_CLICK = { time: 400, distance: 24 };

/** The background, covering the slide; the saved picture is drawn from it too. */
function BackgroundCanvas({
  image,
  ref,
}: {
  image: HTMLImageElement;
  ref: RefObject<HTMLCanvasElement | null>;
}) {
  const { width, height } = SLIDE_DESIGN_SIZE;
  useEffect(() => {
    const crop = coverCrop({ width: image.naturalWidth, height: image.naturalHeight });
    const context = ref.current?.getContext('2d');
    context?.clearRect(0, 0, width, height);
    context?.drawImage(image, crop.x, crop.y, crop.width, crop.height, 0, 0, width, height);
  }, [image, ref, width, height]);
  return <canvas ref={ref} width={width} height={height} className="absolute inset-0 size-full" />;
}

/**
 * Makes a template from a background and texts the user writes on it, as in Word: click a text
 * and type in place, double-click an empty spot for a new one, drag its frame to move it, and
 * style the selected words from the bar above the picture. The result is saved as a template,
 * with the design kept so it can be edited again; slots showing it follow.
 */
function Editor({
  template,
  startFrom,
  library,
  onSaved,
  onClose,
}: {
  /** The template to edit; a new one is made without it. */
  template: TemplateItem | undefined;
  /** For a new template: the library item whose picture it starts on. */
  startFrom: LibraryItem | undefined;
  library: readonly LibraryItem[];
  onSaved: (template: LibraryItem) => void;
  onClose: () => void;
}) {
  const api = useApiClient();
  const startingItem = template ?? startFrom;
  const savedBackground = startingItem === undefined ? undefined : itemBackgroundUrl(startingItem);

  const [history, setHistory] = useState(() =>
    startHistory<Slide>({
      background:
        savedBackground === undefined
          ? { kind: 'builtin', id: 'parchment' }
          : { kind: 'saved', url: savedBackground },
      texts: template?.design.texts ?? [createText([], backgroundTextColor('parchment'))],
    }),
  );
  const { background, texts } = history.present;
  /** The text being edited, and its editor for the bar above the picture. */
  const [selected, setSelected] = useState<{ id: string; editor: TextEditor }>();
  /** The text just added, which takes the caret as it appears. */
  const [addedId, setAddedId] = useState<string>();
  /** How tall each text's lines are, by id, as its box measures them. */
  const [heights, setHeights] = useState<Readonly<Record<string, number>>>({});
  /** While a new template is given its name, before it is saved. */
  const [name, setName] = useState<string>();
  const [choosingModel, setChoosingModel] = useState(startingItem === undefined);
  const [choosingBackground, setChoosingBackground] = useState(false);
  const [pickingBackground, setPickingBackground] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();

  const { image, failed } = useBackgroundImage(background);
  const fontsReady = useFontsReady();
  const isFirstTime = useFirstTime();
  const { ref: surfaceRef, width } = useWidth<HTMLDivElement>();
  const backgroundRef = useRef<HTMLCanvasElement>(null);
  const lastClick = useRef({ time: 0, x: 0, y: 0 });

  const scale = width / SLIDE_DESIGN_SIZE.width;
  const selectedText = texts.find((text) => text.id === selected?.id);
  const newTextColor =
    background.kind === 'builtin'
      ? backgroundTextColor(background.id)
      : (texts.find((text) => text.frame === undefined && !isBlank(text))?.color ?? '#ffffff');

  const measured = texts.map((text) => ({ ...text, height: heights[text.id] ?? 0 }));
  const boxes = measured.filter((text) => !isBlank(text));
  /** Slides made of framed blocks are kept in order; texts placed freely stay where they are. */
  const isMadeOfBlocks = texts.some((text) => text.frame !== undefined);
  const evenHeights = spaceEvenly(boxes);

  function edit(change: (slide: Slide) => Slide, group?: StepGroup) {
    const at = timeOfChange();
    setHistory((current) => record(current, change(current.present), at, group));
  }

  function setBackground(next: Background) {
    edit((slide) => ({ ...slide, background: next }));
  }

  function update(id: string, change: Partial<SlideText>, group?: StepGroup) {
    const old = texts.find((text) => text.id === id);
    const isTyping =
      old !== undefined &&
      change.paragraphs !== undefined &&
      plainText({ ...old, ...change }) !== plainText(old);
    const typing = { name: `typing-${id}`, pause: TYPING_PAUSE };
    edit(
      (slide) => ({
        ...slide,
        texts: slide.texts.map((text) => (text.id === id ? { ...text, ...change } : text)),
      }),
      group ?? (isTyping ? typing : undefined),
    );
  }

  /** Goes to another step of the history; a text that is not in it cannot stay selected. */
  function travel(to: typeof undo) {
    const next = to(history);
    setHistory(next);
    setAddedId(undefined);
    if (!next.present.texts.some((text) => text.id === selected?.id)) {
      setSelected(undefined);
    }
  }

  // On the whole window: once a text is removed, nothing in the editor has the focus.
  useEffect(() => {
    const followShortcut = (event: KeyboardEvent) => {
      // The name field undoes its own typing.
      if (!(event.ctrlKey || event.metaKey) || event.target instanceof HTMLInputElement) {
        return;
      }
      // By the key's place, as a Hebrew keyboard has other letters on it.
      if (event.code === 'KeyZ' || event.code === 'KeyY') {
        event.preventDefault();
        travel(event.code === 'KeyY' || event.shiftKey ? redo : undo);
      }
    };
    window.addEventListener('keydown', followShortcut);
    return () => {
      window.removeEventListener('keydown', followShortcut);
    };
  });

  /** The texts without `id`; blocks close up over the space it leaves. */
  function without(id: string): readonly SlideText[] {
    const places = isMadeOfBlocks ? closeUp(measured, id) : undefined;
    return texts.filter((text) => text.id !== id).map((text) => putAt(text, places?.get(text.id)));
  }

  /** Leaving a text drops it when nothing was written in it. */
  function select(next: { id: string; editor: TextEditor } | undefined) {
    const blank = texts.find((text) => text.id !== next?.id && isBlank(text));
    if (blank !== undefined) {
      const slide = { background, texts: without(blank.id) };
      setHistory((current) => {
        const previous = current.past.at(-1);
        // Added and left: everything goes back where it was before.
        return previous !== undefined && isSameSlide(withoutPlaces(previous), withoutPlaces(slide))
          ? { ...undo(current), future: current.future }
          : amend(current, slide, isSameSlide);
      });
    }
    setSelected(next);
  }

  /** Letters still in the old background's colour follow the new one, staying readable. */
  function chooseBuiltinBackground(id: BackgroundId) {
    const color = backgroundTextColor(id);
    edit((slide) => ({
      background: { kind: 'builtin', id },
      texts: slide.texts.map((text) =>
        text.color === newTextColor && text.frame === undefined ? { ...text, color } : text,
      ),
    }));
  }

  function spaceTexts() {
    if (boxes.every(({ id, y }) => Math.abs((evenHeights.get(id) ?? y) - y) < 0.5)) {
      return;
    }
    edit((slide) => ({
      ...slide,
      texts: slide.texts.map((text) => ({ ...text, y: evenHeights.get(text.id) ?? text.y })),
    }));
  }

  function removeText(id: string) {
    edit((slide) => ({ ...slide, texts: without(id) }));
    setSelected(undefined);
  }

  /** Adds the text `make` gives, unless the slide is full. Blocks make room for it. */
  function insert(make: (existing: readonly SlideText[]) => SlideText, nextTo?: string) {
    const kept = withoutBlankTexts(texts);
    if (kept.length >= MAX_SLIDE_TEXTS) {
      return;
    }
    const text = make(kept);
    const places =
      isMadeOfBlocks && nextTo !== undefined ? makeRoom(boxes, nextTo, text.id) : undefined;
    // At once, so that the new text takes the caret within the click (see TextBox).
    flushSync(() => {
      setSelected(undefined);
      edit((slide) => ({
        ...slide,
        texts: [...kept, text].map((each) => putAt(each, places?.get(each.id))),
      }));
      setAddedId(text.id);
    });
  }

  /** Among blocks, a new text is one like the last card alone on its row, under it. */
  function addText() {
    const cards = withoutBlankTexts(texts).filter((text) => text.frame === 'card');
    const like =
      cards.findLast((card) => !cards.some((other) => other !== card && other.y === card.y)) ??
      cards.at(-1);
    if (like === undefined) {
      insert((existing) => createText(existing, newTextColor));
      return;
    }
    insert(() => {
      return { ...like, id: newTextId(), paragraphs: [{ align: 'center', runs: [] }] };
    }, like.id);
  }

  /** Its letters go back to the colour that reads on the new frame. */
  function setFrame(text: SlideText, frame: SlideFrame | undefined) {
    const plain = { ...text };
    delete plain.frame;
    const color = frame === undefined ? newTextColor : FRAMES[frame].textColor;
    edit((slide) => ({
      ...slide,
      texts: slide.texts.map((each) =>
        each.id === text.id ? { ...plain, color, ...(frame !== undefined && { frame }) } : each,
      ),
    }));
  }

  /** Told apart here because phones do not send `dblclick` reliably. */
  function clickEmptySpot(event: MouseEvent<HTMLElement>) {
    const previous = lastClick.current;
    const click = { time: event.timeStamp, x: event.clientX, y: event.clientY };
    lastClick.current = click;
    if (
      click.time - previous.time > DOUBLE_CLICK.time ||
      Math.hypot(click.x - previous.x, click.y - previous.y) > DOUBLE_CLICK.distance
    ) {
      return;
    }
    const picture = event.currentTarget.getBoundingClientRect();
    const centre = {
      x: (click.x - picture.left) / scale,
      y: (click.y - picture.top) / scale,
    };
    insert((existing) => createText(existing, newTextColor, centre));
  }

  /** A new template is named first; one that has a name keeps it. */
  function startSaving() {
    if (template !== undefined) {
      void save(template.name);
      return;
    }
    const written = withoutBlankTexts(texts);
    setError(undefined);
    setName(
      written.length === 0 && startFrom !== undefined
        ? startFrom.name
        : designTitle({ texts: written }).slice(0, MAX_NAME_LENGTH),
    );
  }

  async function save(as: string) {
    const surface = surfaceRef.current;
    const picture = backgroundRef.current;
    if (surface === null || picture === null) {
      return;
    }
    setSaving(true);
    setError(undefined);
    try {
      const rendered = await renderSlide(picture, surface);
      const design: SlideDesign = { texts: withoutBlankTexts(texts) };
      const form = new FormData();
      if (template !== undefined) {
        form.set(TEMPLATE_UPLOAD_FIELDS.id, template.id);
      }
      form.set(TEMPLATE_UPLOAD_FIELDS.name, as.trim() === '' ? designTitle(design) : as.trim());
      form.set(TEMPLATE_UPLOAD_FIELDS.background, await backgroundFile(background));
      form.set(TEMPLATE_UPLOAD_FIELDS.image, rendered, 'page-1.jpg');
      form.set(TEMPLATE_UPLOAD_FIELDS.design, JSON.stringify(design));
      onSaved(await api.admin.library.saveTemplate.mutate(form));
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog className="flex h-full flex-col outline-none">
      <div className="flex items-center gap-2 border-b border-border/70 px-4 py-3">
        <Button variant="icon" aria-label={labels.close} onPress={onClose} isDisabled={saving}>
          <X aria-hidden className="mx-auto size-5" />
        </Button>
        <Heading slot="title" className="min-w-0 flex-1 truncate font-semibold sm:text-lg">
          {template === undefined ? labels.newTemplate : labels.editTemplate}
        </Heading>
        <ToolButton
          label={labels.undo}
          disabled={history.past.length === 0}
          onPress={() => {
            travel(undo);
          }}
        >
          <Undo2 aria-hidden className="size-5" />
        </ToolButton>
        <ToolButton
          label={labels.redo}
          disabled={history.future.length === 0}
          onPress={() => {
            travel(redo);
          }}
        >
          <Redo2 aria-hidden className="size-5" />
        </ToolButton>
        <Button onPress={startSaving} isDisabled={saving || image === undefined || !fontsReady}>
          {saving ? labels.saving : labels.save}
        </Button>
      </div>

      <div
        className="min-h-0 flex-1 overflow-y-auto"
        onPointerDown={(event) => {
          // The empty space under the picture, where a finger lands to be done with a text.
          if (event.target === event.currentTarget) {
            select(undefined);
          }
        }}
      >
        <div className="grid grid-cols-[minmax(0,1fr)] gap-3 p-4">
          {selected === undefined || selectedText === undefined ? (
            <SlideToolbar
              onAddText={texts.length < MAX_SLIDE_TEXTS ? addText : undefined}
              isChoosingBackground={choosingBackground}
              onChooseBackground={() => {
                setChoosingBackground((open) => !open);
              }}
              onSpaceEvenly={evenHeights.size > 0 ? spaceTexts : undefined}
            />
          ) : (
            <TextToolbar
              key={selected.id}
              text={selectedText}
              editor={selected.editor}
              onFrame={(frame) => {
                setFrame(selectedText, frame);
              }}
            />
          )}
          {selectedText === undefined && choosingBackground && (
            <BackgroundPanel
              chosen={background.kind === 'builtin' ? background.id : undefined}
              onChoose={chooseBuiltinBackground}
              onChooseFile={(file) => {
                setBackground({ kind: 'file', file });
              }}
              onOpenLibrary={() => {
                setPickingBackground(true);
              }}
            />
          )}
          {/* Clipped, not hidden: focusing a text near the edge must not scroll the picture. */}
          <div
            ref={surfaceRef}
            role="group"
            aria-label={labels.canvasLabel}
            className="relative mx-auto aspect-[1782/840] w-full max-w-[calc(60dvh*1782/840)] touch-manipulation overflow-clip rounded-xl bg-black shadow-sm"
          >
            {image !== undefined && <BackgroundCanvas ref={backgroundRef} image={image} />}
            {/* Texts can also be added from the bar, which the keyboard reaches. */}
            <div
              className="absolute inset-0"
              onPointerDown={() => {
                select(undefined);
              }}
              onClick={clickEmptySpot}
            />
            {/* Not before their fonts: the first size measured would be the wrong one. */}
            {fontsReady &&
              width > 0 &&
              texts.map((text) => (
                <TextBox
                  // Its editor is made for one size of letters.
                  key={`${text.id} ${String(text.fontSize)}`}
                  text={text}
                  height={heights[text.id] ?? 0}
                  others={boxes.filter((other) => other.id !== text.id)}
                  onHeight={(height) => {
                    setHeights((current) => ({ ...current, [text.id]: height }));
                  }}
                  scale={scale}
                  isSelected={text.id === selected?.id}
                  startTyping={text.id === addedId}
                  onSelect={(editor) => {
                    select({ id: text.id, editor });
                  }}
                  onChange={(change, group) => {
                    update(text.id, change, group);
                  }}
                  onDuplicate={
                    isBlank(text) || texts.length >= MAX_SLIDE_TEXTS
                      ? undefined
                      : () => {
                          insert(() => duplicateText(text), text.id);
                        }
                  }
                  onRemove={() => {
                    removeText(text.id);
                  }}
                />
              ))}
          </div>
          {failed && <ErrorMessage message={labels.backgroundFailed} />}
          {name === undefined && <ErrorMessage message={error} />}
          {texts.length >= MAX_SLIDE_TEXTS ? (
            <p className="text-sm text-text-muted">{labels.tooManyTexts(MAX_SLIDE_TEXTS)}</p>
          ) : (
            isFirstTime && <p className="text-sm text-text-muted">{labels.selectHint}</p>
          )}
        </div>
      </div>
      {/* Never as the editor itself opens: of two dialogs opened at once, the first wins. */}
      {choosingModel && fontsReady && (
        <ModelChooser
          onChoose={(model) => {
            setHistory(
              startHistory<Slide>({
                background: { kind: 'builtin', id: model.background },
                texts: model.createTexts(),
              }),
            );
            setChoosingModel(false);
          }}
          onClose={() => {
            setChoosingModel(false);
          }}
        />
      )}
      {name !== undefined && (
        <SmallDialog
          title={labels.nameTitle}
          onClose={() => {
            if (!saving) {
              setName(undefined);
            }
          }}
        >
          <form
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              void save(name);
            }}
          >
            <TextInput
              label={labels.name}
              placeholder={labels.namePlaceholder}
              maxLength={MAX_NAME_LENGTH}
              value={name}
              onChange={setName}
            />
            <ErrorMessage message={error} />
            <div className="flex gap-2">
              <Button type="submit" isDisabled={saving}>
                {saving ? labels.saving : labels.save}
              </Button>
              <Button
                variant="secondary"
                isDisabled={saving}
                onPress={() => {
                  setName(undefined);
                }}
              >
                {labels.cancel}
              </Button>
            </div>
          </form>
        </SmallDialog>
      )}
      {pickingBackground && (
        <ModalOverlay
          isOpen
          isDismissable
          onOpenChange={(open) => {
            setPickingBackground(open);
          }}
          className="fixed inset-0 z-40 grid place-items-center bg-black/50 p-4"
        >
          <Modal className="max-h-full w-full max-w-2xl overflow-y-auto rounded-2xl bg-background p-5 shadow-xl">
            <Dialog aria-label={labels.fromLibrary} className="outline-none">
              <LibraryPicker
                library={library}
                onPick={(item) => {
                  setBackground({ kind: 'saved', url: itemBackgroundUrl(item) });
                  setPickingBackground(false);
                }}
              />
            </Dialog>
          </Modal>
        </ModalOverlay>
      )}
    </Dialog>
  );
}

/** The editor in a full-screen dialog over the admin. */
export function TemplateEditorDialog({
  template,
  startFrom,
  library,
  isOpen,
  onClose,
  onSaved,
}: {
  template?: TemplateItem | undefined;
  startFrom?: LibraryItem | undefined;
  library: readonly LibraryItem[];
  isOpen: boolean;
  onClose: () => void;
  /** Called with the saved template; the dialog is closed by its owner. */
  onSaved: (template: LibraryItem) => void;
}) {
  return (
    <ModalOverlay isOpen={isOpen} className="fixed inset-0 z-30 bg-black/50 md:p-6">
      <Modal className="mx-auto h-full max-w-6xl overflow-hidden bg-background md:rounded-2xl md:shadow-xl">
        {isOpen && (
          <Editor
            template={template}
            startFrom={startFrom}
            library={library}
            onSaved={onSaved}
            onClose={onClose}
          />
        )}
      </Modal>
    </ModalOverlay>
  );
}
