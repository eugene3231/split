// A group with more expenses than the first draw holds: opening it, Back, a friend's change and a turned phone.
const EXPENSES = 45;

export default async function groupLongList({ page: ana, step, shot, url, assert }) {
  const button = (page, name) => page.getByRole('button', { name });
  const rows = (page) => page.getByRole('link', { name: /Meal \d+/ });
  const row = (page, number) => page.getByRole('link', { name: new RegExp(`^Meal ${number} `) });
  const top = async (locator) => Math.round((await locator.boundingBox()).y);

  const addExpense = async (page, title) => {
    await button(page, 'Add expense').click();
    await page.getByRole('link', { name: /Quick expense/ }).click();
    await page.getByLabel('Amount').fill('10');
    await page.getByLabel('What was it for?').fill(title);
    await button(page, /^Add/).click();
    await row(page, title.replace('Meal ', '')).waitFor();
  };

  const link = await step('Ana makes a group', async () => {
    await ana.goto(`${url}?phone=ana`);
    await button(ana, 'New group').click();
    await ana.getByLabel('Group name').fill('Flat');
    await ana.getByLabel('Your name').fill('Ana');
    await ana.getByLabel('Friends').fill('Ben');
    await button(ana, 'Create group').click();
    const address = ana.getByRole('dialog', { name: 'Invite friends' }).getByText(/\/join#/);
    const invite = (await address.innerText()).trim();
    await button(ana, 'Done').click();
    return invite;
  });

  await step(`she adds ${EXPENSES} expenses`, async () => {
    for (let number = 1; number <= EXPENSES; number++) await addExpense(ana, `Meal ${number}`);
  });

  await step('opened from home, the group lists every one of them', async () => {
    await ana.getByRole('link', { name: 'Your groups' }).click();
    await ana.getByRole('link', { name: /Flat/ }).click();
    await row(ana, 1).waitFor();
    assert.equal(await rows(ana).count(), EXPENSES);
  });

  await step(
    'a row is as tall blank as drawn, at any text size and whatever is in it',
    async () => {
      const height = () => ana.evaluate(() => document.documentElement.scrollHeight);
      const drawn = '* { content-visibility: visible !important }';
      for (const change of [
        'li {}',
        'html { font-size: 200% }',
        'li a span { line-height: 5rem }',
      ]) {
        const changed = await ana.addStyleTag({ content: change });
        const blank = await height();
        const all = await ana.addStyleTag({ content: drawn });
        assert.equal(await height(), blank, change);
        for (const style of [changed, all]) await style.evaluate((element) => element.remove());
      }
    },
  );

  await step('Back from an entry deep in the list lands on the same row', async () => {
    await row(ana, 5).scrollIntoViewIfNeeded();
    const before = await top(row(ana, 5));
    await row(ana, 5).click();
    await ana.getByLabel('What was it for?').waitFor();
    await ana.goBack();
    await row(ana, 5).waitFor();
    await ana.waitForFunction(() => window.scrollY > 0);
    assert.equal(await top(row(ana, 5)), before);
  });

  await step('a sheet opens and closes without moving the list', async () => {
    const before = await top(row(ana, 5));
    await button(ana, 'Add expense').click();
    await button(ana, 'Close').click();
    assert.equal(await top(row(ana, 5)), before);
  });

  await step("Ben's expense arrives without moving the row Ana reads", async () => {
    const ben = await ana.context().newPage();
    await ben.goto(link.replace('/join#', '/join?phone=ben#'));
    await button(ben, /Ben/).click();
    const before = await top(row(ana, 5));
    await addExpense(ben, `Meal ${EXPENSES + 1}`);
    await row(ana, EXPENSES + 1).waitFor({ state: 'attached' });
    await shot('ben', ben);
    assert.equal(await top(row(ana, 5)), before);
    await ben.close();
  });

  await step('turning the phone keeps the row on screen', async () => {
    const upright = ana.viewportSize();
    await ana.setViewportSize({ width: upright.height, height: upright.width });
    const turned = await top(row(ana, 5));
    assert.ok(turned >= 0 && turned < upright.width, `the row is at ${turned}`);
    await ana.setViewportSize(upright);
  });

  await step('with no signal, the group still opens whole', async () => {
    await ana.getByRole('switch', { name: 'Online' }).click();
    await ana.getByRole('link', { name: 'Your groups' }).click();
    await ana.getByRole('link', { name: /Flat/ }).click();
    await row(ana, 1).waitFor();
    assert.equal(await rows(ana).count(), EXPENSES + 1);
  });

  await step('the activity list reaches back to the start', async () => {
    await ana.getByRole('link', { name: 'Activity' }).click();
    await ana.getByText('Flat was created').waitFor();
  });
}
