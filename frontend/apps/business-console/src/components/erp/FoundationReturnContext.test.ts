import { mount } from '@vue/test-utils'
import { expect, it } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import FoundationReturnContext from './FoundationReturnContext.vue'
it('维护后返回完整原范围', async () => {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/finance', component: FoundationReturnContext },
      { path: '/mes/foundation', component: { template: '<div />' } },
    ],
  })
  await router.push({
    path: '/finance',
    query: {
      fromFoundation: '1',
      foundationSiteCode: 'SITE-A',
      foundationLineCode: 'LINE-A',
      foundationWorkCenterCode: 'WC-A',
      foundationSkuId: 'SKU-A',
      foundationProductionVersionId: 'PV-A',
    },
  })
  const wrapper = mount(FoundationReturnContext, { global: { plugins: [router] } })
  const url = new URL(wrapper.get('a').attributes('href')!, 'http://localhost')
  expect(url.pathname).toBe('/mes/foundation')
  expect(Object.fromEntries(url.searchParams)).toEqual({
    siteCode: 'SITE-A',
    lineCode: 'LINE-A',
    workCenterCode: 'WC-A',
    skuId: 'SKU-A',
    productionVersionId: 'PV-A',
  })
})
