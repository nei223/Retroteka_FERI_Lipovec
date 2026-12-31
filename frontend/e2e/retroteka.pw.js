import { expect, test } from '@playwright/test'

let accountSequence = 0

async function register(page) {
  accountSequence += 1
  const username = `e2e${Date.now()}${accountSequence}`
  await page.goto('/register')
  await page.getByLabel('Username', { exact: true }).last().fill(username)
  await page.getByLabel('Email', { exact: true }).fill(`${username}@example.test`)
  await page.getByLabel('Password', { exact: true }).last().fill('RetrotekaTest123!')
  await page.getByLabel('Confirm password').fill('RetrotekaTest123!')
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page).toHaveURL(/\/collections$/)
  return username
}

async function createCollection(page, name, visibility = 'Private') {
  await page.getByRole('button', { name: '+ New collection' }).first().click()
  await page.getByLabel('Name', { exact: true }).fill(name)
  await page.getByLabel(visibility, { exact: true }).check()
  await page.getByRole('button', { name: 'Create collection' }).click()
  await page.getByRole('link', { name: new RegExp(name) }).click()
  await expect(page.getByRole('heading', { name })).toBeVisible()
}

async function addSeedGameToWishlist(page) {
  await page.goto('/')
  await page.getByLabel('Game title').fill('E2E Retroteka Fixture')
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await page.getByText('E2E Retroteka Fixture', { exact: true }).waitFor()
  await page.getByRole('button', { name: /Wishlist/ }).first().click()
  await page.getByRole('dialog').getByRole('button', { name: 'Add to wishlist' }).click()
}

test('registers, creates a collection, and keeps it after reload', async ({ page }) => {
  await register(page)
  await createCollection(page, 'E2E Shelf')
  await page.reload()
  await expect(page.getByRole('heading', { name: 'E2E Shelf' })).toBeVisible()
})

test('adds a searched game to the wishlist and sees it after reload', async ({ page }) => {
  await register(page)
  await addSeedGameToWishlist(page)
  await page.goto('/wishlist')
  await expect(page.getByText('E2E Retroteka Fixture', { exact: true })).toBeVisible()
  await page.reload()
  await expect(page.getByText('E2E Retroteka Fixture', { exact: true })).toBeVisible()
})

test('adds a wishlist game to a collection and removes it from the wishlist', async ({ page }) => {
  await register(page)
  await createCollection(page, 'Purchase Shelf')
  await addSeedGameToWishlist(page)
  await page.goto('/')
  await page.getByLabel('Game title').fill('E2E Retroteka Fixture')
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await page.getByText('E2E Retroteka Fixture', { exact: true }).waitFor()
  await page.getByRole('button', { name: /Add to collection/ }).first().click()
  await page.getByLabel('PAL', { exact: true }).check()
  await page.getByText('Complete in box', { exact: true }).click()
  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('dialog').getByRole('button', { name: 'Add to collection' }).click()
  await page.goto('/collections')
  await page.getByRole('link', { name: /Purchase Shelf/ }).click()
  await expect(page.getByRole('link', { name: 'E2E Retroteka Fixture', exact: true }).first()).toBeVisible()
})

test('publishes a collection and opens it from the public collections list', async ({ page }) => {
  const username = await register(page)
  const collectionName = `E2E Public Shelf ${username}`
  await createCollection(page, collectionName, 'Public')
  await page.getByRole('button', { name: 'Log out' }).click()
  await page.goto('/public')
  await page.getByRole('link', { name: new RegExp(collectionName) }).click()
  await expect(page.getByRole('heading', { name: collectionName })).toBeVisible()
})

test('exports a collection to CSV and imports a valid row', async ({ page }) => {
  await register(page)
  await createCollection(page, 'E2E CSV Shelf')
  const downloadWait = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export CSV' }).click()
  const download = await downloadWait
  expect(download.suggestedFilename()).toMatch(/e2e-csv-shelf\.csv$/)
  await page.getByRole('button', { name: 'Import CSV' }).click()
  await expect(page.getByRole('heading', { name: 'Import CSV to E2E CSV Shelf' })).toBeVisible()
  const platformsResponse = await page.request.get('http://localhost:8000/api/games/platforms/')
  const platform = (await platformsResponse.json())[0]
  const csv = `title,platform,region,condition,purchase_price,notes\nE2E Retroteka Fixture,${platform.name},pal,cib,12.00,CSV imported\n`
  await page.getByLabel('CSV file (UTF-8, max 2 MB)').setInputFiles({
    name: 'e2e-import.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(csv),
  })
  await page.getByRole('button', { name: 'Preview' }).click()
  await expect(page.getByText('Matched: E2E Retroteka Fixture')).toBeVisible()
  await page.getByRole('button', { name: 'Import selected rows' }).click()
  await expect(page.getByRole('status')).toContainText('1 imported, 0 skipped')
})
