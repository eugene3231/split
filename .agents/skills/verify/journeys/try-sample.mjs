export default async function trySample({ page, step, storage, assert }) {
  const link = page.getByTestId('try-sample-btn');

  await step('the first screen offers the sample', async () => {
    await link.waitFor();
    assert.match(await link.innerText(), /Lunch for 3/);
  });

  await step('it goes once an item is typed, and comes back when it is cleared', async () => {
    const item = page.getByPlaceholder('Item name');
    const before = await item.boundingBox();
    await item.fill('Laksa');
    await link.waitFor({ state: 'detached' });
    const after = await item.boundingBox();
    assert.ok(Math.abs(after.y - before.y) < 16, `the row stays put: ${before.y} to ${after.y}`);
    await item.fill('');
    await link.waitFor();
  });

  await step('tapping it opens Lunch for 3 on Items', async () => {
    await link.click();
    await page.getByTestId('wizard-step-panel').getByText('Truffle Fries').first().waitFor();
    assert.match(await page.getByTestId('wizard-continue-btn').innerText(), /^See summary/);
    const { people } = (await storage())['split:receipt-draft:v1'];
    assert.deepEqual(
      people.map((person) => person.name),
      ['Alice', 'Bob', 'Charlie'],
    );
  });
}
