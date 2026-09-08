import { test, expect } from '@playwright/test';

test('a beginner can edit, reopen, learn, import media, exchange a prompt, and export a film kit', async ({ page, request }) => {
  test.setTimeout(180000);
  const pageErrors: string[] = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  page.on('dialog', dialog => dialog.accept());
  // The fixture server supplies offline account status; all HTTP requests are real.
  await page.goto('/');
  const initialProjects=await (await request.get('/api/projects')).json();
  const sample=initialProjects.find((item:{title:string})=>item.title==='The last garden on Mars');
  await page.getByLabel('Current project').selectOption(sample.id);
  await expect(page.getByRole('heading', { name: 'The last garden on Mars', exact: true })).toBeVisible();
  await expect(page.locator('.scene-card')).toHaveCount(10);
  await expect(page.locator('.scene-image').first()).toBeVisible();
  await page.screenshot({ path: 'test-results/storyboard-desktop.png', fullPage: true });

  await page.getByRole('button', { name: 'New project', exact: true }).click();
  const creation = page.getByRole('dialog');
  await creation.getByLabel('Project title', { exact: true }).fill('Browser test film');
  await creation.getByRole('checkbox').check();
  await creation.getByRole('button', { name: 'Create project', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Browser test film', exact: true })).toBeVisible();
  await expect(page.locator('.scene-card')).toHaveCount(10);

  await page.getByLabel('Scene title', { exact: true }).fill('Arrival in the red desert');
  await page.getByLabel('Scene duration in seconds').fill('7.5');
  await page.getByRole('button', { name: 'Move Arrival in the red desert later', exact: true }).click();
  await page.getByRole('button', { name: 'Save project', exact: true }).click();
  await expect(page.getByText('All changes saved', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Edit scene 2: Arrival in the red desert', exact: true })).toBeVisible();
  const projectId = await page.getByLabel('Current project').inputValue();
  let project = await (await request.get(`/api/projects/${projectId}`)).json();
  expect(project.scenes[1].duration).toBe(7.5);

  await page.getByRole('button', { name: /^Learn by doing/ }).click();
  await expect(page.getByRole('heading', { name: 'Learn it. Make it yours.', exact: true })).toBeVisible();
  await page.getByLabel('How did your practice go?').selectOption('practiced');
  await page.getByRole('button', { name: 'Save project', exact: true }).click();
  await expect(page.getByText('All changes saved', { exact: true })).toBeVisible();
  project = await (await request.get(`/api/projects/${projectId}`)).json();
  expect(Object.values(project.skills)).toContain('practiced');
  expect(project.scenes.every((scene: { status: string }) => scene.status === 'planned')).toBe(true);

  await page.getByRole('button', { name: /^Asset library/ }).click();
  await page.getByRole('button', { name: 'Import asset', exact: true }).click();
  const upload = page.getByRole('dialog');
  await upload.getByLabel('Choose a file').setInputFiles({ name: 'replacement.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII=', 'base64') });
  await upload.getByLabel('Source', { exact: true }).fill('Browser verification artwork');
  await upload.getByLabel('License / permission notes', { exact: true }).fill('Test fixture');
  await upload.getByLabel('Belongs to scene', { exact: true }).selectOption(project.scenes[1].id);
  await upload.getByRole('button', { name: 'Import asset', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'replacement.png', exact: true })).toBeVisible();
  await expect(page.locator('.asset-card')).toHaveCount(11);

  await page.getByRole('button', { name: /^AI copilot/ }).click();
  await page.getByRole('button', { name: 'Copy project prompt', exact: true }).click();
  await expect(page.getByLabel('Generated project prompt')).toHaveValue(/Browser test film/);
  await expect(page.getByRole('button', { name: 'Run with Codex', exact: true })).toBeDisabled();
  await page.getByLabel('Proposed scene JSON').fill('this is not JSON');
  await page.getByRole('button', { name: 'Review proposal', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Paste a JSON object');
  await page.getByRole('button', { name: 'Dismiss error' }).click();
  project = await (await request.get(`/api/projects/${projectId}`)).json();
  await page.getByLabel('Proposed scene JSON').fill(JSON.stringify({ scenes: project.scenes.map((scene: { title: string }, index: number) => ({ ...scene, title: index === 0 ? 'A reviewed opening' : scene.title })) }));
  await page.getByRole('button', { name: 'Review proposal', exact: true }).click();
  await page.getByRole('button', { name: 'Apply reviewed proposal', exact: true }).click();
  await expect(page.getByLabel('Proposed scene JSON')).toHaveValue('');

  await page.getByRole('button', { name: 'Resolve handoff', exact: true }).click();
  await expect(page.getByText('START-HERE.md', { exact: true })).toBeVisible();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download handoff', exact: true }).first().click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toContain('resolve-kit.zip');
  await download.saveAs('test-results/browser-resolve-kit.zip');
  await expect(page.getByRole('alert')).toHaveCount(0);

  await page.getByRole('button', { name: 'Storyboard', exact: true }).click();
  await page.getByRole('button', { name: 'Edit scene 2: Arrival in the red desert', exact: true }).click();
  await page.getByRole('button', { name: 'Delete selected scene', exact: true }).click();
  await page.getByRole('button', { name: 'Save project', exact: true }).click();
  await expect(page.getByText('All changes saved', { exact: true })).toBeVisible();
  await expect(page.locator('.scene-card')).toHaveCount(9);
  project = await (await request.get(`/api/projects/${projectId}`)).json();
  expect(project.assets).toHaveLength(11);
  expect(project.assets.filter((asset: { sceneId: string }) => asset.sceneId === '')).toHaveLength(2);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await page.getByRole('button', { name: /^Learn by doing/ }).click();
  await expect(page.getByRole('heading', { name: 'Learn it. Make it yours.', exact: true })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
  expect(overflow).toBe(false);
  await page.screenshot({ path: 'test-results/learning-mobile.png', fullPage: true });
  expect(pageErrors).toEqual([]);
});
