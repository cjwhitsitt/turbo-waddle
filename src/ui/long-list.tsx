// SPDX-License-Identifier: Apache-2.0
import type { ComponentChildren } from 'preact';
import { useRef, useState } from 'preact/hooks';
import { formatCount } from './text.ts';

/** How many files a list shows at first, and how many more each time. */
export const PART = 500;

interface Props<T> {
  class: string;
  items: T[];
  /** Shows an item as a list item with a key. */
  children(item: T): ComponentChildren;
  /** Shown wherever it is in the list. */
  isInUse?(item: T): boolean;
}

/** A list of files that shows a part at a time, because drawing thousands takes seconds. */
export function LongList<T>({ class: className, items, children, isInUse }: Props<T>) {
  const [limit, setLimit] = useState(PART);
  const list = useRef<HTMLUListElement>(null);
  const rest = items.length - limit;

  function showMore(): void {
    setLimit(limit + PART);
    // The button moves or disappears, so the focus goes to the first item that is new.
    setTimeout(() => {
      const item = list.current?.children[limit];
      if (!(item instanceof HTMLElement)) return;
      item.tabIndex = -1;
      item.focus();
    });
  }

  return (
    <>
      <ul class={className} ref={list}>
        {items.filter((item, index) => index < limit || isInUse?.(item)).map(children)}
      </ul>
      {rest > 0 && (
        <button type="button" onClick={showMore}>
          Show {formatCount(Math.min(rest, PART), 'more file')}
        </button>
      )}
    </>
  );
}
