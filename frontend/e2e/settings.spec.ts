import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.route('**/api/models', route => route.fulfill({
    json: { name: 'Alex', model: 'gpt-oss:20b', models: [{ name: 'gpt-oss:20b', chat: true }] },
  }))
})

for (const [width, height] of [[1440, 900], [390, 844], [320, 620]]) {
  test('general settings and navigation at ' + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height })
    await page.goto('/')
    await expect(page.getByText('Ollama online')).toBeVisible()
    const input = page.getByRole('textbox', { name: 'Message JARVIS' })
    const newChat = page.getByRole('button', { name: 'New chat' })
    await expect(newChat).toHaveText('')
    await expect(newChat.locator('svg.lucide-square-pen')).toBeVisible()
    await page.screenshot({ path: info.outputPath('header.png') })
    await input.fill('Keep my draft')
    await page.getByRole('button', { name: 'Settings' }).click()
    const settings = page.getByRole('dialog', { name: 'Settings' })
    await expect(settings).toBeInViewport({ ratio: 1 })
    await expect(settings.getByText('Saved locally')).toBeVisible()
    await expect(settings.getByRole('switch', { name: 'Send with Enter' })).toBeEnabled()
    await page.screenshot({ path: info.outputPath('general.png') })
    await settings.getByRole('button', { name: 'Light' }).click()
    await settings.getByRole('button', { name: 'Violet' }).click()
    await expect(settings.getByRole('button', { name: 'Violet' })).toHaveAttribute('aria-pressed', 'true')
    await page.screenshot({ path: info.outputPath('light.png'), animations: 'disabled' })
    for (const label of ['Personality', 'Voice & audio', 'Models', 'Memory', 'Integrations', 'Privacy & security']) {
      if (width <= 820) await settings.getByRole('combobox', { name: 'Settings section' }).selectOption(label)
      else await settings.getByRole('button', { name: label, exact: true }).click()
      await expect(settings.getByRole('heading', { name: label, exact: true })).toBeVisible()
      if (label === 'Personality') await expect(settings.getByRole('combobox', { name: 'Tone' })).toBeEnabled()
      else await expect(settings.locator('fieldset :enabled')).toHaveCount(0)
      expect(await settings.locator('.settings-scroll').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
      if (label === 'Voice & audio') await page.screenshot({ path: info.outputPath('voice.png') })
    }
    await settings.getByRole('button', { name: 'Back to chat' }).click()
    await expect(settings).toBeHidden()
    await expect(input).toHaveValue('Keep my draft')
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
    await page.screenshot({ path: info.outputPath('light-chat.png'), animations: 'disabled' })
    await page.goForward()
    await expect(settings).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(settings).toBeHidden()
    await expect(input).toHaveValue('Keep my draft')
  })
}

test('the JARVIS wordmark and tab icon follow the active accent in both themes', async ({ page }) => {
  await page.goto('/#settings')
  const logo = page.getByRole('dialog').getByRole('img', { name: 'JARVIS' })
  await expect(logo).toBeVisible()
  await expect(logo).toHaveCSS('mask-image', /jarvis\.svg/)
  for (const theme of ['Dark', 'Light']) {
    await page.getByRole('button', { name: theme, exact: true }).click()
    for (const color of ['Cyan', 'Blue', 'Violet', 'Mint', 'Amber']) {
      const swatch = page.getByRole('button', { name: color, exact: true })
      await swatch.click()
      const accent = await swatch.evaluate(el => getComputedStyle(el).getPropertyValue('--accent').trim())
      await expect(swatch).toHaveCSS('background-color', await logo.evaluate(el => getComputedStyle(el).backgroundColor))
      const icon = await page.locator('link[rel="icon"]').getAttribute('href')
      expect(decodeURIComponent(icon!)).toContain(`fill="${accent}"`)
    }
  }
})

test('settings slide in from the right and slide back out', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/')
  await page.getByRole('button', { name: 'Settings' }).click()
  const panel = page.locator('.settings-page')
  await expect.poll(() => panel.evaluate(el => el.getBoundingClientRect().x)).toBeGreaterThan(0)
  await expect(panel).toBeInViewport({ ratio: 1 })
  await page.goBack()
  await expect.poll(() => panel.evaluate(el => el.getBoundingClientRect().x)).toBeGreaterThan(0)
  await expect(panel).toBeHidden()
})

