import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

/**
 * The garden home in the built app, on a computer and a phone. Tasks are made up and
 * live in a throwaway browser. The microphone and the AI helper are stand-ins.
 */
const DAY = 864e5;
const LIFE = { home: ['home-personal', 'Home & personal'], work: ['career', 'Career'], money: ['financial-wellbeing', 'Financial wellbeing'], family: ['family', 'Family'] } as const;
type Area = keyof typeof LIFE;

function task(id: string, content: string, days: number | null, touches: Partial<Record<Area, string>> = {}, steps: string[] = []) {
  const at = new Date(), stamp = Date.now() - DAY;
  if (at.getHours() < 4) at.setDate(at.getDate() - 1);
  at.setHours(12, 0, 0, 0);
  return {
    id, type: 'Task', content, createdAt: stamp, updatedAt: stamp, x: 10, y: 20, size: 0.5, tags: [], completed: false,
    metadata: {
      kept: { by: 'something older' },
      ...(steps.length && { outliner: { steps: steps.map((title, i) => ({ id: `${id}-${i}`, title, completed: false })) } }),
      canonicalTask: {
        schemaVersion: 1, type: 'task', completed: false, actionability: 'actionable', view: { matrix: { urgency: 1, importance: 1 } },
        ...(days != null && { due: at.getTime() + days * DAY }),
        domainLinks: Object.entries(touches).map(([area, reason]) => ({ id: id + area, domainId: LIFE[area as Area][0], label: LIFE[area as Area][1], userConfirmed: true, source: 'user', effect: 'supports', reason })),
        relationships: id === 'brakes' ? [{ id: 'r', targetTaskId: 'form', kind: 'supports', userConfirmed: true, source: 'user', reason: 'You need the car that day' }] : [],
      },
    },
  };
}
const TASKS = [
  task('invoice', 'Send the invoice', 0, { work: 'The job is closed', money: 'You get paid' }, ['Check the hours', 'Send it']),
  task('form', 'Sign the trip form', 1, { family: 'The trip is on' }),
  task('brakes', 'Get the brakes fixed', 3, { family: 'The school run is safe', money: 'Less than waiting' }),
  task('flights', 'Book summer flights', 20, { family: 'A week away' }),
  task('garage', 'Sort the garage', null, { home: 'Room for the bikes' }),
];

async function openGarden(page: Page, tasks: unknown[] = TASKS, settings: Record<string, unknown> = { move: 0 }) {
  await page.route((url) => !/^(localhost|127\.0\.0\.1)$/.test(url.hostname), (route) => route.abort());
  await page.addInitScript((saved) => {
    if (!localStorage.getItem('mind-manual.garden')) localStorage.setItem('mind-manual.garden', JSON.stringify(saved));
    class Ear extends EventTarget {
      onresult: (e: unknown) => void; onstart: () => void; onend: () => void;
      start() { (window as unknown as { say: (t: string, f?: boolean) => void }).say = (transcript, isFinal = true) => this.onresult({ resultIndex: 0, results: [Object.assign([{ transcript }], { isFinal })] }); setTimeout(() => this.onstart?.()); }
      stop() { setTimeout(() => this.onend?.()); }
      abort() { this.onend?.(); }
    }
    Object.assign(window, { SpeechRecognition: Ear, webkitSpeechRecognition: Ear });
  }, settings);
  await page.goto('/');
  await expect(page.locator('.mm-garden .next')).toBeVisible();
  await page.evaluate((bubbles) => new Promise<void>((done, fail) => {
    const open = indexedDB.open('BubbleUniverse');
    open.onerror = fail;
    open.onsuccess = () => {
      const change = open.result.transaction(['bubbles'], 'readwrite'), store = change.objectStore('bubbles');
      store.clear();
      bubbles.forEach((b) => store.put(b));
      change.oncomplete = () => { open.result.close(); done(); };
    };
  }), tasks);
  await page.reload();
  await expect(page.locator('.mm-garden .next h1')).toBeVisible();
}
const saved = (page: Page, id: string) => page.evaluate((key) => new Promise<ReturnType<typeof task> | undefined>((done) => {
  const open = indexedDB.open('BubbleUniverse');
  open.onsuccess = () => { const got = open.result.transaction(['bubbles']).objectStore('bubbles').get(key); got.onsuccess = () => { open.result.close(); done(got.result); }; };
}), id);
const say = (page: Page, words: string) => page.evaluate((w) => (window as unknown as { say: (t: string) => void }).say(w), words);
const orb = (page: Page, id: string) => page.locator(`.stage .orb[data-task="${id}"]`);

