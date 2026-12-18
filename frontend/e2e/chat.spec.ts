import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.route('**/api/models', route => route.fulfill({
    json: { name: 'Alex', model: 'gpt-oss:20b', models: [
      { name: 'gpt-oss:20b', chat: true },
      { name: 'custom:7b', chat: true },
      { name: 'embed:latest', chat: false },
    ] },
  }))
})

for (const [width, height] of [[1440, 900], [390, 844]]) {
  test('long conversations scroll without a visible scrollbar at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.route('**/api/chat', route => route.fulfill({
      json: { reply: 'A long reply.\n\n'.repeat(60), model: 'gpt-oss:20b' },
    }))
    await page.goto('/')
    await page.getByRole('textbox').fill('Write a long reply')
    await page.getByLabel('Send message').click()
    const thread = page.getByRole('log')
    await expect(thread).toHaveCSS('scrollbar-width', 'none')
    const scrollTop = () => thread.evaluate(el => el.scrollTop)
    await expect.poll(scrollTop).toBeGreaterThan(0)
    const bottom = await scrollTop()
    await thread.hover()
    await page.mouse.wheel(0, -400)
    await expect.poll(scrollTop).toBeLessThan(bottom)
    await page.mouse.wheel(0, 400)
    await expect.poll(scrollTop).toBe(bottom)
  })

  test('chat layout and keyboard input at ' + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height })
    await page.goto('/')
    await expect(page.getByText('Ollama online')).toBeVisible()
    await page.screenshot({ path: info.outputPath('welcome.png'), fullPage: true })
    expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(width)
    const input = page.getByRole('textbox')
    await expect(page.getByLabel('Send message')).toBeDisabled()
    await page.getByRole('button', { name: 'gpt-oss:20b' }).click()
    const picker = page.getByRole('group', { name: 'Ollama models' })
    await expect(picker.getByRole('button', { pressed: true })).toHaveText('gpt-oss:20b')
    await expect(picker.getByRole('button', { name: /embed:latest/ })).toBeDisabled()
    await expect(picker.getByRole('button', { name: /Download more models/ })).toBeDisabled()
    await expect(picker).toBeInViewport({ ratio: 1 })
    await page.screenshot({ path: info.outputPath('picker.png') })
    await page.keyboard.press('Escape')
    await expect(picker).toBeHidden()
    await expect(input).toHaveValue('')
    await input.fill('One')
    await input.press('Shift+Enter')
    await input.pressSequentially('Two')
    await page.route('**/api/chat', route => route.fulfill({
      json: { reply: '**Hello** from your local assistant.', model: 'gpt-oss:20b' },
    }))
    const next = page.waitForRequest('**/api/chat')
    await input.press('Enter')
    expect((await next).postDataJSON().messages).toEqual([{ role: 'user', content: 'One\nTwo' }])
    await expect(page.getByRole('log').locator('strong')).toHaveText('Hello')
    await page.getByRole('button', { name: 'New chat' }).click()
    await page.getByText('Cancel').click()
    await expect(page.getByRole('log')).toBeVisible()
    await page.getByRole('button', { name: 'New chat' }).click()
    await page.getByText('Start new chat').click()
    await expect(page.getByRole('log')).toHaveCount(0)
    await expect(input).toHaveValue('')
  })
}

test('a selection applies to the draft, follow-ups, new chats and reloads', async ({ page }) => {
  await page.route('**/api/chat', route => route.fulfill({
    json: { reply: 'OK', model: route.request().postDataJSON().model },
  }))
  await page.goto('/')
  const input = page.getByRole('textbox')
  await input.fill('First')
  await page.getByRole('button', { name: 'gpt-oss:20b' }).click()
  await page.getByRole('button', { name: 'custom:7b' }).click()
  await expect(input).toHaveValue('First')
  const selected = page.getByRole('button', { name: 'custom:7b' })
  for (const [index, text] of ['First', 'Second'].entries()) {
    await input.fill(text)
    const next = page.waitForRequest('**/api/chat')
    await input.press('Enter')
    const request = (await next).postDataJSON()
    expect(request.model).toBe('custom:7b')
    expect(request.messages).toHaveLength(index * 2 + 1)
    await expect(page.getByRole('article')).toHaveCount(index + 1)
  }
  await page.getByRole('button', { name: 'New chat' }).click()
  await page.getByText('Start new chat').click()
  await expect(selected).toBeVisible()
  await page.reload()
  await expect(selected).toBeVisible()
})

test('refreshing the list falls back automatically when the selection is gone', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'gpt-oss:20b' }).click()
  await page.getByRole('button', { name: 'custom:7b' }).click()
  await page.getByRole('textbox').fill('Keep my draft')
  await page.route('**/api/models', route => route.fulfill({
    json: { name: 'Alex', model: 'gpt-oss:20b', models: [
      { name: 'gpt-oss:20b', chat: true },
      { name: 'new:8b', chat: true },
    ] },
  }))
  await page.getByRole('button', { name: 'custom:7b' }).click()
  await expect(page.getByRole('button', { name: 'new:8b' })).toBeVisible()
  await expect(page.getByRole('button', { pressed: true })).toHaveText('gpt-oss:20b')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('textbox')).toHaveValue('Keep my draft')
  await expect(page.getByLabel('Send message')).toBeEnabled()
  await page.reload()
  await expect(page.getByTitle('Select an Ollama model')).toHaveText('gpt-oss:20b')
})

test('first visit sends with the detected model without opening the picker', async ({ page }) => {
  await page.route('**/api/models', route => route.fulfill({
    json: { name: 'Alex', model: 'zeta:7b', models: [
      { name: 'embed:latest', chat: false },
      { name: 'zeta:7b', chat: true },
      { name: 'gemma4:12b', chat: true },
    ] },
  }))
  await page.route('**/api/chat', route => route.fulfill({ json: { model: 'zeta:7b', reply: 'OK' } }))
  await page.goto('/')
  await expect(page.getByTitle('Select an Ollama model')).toHaveText('zeta:7b')
  await page.getByRole('textbox').fill('Hello')
  const next = page.waitForRequest('**/api/chat')
  await page.getByLabel('Send message').click()
  expect((await next).postDataJSON().model).toBe('zeta:7b')
  await expect(page.getByRole('article')).toContainText('OK')
})

test('failed request keeps the draft and permits retry', async ({ page }) => {
  await page.route('**/api/chat', route => route.fulfill({ status: 503, json: { detail: 'Model offline' } }))
  await page.goto('/')
  const input = page.getByRole('textbox')
  await input.fill('Try again')
  await page.getByLabel('Send message').click()
  await expect(page.getByRole('alert')).toContainText('Model offline')
  await expect(input).toHaveValue('Try again')
  await page.getByRole('button', { name: 'Reconnect' }).click()
  await expect(page.getByLabel('Send message')).toBeEnabled()
})
