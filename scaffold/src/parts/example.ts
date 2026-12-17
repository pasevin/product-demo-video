import type { Page } from 'playwright';

import { foldJson } from '../panel.js';
import { waitForCount, waitForText } from '../wait.js';
import type { Part } from './types.js';

/**
 * Part 1, against Playwright's public TodoMVC demo. Replace it with your
 * product's parts. It shows each piece once: typing, waiting on real state
 * (the item appears, the counter changes), focus rings, a spotlight on a
 * changed value, the side panel and the end card.
 */
const URL = 'https://demo.playwright.dev/todomvc/';

const input = (page: Page) => page.getByPlaceholder('What needs to be done?');
const items = (page: Page) => page.getByTestId('todo-item');
const counter = (page: Page) => page.getByTestId('todo-count');

export const examplePart: Part = {
  number: 1,
  title: 'Add and finish tasks',
  url: URL,
  async ready(page, timeoutMs) {
    await input(page).waitFor({ state: 'visible', timeout: timeoutMs });
  },
  async run({ director, page, timings, panel }) {
    const timeoutMs = timings.timeoutsSeconds.state * 1000;

    await director.beat('1.1', async () => {
      await director.hold('1.1', { targets: [input(page)], label: 'New task' });
    });

    await director.beat('1.2', async () => {
      await director.type(input(page), 'Write the beat sheet');
      await input(page).press('Enter');
      await waitForCount({ target: items(page), count: 1, timeoutMs });
      await director.hold('1.2', { targets: [items(page).first()], label: 'Added' });
    });

    await director.beat('1.3', async () => {
      await director.type(input(page), 'Record the first part');
      await input(page).press('Enter');
      await waitForText({ target: counter(page), matches: /^2 items? left/u, timeoutMs });
      await director.hold('1.3', { targets: [counter(page)], label: 'Two open' });
    });

    await director.beat('1.4', async () => {
      await director.click(items(page).first().getByRole('checkbox'));
      // Wait until the screen shows the change, then hold on it.
      await waitForText({ target: counter(page), matches: /^1 item left/u, timeoutMs });
      await director.spotlight({ targets: [counter(page)], label: 'One left' });
      // The side panel shows state from outside the page's UI; here, what the app saved.
      const saved: unknown = await page.evaluate(() => JSON.parse(localStorage.getItem('react-todos') ?? '[]'));
      await director.showPanel({
        title: 'Saved state · read from localStorage',
        calls: panel.add({
          method: 'READ',
          path: 'localStorage["react-todos"]',
          status: null,
          caption: 'The app saved both tasks; the first is done.',
          headers: [],
          request: null,
          response: foldJson(saved, ['title', 'completed']),
        }),
        figures: [{ label: 'open tasks', value: '1' }],
      });
      await director.hold('1.4');
    });

    await director.beat('1.5', async () => {
      await director.hidePanel();
      await director.hold('1.5');
      await director.endCard('Example App', 'Recorded with product-demo-video');
    });
  },
};
