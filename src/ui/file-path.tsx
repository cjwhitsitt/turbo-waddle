// SPDX-License-Identifier: Apache-2.0

/** A file name as text. It can't change the direction of the text around it, or be translated. */
export function FilePath({ path }: { path: string }) {
  return (
    <bdi class="path" translate={false}>
      {path}
    </bdi>
  );
}
