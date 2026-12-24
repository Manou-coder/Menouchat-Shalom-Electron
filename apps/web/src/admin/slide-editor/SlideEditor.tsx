import type { Editor as TextEditor } from '@tiptap/react';
import { X } from 'lucide-react';
import { useEffect, useRef, useState, type MouseEvent, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { Dialog, FileTrigger, Heading, Modal, ModalOverlay } from 'react-aria-components';

import {
  MAX_SLIDE_TEXTS,
  SLIDE_DESIGN_SIZE,
  SLIDE_FONTS,
  TEMPLATE_UPLOAD_FIELDS,
  strings,
  type SlideDesign,
  type SlideText,
  type LibraryItem,
} from '@menouchat/shared';

import { useApiClient } from '../../api/api-client.ts';
import { Button } from '../../components/Button.tsx';
import { errorMessage } from '../errors.ts';
import { ErrorMessage } from '../ui/Card.tsx';
import { itemBackgroundUrl, type TemplateItem } from '../pictures/library.ts';
import { LibraryPicker } from '../pictures/LibraryPicker.tsx';
import { TextInput } from '../ui/fields.tsx';
import {
  BACKGROUND_IDS,
  backgroundTextColor,
  renderBackground,
  type BackgroundId,
} from './backgrounds.ts';
import {
  coverCrop,
  createText,
  designTitle,
  duplicateText,
  plainText,
  FONT_FAMILIES,
  isBlank,
  withoutBlankTexts,
} from './design.ts';
import { amend, record, redo, startHistory, undo, type StepGroup } from './history.ts';
import { renderSlide } from './render-slide.ts';
import { spaceEvenly } from './spacing.ts';
import { TextBox } from './TextBox.tsx';
import { TextToolbar } from './TextToolbar.tsx';
import './slide-editor.css';

const labels = strings.admin.editor;

/** Pictures a user may pick as a background; the server keeps them with the template. */
const BACKGROUND_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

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

/** What undoing goes back to. */
interface Slide {
  background: Background;
  texts: readonly SlideText[];
}

function isSameSlide(a: Slide, b: Slide): boolean {
  return a.background === b.background && JSON.stringify(a.texts) === JSON.stringify(b.texts);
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
  const [addedId, setAddedId] = useState(template === undefined ? texts[0]?.id : undefined);
  /** How tall each text's lines are, by id, as its box measures them. */
  const [heights, setHeights] = useState<Readonly<Record<string, number>>>({});
  const [name, setName] = useState(template?.name ?? startFrom?.name ?? '');
  const [pickingBackground, setPickingBackground] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();

  const { image, failed } = useBackgroundImage(background);
  const fontsReady = useFontsReady();
  const { ref: surfaceRef, width } = useWidth<HTMLDivElement>();
  const backgroundRef = useRef<HTMLCanvasElement>(null);
  const lastClick = useRef({ time: 0, x: 0, y: 0 });

  const scale = width / SLIDE_DESIGN_SIZE.width;
  const selectedText = texts.find((text) => text.id === selected?.id);
  const newTextColor =
    background.kind === 'builtin' ? backgroundTextColor(background.id) : '#ffffff';

  const boxes = texts
    .filter((text) => !isBlank(text))
    .map((text) => ({ ...text, height: heights[text.id] ?? 0 }));
  const evenHeights = spaceEvenly(boxes, selected?.id);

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

  /** Leaving a text drops it when nothing was written in it. */
  function select(next: { id: string; editor: TextEditor } | undefined) {
    setHistory((current) => {
      const { present } = current;
      const kept = present.texts.filter((text) => text.id === next?.id || !isBlank(text));
      return kept.length === present.texts.length
        ? current
        : amend(current, { ...present, texts: kept }, isSameSlide);
    });
    setSelected(next);
  }

  /** Letters still in the old background's colour follow the new one, staying readable. */
  function chooseBuiltinBackground(id: BackgroundId) {
    const color = backgroundTextColor(id);
    edit((slide) => ({
      background: { kind: 'builtin', id },
      texts: slide.texts.map((text) => (text.color === newTextColor ? { ...text, color } : text)),
    }));
  }

  function spaceTexts(even: ReadonlyMap<string, number>) {
    if (boxes.every(({ id, y }) => Math.abs((even.get(id) ?? y) - y) < 0.5)) {
      return;
    }
    edit((slide) => ({
      ...slide,
      texts: slide.texts.map((text) => ({ ...text, y: even.get(text.id) ?? text.y })),
    }));
    // The handles would hide the spaces just evened.
    setSelected(undefined);
  }

  function removeText(id: string) {
    edit((slide) => ({ ...slide, texts: slide.texts.filter((text) => text.id !== id) }));
    setSelected(undefined);
  }

  /** Adds the text `make` gives from those already there, unless the slide is full. */
  function insert(make: (existing: readonly SlideText[]) => SlideText) {
    const kept = withoutBlankTexts(texts);
    if (kept.length >= MAX_SLIDE_TEXTS) {
      return;
    }
    const text = make(kept);
    // At once, so that the new text takes the caret within the click (see TextBox).
    flushSync(() => {
      setSelected(undefined);
      edit((slide) => ({ ...slide, texts: [...kept, text] }));
      setAddedId(text.id);
    });
  }

  function addText(centre?: { x: number; y: number }) {
    insert((existing) => createText(existing, newTextColor, centre));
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
    addText({ x: (click.x - picture.left) / scale, y: (click.y - picture.top) / scale });
  }

  async function save() {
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
      // Without a name, the template is named after its first line of text.
      form.set(TEMPLATE_UPLOAD_FIELDS.name, name.trim() === '' ? designTitle(design) : name.trim());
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
      <div className="flex items-center gap-3 border-b border-border/70 px-4 py-3">
        <Heading slot="title" className="flex-1 text-lg font-semibold">
          {template === undefined ? labels.newTemplate : labels.editTemplate}
        </Heading>
        <Button variant="icon" aria-label={labels.cancel} onPress={onClose} isDisabled={saving}>
          <X aria-hidden className="mx-auto size-5" />
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {/*
          On a phone, stays at the top while the settings under it scroll. On a computer the
          picture is too large to leave them room.
        */}
        <div className="sticky top-0 z-10 grid gap-3 bg-background p-4 pb-2 lg:static">
          <TextToolbar
            text={selectedText}
            editor={selectedText === undefined ? undefined : selected?.editor}
            onAdd={() => {
              addText();
            }}
            canAdd={texts.length < MAX_SLIDE_TEXTS}
            onSpaceEvenly={
              evenHeights &&
              (() => {
                spaceTexts(evenHeights);
              })
            }
            onDuplicate={(text) => {
              insert(() => duplicateText(text));
            }}
            onRemove={removeText}
            onUndo={() => {
              travel(undo);
            }}
            canUndo={history.past.length > 0}
            onRedo={() => {
              travel(redo);
            }}
            canRedo={history.future.length > 0}
          />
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
                  key={text.id}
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
                />
              ))}
          </div>
        </div>

        <div className="grid gap-4 p-4 pt-0">
          <p className="text-sm text-text-muted">
            {texts.length >= MAX_SLIDE_TEXTS
              ? labels.tooManyTexts(MAX_SLIDE_TEXTS)
              : labels.selectHint}
          </p>
          <TextInput
            label={labels.name}
            placeholder={labels.namePlaceholder}
            maxLength={100}
            value={name}
            onChange={setName}
          />
          <fieldset className="grid gap-2">
            <legend className="mb-1 text-sm font-medium text-text-muted">
              {labels.background}
            </legend>
            <div className="flex flex-wrap gap-2">
              {BACKGROUND_IDS.map((id) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={background.kind === 'builtin' && background.id === id}
                  onClick={() => {
                    chooseBuiltinBackground(id);
                  }}
                  className="min-h-11 rounded-xl border border-border bg-surface px-4 font-medium shadow-sm focus-visible:outline-3 focus-visible:outline-focus aria-pressed:border-accent aria-pressed:bg-accent-soft aria-pressed:text-accent"
                >
                  {labels.backgrounds[id]}
                </button>
              ))}
              <FileTrigger
                acceptedFileTypes={BACKGROUND_TYPES}
                onSelect={(files) => {
                  const file = files?.[0];
                  if (file !== undefined) {
                    setBackground({ kind: 'file', file });
                  }
                }}
              >
                <Button variant="secondary">{labels.ownImage}</Button>
              </FileTrigger>
              <Button
                variant="secondary"
                onPress={() => {
                  setPickingBackground(true);
                }}
              >
                {labels.fromLibrary}
              </Button>
            </div>
            {failed && <ErrorMessage message={labels.backgroundFailed} />}
          </fieldset>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 border-t border-border/70 px-4 py-3">
        <Button
          onPress={() => void save()}
          isDisabled={saving || image === undefined || !fontsReady}
        >
          {saving ? labels.saving : labels.save}
        </Button>
        <Button variant="secondary" onPress={onClose} isDisabled={saving}>
          {labels.cancel}
        </Button>
        <ErrorMessage message={error} />
      </div>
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
