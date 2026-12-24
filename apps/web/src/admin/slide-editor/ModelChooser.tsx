import { strings } from '@menouchat/shared';

import { SmallDialog } from '../pictures/SmallDialog.tsx';
import { SLIDE_MODELS, type SlideModel } from './models.ts';

const labels = strings.admin.editor;

const choiceClass =
  'grid gap-2 rounded-xl border border-border bg-surface p-2 font-medium shadow-sm hover:border-accent focus-visible:outline-3 focus-visible:outline-focus';

/** Asked once for a new template: an empty slide, or one ready to fill in. */
export function ModelChooser({
  onChoose,
  onClose,
}: {
  onChoose: (model: SlideModel) => void;
  onClose: () => void;
}) {
  return (
    <SmallDialog title={labels.startFrom} onClose={onClose}>
      <div className="grid gap-3">
        {SLIDE_MODELS.map((model) => (
          <button
            key={model.id}
            type="button"
            onClick={() => {
              onChoose(model);
            }}
            className={choiceClass}
          >
            <img src={model.previewUrl} alt="" className="aspect-[1782/840] w-full rounded-lg" />
            {labels.models[model.id]}
          </button>
        ))}
        <button type="button" onClick={onClose} className={`${choiceClass} min-h-14 items-center`}>
          {labels.emptySlide}
        </button>
      </div>
    </SmallDialog>
  );
}
