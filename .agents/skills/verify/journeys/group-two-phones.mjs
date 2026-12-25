// Two tabs are two phones on the dev server's fake backend, which both reach through localStorage.
export default async function groupTwoPhones({ page: ana, step, shot, url, assert }) {
  const errors = [];
  const button = (page, name) => page.getByRole('button', { name });
  const balance = (page) => page.getByRole('region', { name: 'Your balance' });

  const addExpense = async (page, amount, title) => {
    await button(page, 'Add expense').click();
    await page.getByRole('link', { name: /Quick expense/ }).click();
    await page.getByLabel('Amount').fill(amount);
    await page.getByLabel('What was it for?').fill(title);
    await shot(`expense-${title.toLowerCase()}`, page);
    await button(page, /^Add/).click();
    await page.getByRole('link', { name: new RegExp(title) }).waitFor();
  };

  await step('home offers to go on with the split already started', async () => {
    await ana.getByTestId('people-input').fill('Zoe, Yan');
    await ana.getByTestId('people-add-btn').click();
    await ana.goto(`${url}?phone=ana`);
    await ana.getByRole('link', { name: 'Continue' }).waitFor();
  });

  const link = await step('Ana makes a group and gets an invite link', async () => {
    await button(ana, 'New group').click();
    await ana.getByLabel('Group name').fill('Japan 2026');
    await ana.getByLabel('Your name').fill('Ana');
    await ana.getByLabel('Friends').fill('Ben, Cat');
    await shot('new-group', ana);
    await button(ana, 'Create group').click();
    const dialog = ana.getByRole('dialog', { name: 'Invite friends' });
    return (await dialog.getByText(/\/join#/).innerText()).trim();
  });

  const ben = await step('Ben opens the link and picks his name', async () => {
    await button(ana, 'Done').click();
    const page = await ana.context().newPage();
    page.on('pageerror', (error) => errors.push(String(error)));
    await page.goto(link.replace('/join#', '/join?phone=ben#'));
    await button(page, /Ben/).waitFor();
    await shot('who-are-you', page);
    await button(page, /Ben/).click();
    await page.getByText('No expenses yet').waitFor();
    return page;
  });

  await step('Ana adds a dinner and Ben sees it', async () => {
    await addExpense(ana, '90', 'Dinner');
    await ben.getByRole('link', { name: /Dinner/ }).waitFor();
    assert.match(await balance(ben).innerText(), /owe.*30\.00/i);
  });

  await step('Ben adds a taxi with no signal, then gets it back', async () => {
    await ben.getByRole('switch', { name: 'Online' }).click();
    await addExpense(ben, '30', 'Taxi');
    await ben.getByText(/Saved on this phone/).waitFor();
    await shot('ben-offline', ben);
    assert.equal(await ana.getByRole('link', { name: /Taxi/ }).count(), 0);
    await ben.getByRole('switch', { name: 'Online' }).click();
    await ana.getByRole('link', { name: /Taxi/ }).waitFor();
    assert.match(await balance(ana).innerText(), /50\.00/);
  });

  await step('Ana adds a receipt split item by item', async () => {
    await button(ana, 'Add expense').click();
    await ana.getByRole('link', { name: /Scan a receipt/ }).click();
    await ana.getByPlaceholder('Item name').last().fill('Ramen');
    await ana.getByRole('textbox', { name: 'Price' }).last().fill('12');
    await shot('group-receipt', ana);
    await ana.getByTestId('wizard-continue-btn').click();
    await ana.getByRole('checkbox', { name: 'Ramen' }).click();
    await shot('group-receipt-items', ana);
    while (!(await ana.getByTestId('save-receipt-to-group').isVisible())) {
      await ana.getByTestId('wizard-continue-btn').click();
    }
    await shot('group-receipt-summary', ana);
    await ana.getByTestId('save-receipt-to-group').click();
    await ben.getByRole('link', { name: /Receipt/ }).waitFor();
  });

  await step('Ben settles up', async () => {
    await ben.getByRole('link', { name: 'Settle up' }).click();
    await shot('settle-up', ben);
    while ((await button(ben, 'Mark paid').count()) > 0) {
      await button(ben, 'Mark paid').first().click();
    }
    await ben.getByRole('heading', { name: "Everyone's settled up" }).waitFor();
    await shot('settled', ben);
    await ana
      .getByText(/settled up/i)
      .first()
      .waitFor();
  });

  await step('the activity list names who did what', async () => {
    await ana.getByRole('link', { name: 'Activity' }).click();
    await ana
      .getByText(/Dinner/)
      .first()
      .waitFor();
  });

  await step('the group is on home, and the split from before still opens', async () => {
    await ana.getByRole('link', { name: /Back to/ }).click();
    await ana.getByRole('link', { name: 'Your groups' }).click();
    await ana.getByRole('link', { name: /Japan 2026/ }).waitFor();
    await shot('home', ana);
    await ana.getByRole('link', { name: 'Continue' }).click();
    await ana.getByTestId('people-list').getByText('Zoe').waitFor();
  });

  assert.deepEqual(errors, [], 'no uncaught errors on the second phone');
}
