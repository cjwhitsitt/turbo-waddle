// SPDX-License-Identifier: Apache-2.0
import { render } from 'preact';
import { startChecker } from '../worker/client.ts';

function App() {
  return (
    <main>
      <h1>Media Validator</h1>
    </main>
  );
}

const root = document.getElementById('app');
if (!root) throw new Error('index.html has no #app element');
render(<App />, root);

startChecker({
  onReady: () => {
    document.documentElement.dataset.ready = '';
  },
});