for (const [device, viewport] of [['computer', { width: 1280, height: 800 }], ['phone', { width: 390, height: 780 }]] as const) {
  test.describe(`garden on a ${device}`, () => {
    test.use({ viewport });

    test('opens on one thing, and nothing is rewritten by looking', async ({ page }) => {
      await openGarden(page);
      await expect(page.getByRole('heading', { name: 'Send the invoice' })).toBeVisible();
      await page.getByRole('button', { name: 'Atoms' }).click();
      await expect(page.locator('.strike')).toHaveCount(TASKS.length);
      for (const t of TASKS) expect(await saved(page, t.id)).toEqual(t);
    });

    test('opens in cut paper with nobody in it, and the other looks are one press away', async ({ page }) => {
      await openGarden(page, TASKS, { move: 0, friends: true });
      await expect(page.locator('.mm-garden')).toHaveAttribute('data-look', 'paper');
      for (const view of ['Bubbles', 'Atoms']) { await page.getByRole('button', { name: view }).click(); await expect(page.locator('.friend, img[src*="/c_"]')).toHaveCount(0); }
      await page.locator('.yours').click();
      await expect(page.getByRole('radiogroup', { name: 'Creatures' })).toHaveCount(0);
      await page.getByRole('button', { name: /Zen garden/ }).click();
      await expect(page.locator('.mm-garden')).toHaveAttribute('data-look', 'garden');
    });

    test('dragging left brings a task closer, dragging up makes it matter more, and undo puts it back', async ({ page }) => {
      await openGarden(page);
      await page.getByRole('button', { name: 'Bubbles' }).click();
      const target = orb(page, 'flights'), carry = async (x: number, y: number) => {
        const box = (await target.boundingBox())!;
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        await page.mouse.move(box.x + box.width / 2 - 20, box.y + box.height / 2, { steps: 3 });
        await page.mouse.move(x || box.x + box.width / 2, y || box.y + box.height / 2, { steps: 4 });
        await page.mouse.up();
      };
      await expect(target).toBeVisible();
      await page.waitForTimeout(900);
      const soon = (await page.locator('.whens > div').first().boundingBox())!;
      await carry(soon.x + 20, 0);
      await expect(page.getByText('Book summer flights: Today.')).toBeVisible();
      const moved = (await saved(page, 'flights'))!;
      expect(moved.metadata.canonicalTask.due).toBeLessThan(Date.now() + DAY);
      expect(moved.metadata.kept).toEqual({ by: 'something older' });
      await page.getByRole('button', { name: 'Undo' }).click();
      await expect.poll(() => saved(page, 'flights')).toEqual(TASKS[3]);
      await page.waitForTimeout(900);
      await carry(0, soon.y + 70);
      await expect(page.getByText('Book summer flights floats higher now.')).toBeVisible();
      expect((await saved(page, 'flights'))!.metadata.canonicalTask.due).toBe(TASKS[3].metadata.canonicalTask.due);
      await page.getByRole('button', { name: 'Undo' }).click();
      await expect.poll(() => saved(page, 'flights')).toEqual(TASKS[3]);
    });

    test('everyday words act before the sentence is over, and typing works from anywhere', async ({ page }) => {
      await openGarden(page);
      await page.getByRole('button', { name: 'Talk', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Listening' })).toBeVisible();
      // Only half heard: the browser hasn't said the sentence is finished, and it never does here.
      await page.evaluate(() => (window as unknown as { say: (t: string, f?: boolean) => void }).say('cross off the invoice', false));
      await expect.poll(async () => (await saved(page, 'invoice'))!.completed, { timeout: 3000 }).toBe(true);
      await page.keyboard.press('Escape');
      await page.locator('.mm-garden').press('a');
      const line = page.getByRole('textbox', { name: 'Say or type what you want' });
      await expect(line).toHaveValue('a');
      await line.fill('I’m halfway through the flights');
      await page.keyboard.press('Enter');
      await expect(page.getByText('Book summer flights: halfway.')).toBeVisible();
      expect((await saved(page, 'flights'))!.metadata.garden.along).toBe(0.5);
      await line.fill('go to atoms');
      await page.keyboard.press('Enter');
      await expect(page.locator('.mm-garden')).toHaveAttribute('data-screen', 'atoms');
      await line.fill('go back');
      await page.keyboard.press('Enter');
      await expect(page.locator('.mm-garden')).not.toHaveAttribute('data-screen', 'atoms');
    });

    test('the timer survives a reload, offers a break, and keeps the minutes with the task', async ({ page }) => {
      await openGarden(page);
      await page.clock.install();
      await page.reload();
      await page.locator('.next').getByRole('button', { name: 'Start', exact: true }).click();
      const id = (await page.locator('.stage .orb').getAttribute('data-task'))!;
      await page.getByRole('button', { name: 'Work 25 minutes, then a break' }).click();
      await expect(page.getByRole('timer')).toHaveText('25 minutes left');
      await page.clock.fastForward(10 * 60_000);
      await expect(page.getByRole('timer')).toHaveText('15 minutes left');
      await page.reload();
      await expect(page.getByText(/^15 minutes left/)).toBeVisible();
      await page.clock.fastForward(16 * 60_000);
      await expect(page.getByText('That’s 25 minutes.')).toBeVisible();
      await expect.poll(async () => (await saved(page, id))!.metadata.focusSession?.actualMin).toBe(25);
      await page.getByRole('button', { name: 'Take 5 minutes off' }).click();
      await expect(page.getByText('Break, 5 minutes left')).toBeVisible();
      await page.getByRole('button', { name: 'Put the timer away' }).click();
      await expect(page.getByText(/minutes left/)).toHaveCount(0);
    });

    test('talking changes real tasks, and long sentences ask before leaving the device', async ({ page }) => {
      await openGarden(page);
      let sent = 0;
      await page.route(/functions\/v1\/ai-conversation/, (route) => { sent += 1; return route.abort(); });
      await page.getByRole('button', { name: 'Talk', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Listening' })).toBeVisible();
      await say(page, 'move the brakes to tomorrow');
      await expect(page.getByText('Get the brakes fixed: tomorrow.')).toBeVisible();
      await say(page, 'I finished the invoice');
      await expect(page.getByText('Done. That helped work and money.')).toBeVisible();
      expect((await saved(page, 'invoice'))!.completed).toBe(true);
      await say(page, 'so the flights thing is kind of stressing me out because of the money and the dates and all of it');
      await expect(page.getByText(/It sends what you said, your open tasks and your parts of life to OpenAI/)).toBeVisible();
      await page.getByRole('button', { name: 'No, plain requests only' }).click();
      await expect(page.getByRole('button', { name: 'Keep it as a task' })).toBeVisible();
      expect(sent).toBe(0);
      await say(page, "that's all");
      await expect(page.getByRole('button', { name: 'Talk', exact: true })).toBeFocused();
    });

    test('the old home is one press away, with the same tasks, and so is the way back', async ({ page }) => {
      await openGarden(page);
      await page.locator('.yours').click();
      await page.getByRole('button', { name: 'Use the old home' }).click();
      await expect(page.locator('[data-testid=canvas-action-dock]')).toBeVisible();
      await page.reload();
      await expect(page.locator('[data-testid=canvas-action-dock]')).toBeVisible();
      await page.getByRole('button', { name: 'More destinations' }).click();
      await page.getByText('New home').click();
      await expect(page.getByRole('heading', { name: 'Send the invoice' })).toBeVisible();
    });

    test('a pin holds a task at the top, says why, and can be undone after a reload', async ({ page }) => {
      await openGarden(page);
      await page.getByRole('button', { name: 'Bubbles' }).click();
      await orb(page, 'flights').click();
      await page.getByRole('button', { name: 'Pin it to the top' }).click();
      await expect(page.getByText(/^You pinned it to the top/)).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(orb(page, 'flights').locator('.pin')).toBeVisible();
      await page.reload();
      await expect(page.getByText('Last change: Pinned “Book summer flights”.')).toBeVisible();
      await page.getByRole('button', { name: 'Undo' }).click();
      await expect.poll(() => saved(page, 'flights')).toEqual(TASKS[3]);
    });

    test('words that fit two days ask which one, typed or spoken', async ({ page }) => {
      await openGarden(page);
      const today = new Date();
      if (today.getHours() < 4) today.setDate(today.getDate() - 1);
      const name = today.toLocaleDateString('en-US', { weekday: 'long' });
      await page.getByRole('button', { name: 'Add a task' }).click();
      await page.getByRole('textbox', { name: 'What is it?' }).fill(`Call the bank ${name}`);
      const which = page.getByRole('group', { name: `Which ${name}?` });
      await expect(which.getByRole('button')).toHaveCount(2);
      await which.getByRole('button').nth(1).click();
      await expect(page.getByRole('textbox', { name: 'What is it?' })).toBeHidden();
      await page.getByRole('button', { name: 'Talk', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Listening' })).toBeVisible();
      await say(page, `move the garage to ${name}`);
      await expect(page.getByText(`Which ${name}?`)).toBeVisible();
      expect(await saved(page, 'garage')).toEqual(TASKS[4]);
      await say(page, 'the first one');
      await expect(page.getByText('Sort the garage: today.')).toBeVisible();
    });

    test('coming back after a few days gets one suggestion and no scolding', async ({ page }) => {
      await openGarden(page, [task('books', 'Return the books', -3), ...TASKS]);
      await page.evaluate(() => { const d = new Date(Date.now() - 4 * 864e5); localStorage.setItem('mind-manual.garden.seen', `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`); });
      await page.reload();
      await expect(page.getByText('Good to see you. Here’s one place to start.')).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Send the invoice' })).toBeVisible();
      await expect(page.locator('.mm-garden')).not.toContainText(/overdue|\blate\b|missed/i);
      await page.getByRole('button', { name: 'Let them go' }).click();
      await expect.poll(async () => (await saved(page, 'books'))!.metadata.canonicalTask.due).toBeUndefined();
      await page.getByRole('button', { name: 'Undo' }).click();
      await expect.poll(async () => (await saved(page, 'books'))!.metadata.canonicalTask.due).toBeTruthy();
    });

    test('talking puts the list in order, and holds a thing up to read until told', async ({ page }) => {
      await openGarden(page, TASKS.map((t) => (t.id === 'brakes' ? { ...t, caption: 'Front pads and rotors.\n\nAsk about Friday morning.' } : t)));
      await page.getByRole('button', { name: 'Talk', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Listening' })).toBeVisible();
      await say(page, 'I finished the invoice, the flights need attention and I am working on the form');
      await expect(page.locator('.lines h2')).toHaveText(['This week', 'Working on now', 'Later', 'No date', 'Moved along this week', 'Done this week']);
      await expect(page.locator('.lines')).not.toContainText('Send the invoiceToday');
      await expect(page.getByRole('region', { name: 'Working on now' }).locator('[data-task=form]')).toBeVisible();
      await expect(page.locator('[data-task=flights] .num.red')).toBeVisible();
      await say(page, 'let me see the brakes');
      const held = page.getByRole('dialog', { name: 'Get the brakes fixed' });
      await expect(held).toContainText('Ask about Friday morning.');
      const { violations } = await new AxeBuilder({ page }).include('.mm-garden').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
      expect(violations.map((v) => `${v.id} ${v.nodes[0].target.join(' ')}`)).toEqual([]);
      await say(page, 'got it');
      await expect(held).toBeHidden();
      await say(page, 'pull up the email from Sam');
      await expect(page.getByRole('dialog', { name: 'Your email isn’t connected here yet' })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
    });

    test('a finished task leaves with a show, or quietly when movement is off', async ({ page }) => {
      await openGarden(page, TASKS, { move: 1 });
      await page.getByRole('button', { name: 'Bubbles' }).click();
      await page.getByRole('button', { name: 'Line them up' }).click();
      await page.getByRole('button', { name: 'Finish “Sign the trip form”' }).click();
      await expect(page.locator('canvas.leaving')).toHaveCount(1);
      expect((await saved(page, 'form'))!.completed).toBe(true);
      await expect(page.locator('canvas.leaving')).toHaveCount(0, { timeout: 9000 });
      await page.locator('.yours').click();
      await page.getByRole('radiogroup', { name: /mov/i }).getByRole('radio').first().click();
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: 'Finish “Get the brakes fixed”' }).click();
      await expect.poll(async () => (await saved(page, 'brakes'))!.completed).toBe(true);
      await expect(page.locator('canvas.leaving')).toHaveCount(0);
    });

    test('a task checked off on the board is done in the garden, and can come back', async ({ page }) => {
      await openGarden(page);
      await page.goto('/kanban');
      const welcome = page.getByRole('dialog', { name: 'Welcome' });
      await welcome.waitFor({ timeout: 4000 }).then(() => welcome.getByRole('button', { name: 'Close', exact: true }).click(), () => undefined);
      await page.getByRole('button', { name: /Task: Sign the trip form/ }).getByRole('checkbox').click();
      await expect.poll(async () => (await saved(page, 'form'))!.completed).toBe(true);
      await page.goto('/');
      await page.getByRole('button', { name: 'Bubbles' }).click();
      await page.getByRole('button', { name: 'Line them up' }).click();
      await page.getByRole('button', { name: 'Bring back “Sign the trip form”' }).click();
      await expect.poll(async () => (await saved(page, 'form'))!.completed).toBe(false);
    });

    test('striking something off sends it round every part of life it feeds', async ({ page }) => {
      await openGarden(page);
      await page.getByRole('button', { name: 'Atoms' }).click();
      const line = page.getByRole('button', { name: /^Send the invoice\. Feeds work and money/ });
      await line.hover();
      await expect(page.getByText('You get paid', { exact: true })).toBeVisible();
      await line.click();
      await expect.poll(async () => (await saved(page, 'invoice'))!.completed).toBe(true);
      await expect(page.getByRole('button', { name: 'Work, 1 done today' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Money, 1 done today' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Family', exact: true })).toBeVisible();
      await page.reload();
      await expect(page.getByRole('button', { name: 'Money, 1 done today' })).toBeVisible();
      await page.getByRole('button', { name: /^Send the invoice\. Struck off/ }).click();
      await expect.poll(async () => (await saved(page, 'invoice'))!.completed).toBe(false);
      await expect(page.getByRole('button', { name: 'Money', exact: true })).toBeVisible();
      await page.getByRole('button', { name: /^You\. Change/ }).click();
      await page.getByRole('textbox', { name: 'What goes in the middle' }).fill('A good dad');
      await page.getByRole('button', { name: 'Keep it' }).click();
      await expect(page.getByRole('button', { name: /^A good dad/ })).toBeVisible();
      await page.getByRole('button', { name: 'Family', exact: true }).click();
      await expect(page.locator('.strike')).toHaveCount(3);
    });

    test('people name their own parts of life, and nothing comes untied', async ({ page }) => {
      await openGarden(page, [...TASKS, task('piano', 'Practice piano with Leo', 2), task('band', 'Book the band room', 4, { family: 'Leo plays too' })]);
      await page.getByRole('button', { name: 'Atoms' }).click();
      const parts = page.getByRole('group', { name: 'Parts of your life' }), sheet = page.getByRole('dialog'), links = async (id: string) => (await saved(page, id)).metadata.canonicalTask.domainLinks.map((l) => l.domainId).sort();
      await expect(parts.getByRole('button')).toHaveCount(6);
      await page.getByRole('button', { name: 'Name your parts of life' }).click();
      await sheet.getByLabel('Name of a new part of life').fill('music');
      await sheet.getByRole('button', { name: 'Add it' }).click();
      await expect(sheet.getByRole('group', { name: 'These look like Music' }).getByRole('checkbox')).toHaveCount(2);
      await sheet.getByRole('button', { name: 'Put them there' }).click();
      await expect(sheet.getByText('Those 2 feed Music now.')).toBeVisible();
      expect(await links('band')).toEqual(['family', 'music']);
      await sheet.getByLabel('Name of Money').fill('Cash flow'); await page.keyboard.press('Enter');
      await expect(sheet.getByText(/Money is called Cash flow now\. The 2 things tied to it came along\./)).toBeVisible();
      await sheet.getByRole('button', { name: 'Close', exact: true }).click();
      await page.reload();
      await expect(parts.getByRole('button', { name: /^(Music|Cash flow)$/ })).toHaveCount(2);
      expect(await links('invoice')).toEqual(['career', 'financial-wellbeing']);

      // Taking one out leaves the saved tie alone, and its name still says where it went.
      await parts.getByRole('button', { name: 'Music' }).click();
      await page.getByRole('button', { name: 'Change Music' }).click();
      await sheet.getByRole('button', { name: 'Take Music out' }).click();
      await expect(sheet.getByText('Music is put away. Anything tied to it stays tied.')).toBeVisible();
      expect(await links('band')).toEqual(['family', 'music']);
      await sheet.getByRole('button', { name: 'Close', exact: true }).click();
      await expect(parts.getByRole('button', { name: 'Music' })).toHaveCount(0);

      // By voice, and back the same way.
      await page.getByRole('button', { name: 'Talk' }).click();
      await say(page, 'Add a part of life called music');
      await expect(page.getByText('Music is back, with everything tied to it.')).toBeVisible();
      await expect(parts.getByRole('button', { name: 'Music' })).toHaveCount(1);
      await say(page, 'undo that');
      await expect(parts.getByRole('button', { name: 'Music' })).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    });

    test('a bigger part of life holds smaller ones, and pressing it opens them', async ({ page }) => {
      await openGarden(page, [...TASKS, task('plan', 'Read about the pension', 2)]);
      await page.getByRole('button', { name: 'Atoms' }).click();
      const parts = page.getByRole('group', { name: 'Parts of your life' }), sheet = page.getByRole('dialog');
      await page.getByRole('button', { name: 'Name your parts of life' }).click();
      await sheet.getByRole('button', { name: 'More about Money' }).click();
      await sheet.getByLabel('Name of a smaller part inside Money').fill('retirement'); await page.keyboard.press('Enter');
      await sheet.getByRole('button', { name: 'Put it there' }).click();
      await sheet.getByRole('button', { name: 'More about Home' }).click();
      await sheet.getByLabel('Where Home goes').selectOption('family');
      await sheet.getByRole('button', { name: 'Close', exact: true }).click();
      await page.reload();
      await expect(parts.locator('.atom')).toHaveCount(5);
      await parts.getByRole('button', { name: /^Money/ }).click();
      await parts.getByRole('button', { name: 'Retirement', exact: true }).click();
      await expect(page.locator('.job')).toHaveCount(1);
      await expect(page.getByRole('button', { name: /^Read about the pension\. Feeds Retirement/ })).toBeVisible();
      await page.getByRole('button', { name: 'Show everything' }).click();

      await page.getByRole('button', { name: 'Talk' }).click();
      await say(page, 'Take home out of family');
      await expect(page.getByText('Home is on its own now.')).toBeVisible();
      await expect(parts.getByRole('button', { name: 'Home', exact: true })).toHaveCount(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    });

    test('a meeting waits for a yes on each thing, and nothing is sent', async ({ page }) => {
      await openGarden(page);
      await page.getByRole('button', { name: /^Meeting/ }).click();
      await page.getByLabel('The meeting’s notes or transcript').fill('Launch check-in\n\nDana: I\'ll send the contract by Friday.\nSam: Great. I\'ll write the headline tomorrow.\nDana: And Lee will fix the contact form.');
      await page.getByRole('button', { name: 'Sam', exact: true }).click();
      await expect(page.getByText('3 things to go through')).toBeVisible();
      const sent: string[] = [];
      // The app makes calls of its own, and none of them may carry a word of the meeting.
      page.on('request', (r) => { const all = decodeURIComponent(r.url()) + (r.postData() ?? ''); if (/contract|headline|contact form|Dana|check-in/i.test(all)) sent.push(r.url()); });
      await page.getByRole('button', { name: 'Go through them' }).click();
      const everything = () => page.evaluate(() => new Promise<ReturnType<typeof task>[]>((done) => { const open = indexedDB.open('BubbleUniverse'); open.onsuccess = () => { const all = open.result.transaction(['bubbles']).objectStore('bubbles').getAll(); all.onsuccess = () => { open.result.close(); done(all.result); }; }; }));
      await expect(page.getByRole('heading', { name: 'Send the contract' })).toBeVisible();
      expect(await everything()).toHaveLength(TASKS.length);
      await page.getByRole('button', { name: 'Yes, that’s Dana’s' }).click();
      await expect.poll(async () => (await everything()).length).toBe(TASKS.length + 1);
      await page.getByRole('button', { name: 'Undo' }).click();
      await expect.poll(async () => (await everything()).length).toBe(TASKS.length);
      await expect(page.getByRole('heading', { name: 'Send the contract' })).toBeVisible();
      await page.getByRole('button', { name: 'Leave it out' }).click();
      await page.reload();
      await expect(page.getByRole('heading', { name: 'Write the headline' })).toBeVisible();
      await page.getByRole('button', { name: 'Yes, that’s mine' }).click();
      await page.getByRole('button', { name: /^You(,|$)/ }).click();
      await page.getByRole('button', { name: 'Yes, that’s mine' }).click();
      await expect(page.getByText('2 are yours.')).toBeVisible();
      expect(await everything()).toHaveLength(TASKS.length + 2);
      expect(sent).toEqual([]);
    });

    for (const look of ['garden', 'tide', 'paper', 'plain']) for (const light of ['day', 'evening']) {
      test(`meets WCAG AA in ${look}, ${light}`, async ({ page }) => {
        await openGarden(page, TASKS, { move: 0, look, light });
        const scan = async (where: string) => {
          await page.waitForTimeout(700);
          const { violations } = await new AxeBuilder({ page }).include('.mm-garden').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
          expect(violations.map((v) => `${where}: ${v.id} ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
        };
        await scan('home');
        await page.getByRole('button', { name: 'Atoms' }).click(); await page.locator('.strike').nth(1).click(); await scan('atoms');
        await page.getByRole('button', { name: 'Name your parts of life' }).click(); await page.getByRole('button', { name: 'Travel' }).click(); await page.getByRole('button', { name: 'More about Travel' }).click(); await scan('parts of life'); await page.keyboard.press('Escape'); await scan('six atoms');
        await page.getByRole('button', { name: 'Undo' }).click();
        await page.getByRole('button', { name: 'Bubbles' }).click(); await scan('bubbles');
        await page.getByRole('button', { name: 'Day by day' }).click(); await scan('days');
        await page.getByRole('button', { name: 'Line them up' }).click(); await scan('list');
        await page.locator('.line', { hasText: 'Get the brakes fixed' }).click(); await scan('task');
        await page.keyboard.press('Escape');
        await page.locator('.yours').click(); await scan('settings');
        await page.keyboard.press('Escape');
        await page.getByRole('button', { name: /^Meeting/ }).click();
        await page.getByRole('button', { name: 'Sample: a work check-in' }).click(); await scan('bring in a meeting');
        await page.getByRole('button', { name: 'Go through them' }).click(); await scan('meeting');
        await page.locator('.meet .row .go').click(); await page.locator('.meet').getByText('Leave it out').click(); await scan('meeting, part way');
      });
    }
  });
}
