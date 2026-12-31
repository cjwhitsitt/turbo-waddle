// SPDX-License-Identifier: Apache-2.0
import { expect, it } from 'vitest';
import { appStoreRules } from './app-store-rules.ts';

// Makes every change to the data easy to review. After an intended change, run `npm test -- -u`.
it('matches the reviewed snapshot', () => {
  expect(appStoreRules).toMatchSnapshot();
});