test('personal settings persist and Ctrl+Enter and the arrow send multiline prompts', async ({ page }) => {
  await page.route('**/api/chat', route => route.fulfill({ json: { model: 'gpt-oss:20b', reply: 'OK' } }))
  await page.goto('/#settings')
  await page.getByRole('textbox', { name: 'Display name' }).fill('Taylor')
  await page.getByRole('switch', { name: 'Send with Enter' }).click()
  await page.getByRole('button', { name: 'Light' }).click()
  await page.getByRole('button', { name: 'Mint' }).click()
  await page.getByRole('button', { name: 'Personality' }).click()
  await page.getByRole('combobox', { name: 'Tone' }).selectOption('Friendly')
  await page.getByRole('button', { name: 'Back to chat' }).click()
  await expect(page.getByRole('heading')).toContainText('Taylor')
  await page.reload()
  await expect(page.getByRole('heading')).toContainText('Taylor')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await expect(page.locator('html')).toHaveAttribute('data-accent', 'Mint')
  const field = page.getByRole('textbox')
  await field.fill('First')
  await field.press('Enter')
  await field.pressSequentially('Second')
  await expect(field).toHaveValue('First\nSecond')
  const sent = page.waitForRequest('**/api/chat')
  await field.press('Control+Enter')
  expect((await sent).postDataJSON()).toMatchObject({
    display_name: 'Taylor', tone: 'Friendly', stream: false,
    messages: [{ role: 'user', content: 'First\nSecond' }],
  })
  await expect(page.getByRole('article')).toHaveCount(1)
  await field.fill('Next')
  await page.getByLabel('Send message').click()
  await expect(page.getByRole('article')).toHaveCount(2)
})

test('streaming shows partial text before completion, then switches back to full replies', async ({ page }) => {
  await page.addInitScript(() => {
    const fetch = window.fetch.bind(window)
    window.fetch = async (path, init) => {
      if (path !== '/api/chat' || !JSON.parse(String(init?.body)).stream) return fetch(path, init)
      return new Response(new ReadableStream({
        start(controller) {
          const encode = (line: string) => new TextEncoder().encode(line + '\n')
          controller.enqueue(encode('{"delta":"In progress"}'))
          window.addEventListener('finish-reply', () => {
            controller.enqueue(encode('{"delta":" and complete."}'))
            controller.enqueue(encode('{"done":true}'))
            controller.close()
          }, { once: true })
        },
      }))
    }
  })
  await page.route('**/api/chat', route => route.fulfill({ json: { model: 'gpt-oss:20b', reply: 'Full answer' } }))
  await page.goto('/#settings')
  await page.getByRole('switch', { name: 'Stream replies' }).click()
  await page.getByRole('button', { name: 'Back to chat' }).click()
  const field = page.getByRole('textbox')
  await field.fill('Start')
  await field.press('Enter')
  await expect(page.getByRole('article')).toContainText('In progress')
  await expect(page.getByLabel('Copy reply')).toHaveCount(0)
  await page.evaluate(() => window.dispatchEvent(new Event('finish-reply')))
  await expect(page.getByRole('article')).toContainText('In progress and complete.')
  await expect(page.getByLabel('Copy reply')).toBeVisible()
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('switch', { name: 'Stream replies' }).click()
  await page.getByRole('button', { name: 'Back to chat' }).click()
  await field.fill('Continue')
  await field.press('Enter')
  await expect(page.getByRole('article').last()).toContainText('Full answer')
})

test('an interrupted stream restores the draft and discards partial content', async ({ page }) => {
  await page.route('**/api/chat', route => route.fulfill({
    contentType: 'application/x-ndjson',
    body: '{"delta":"Incomplete"}\n{"error":"Generation interrupted"}\n',
  }))
  await page.goto('/#settings')
  await page.getByRole('switch', { name: 'Stream replies' }).click()
  await page.getByRole('button', { name: 'Back to chat' }).click()
  const field = page.getByRole('textbox')
  await field.fill('Keep my draft')
  await page.getByLabel('Send message').click()
  await expect(page.getByRole('alert')).toContainText('Generation interrupted')
  await expect(field).toHaveValue('Keep my draft')
  await expect(page.getByRole('article')).toHaveCount(0)
})

test('motion toggle freezes both cores without hiding them', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/#settings')
  const animation = page.getByRole('switch', { name: 'Animate the core' })
  await animation.click()
  const checkStill = async (selector: string) => {
    const frame = () => page.locator(selector).evaluate((el: HTMLCanvasElement) => el.toDataURL())
    await expect.poll(async () => (await frame()).length).toBeGreaterThan(1000)
    const first = await frame()
    await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 150)))
    expect((await frame()) === first).toBe(true)
  }
  await page.locator('.settings-page').evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)))
  await checkStill('.greeting-preview canvas')
  await page.getByRole('button', { name: 'Back to chat' }).click()
  await expect(page.locator('.settings-page')).toBeHidden()
  await checkStill('.intro canvas')
  await page.getByRole('button', { name: 'Settings' }).click()
  const preview = page.locator('.greeting-preview canvas')
  const still = await preview.evaluate((el: HTMLCanvasElement) => el.toDataURL())
  await expect(animation).not.toBeChecked()
  await animation.click()
  await expect.poll(() => preview.evaluate((el: HTMLCanvasElement, previous) =>
    el.toDataURL() !== previous, still)).toBe(true)
})
