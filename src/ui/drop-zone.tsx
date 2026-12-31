// SPDX-License-Identifier: Apache-2.0
import type { Ref } from 'preact';
import { useRef, useState } from 'preact/hooks';
import { fromDrop, fromInput, type Intake } from './intake.ts';

/** Preact's types don't know this attribute. */
const PICKS_FOLDER = { webkitdirectory: true };

interface Props {
  chooseFiles: Ref<HTMLButtonElement>;
  notice: string;
  onAdd(intake: Intake | Promise<Intake>): void;
}

export function DropZone({ chooseFiles, notice, onAdd }: Props) {
  const [isOver, setIsOver] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);

  function takeFiles(input: HTMLInputElement): void {
    if (input.files) onAdd(fromInput(input.files));
    // Otherwise choosing the same file again would not be a change.
    input.value = '';
  }

  return (
    <section
      class={isOver ? 'panel drop-zone is-over' : 'panel drop-zone'}
      aria-labelledby="add-heading"
      onDragOver={(event) => {
        event.preventDefault();
        if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
        setIsOver(true);
      }}
      onDragLeave={(event) => {
        // Also fires when the pointer moves onto something inside the zone.
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsOver(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setIsOver(false);
        if (event.dataTransfer) onAdd(fromDrop(event.dataTransfer));
      }}
    >
      <h2 id="add-heading">Screenshots</h2>
      <p>
        Drop files or a folder here. A folder named like a locale, such as en-US or ja, sets the locale
        of the files in it.
      </p>
      <div class="actions">
        <button type="button" ref={chooseFiles} onClick={() => fileInput.current?.click()}>
          Choose files
        </button>
        <button type="button" onClick={() => folderInput.current?.click()}>
          Choose a folder
        </button>
      </div>
      {/* No `accept`: files that can't be uploaded should be reported, not hidden. */}
      <input ref={fileInput} type="file" multiple hidden onChange={(event) => takeFiles(event.currentTarget)} />
      <input
        ref={folderInput}
        type="file"
        {...PICKS_FOLDER}
        hidden
        onChange={(event) => takeFiles(event.currentTarget)}
      />
      {notice && <p class="notice">{notice}</p>}
    </section>
  );
}
