export default async function trySample({ page, step, storage, assert }) {
  const link = page.getByTestId('try-sample-btn');

  await step('the first screen offers the sample', async () => {
    await link.waitFor();
    assert.match(await link.innerText(), /Lunch for 3/);
  });

  await step('it goes once someone is added, and comes back when they are removed', async () => {
    await page.getByTestId('people-input').fill('Dana');
    await page.getByTestId('people-add-btn').click();
    await link.waitFor({ state: 'detached' });
    await page.getByRole('button', { name: 'Remove Dana' }).click();
    await link.waitFor();
  });

  await step('tapping it opens Lunch for 3 on Items', async () => {
    await link.click();
    await page.getByTestId('wizard-step-panel').getByText('Truffle Fries').first().waitFor();
    assert.match(await page.getByTestId('wizard-continue-btn').innerText(), /^Next: Bob/);
    const { people } = (await storage())['split:receipt-draft:v1'];
    assert.deepEqual(
      people.map((person) => person.name),
      ['Alice', 'Bob', 'Charlie'],
    );
  });
}
