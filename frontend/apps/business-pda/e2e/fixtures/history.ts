import type { Page } from '@playwright/test'

/** 加入一个同页扫码深链，通过浏览器前进触发正在运行的路由器，再保留前后历史以核对回读。 */
export async function openSamePageLink(page: Page, url: string) {
  await page.evaluate((target) => history.pushState(history.state, '', target), url)
  await page.goBack()
  await page.goForward()
}
