import {
  configureApiClient,
  listConsoleIamRolesQueryOptions,
  listConsoleIamUsersQueryOptions,
} from '@nerv-iip/api-client'
import { PiniaColada, useQuery } from '@pinia/colada'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { expect, it } from 'vitest'
import { defineComponent } from 'vue'
import { useIamUsers } from './useIamAdmin'

it('refreshes every active user-list key after enabling a user and leaves the roles cache fresh', async () => {
  const requests: URL[] = []
  configureApiClient({
    baseUrl: 'https://gateway.example',
    fetch: async (input) => {
      requests.push(new URL((input as Request).url))
      return Response.json({ success: true, data: { items: [], totalCount: 0 } })
    },
  })
  let users!: ReturnType<typeof useIamUsers>
  const wrapper = mount(
    defineComponent({
      setup() {
        users = useIamUsers()
        const secondPage = listConsoleIamUsersQueryOptions({
          query: { pageIndex: 2, pageSize: 20 },
        })
        useQuery({ ...secondPage, key: [...secondPage.key, 'directory'] })
        useQuery(listConsoleIamRolesQueryOptions({ query: { pageIndex: 1, pageSize: 20 } }))
        return () => null
      },
    }),
    { global: { plugins: [createPinia(), PiniaColada] } },
  )
  try {
    await flushPromises()
    const listPages = () =>
      requests
        .filter((url) => url.pathname.endsWith('/users'))
        .map((url) => url.searchParams.get('pageIndex'))
        .sort()
    expect(listPages()).toEqual(['1', '2'])
    await users.enableUser({ path: { userId: 'test-user' } })
    await flushPromises()
    expect(listPages()).toEqual(['1', '1', '2', '2'])
    expect(requests.filter((url) => url.pathname.endsWith('/roles'))).toHaveLength(1)
  } finally {
    wrapper.unmount()
    configureApiClient()
  }
})
