<script setup lang="ts">
import MesViewNavigation from '@/components/mes/MesViewNavigation.vue'
import NotificationInbox from '@/components/notifications/NotificationInbox.vue'
import { AppShellT } from '@nerv-iip/app-shell'
import {
  NvDialog,
  NvDialogContent,
  NvDialogHeader,
  NvDialogTitle,
  NvDialogDescription,
  NvInput,
  NvDropdownMenuItem,
  NvThemePicker,
  NvThemeToggle,
} from '@nerv-iip/ui'
import { KeyRoundIcon } from '@lucide/vue'
import { storeToRefs } from 'pinia'
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useBusinessContextStore } from '@/stores/businessContext'
import {
  BUSINESS_DOMAINS,
  mesViewsForPath,
  resolveBusinessEntry,
  resolveDomainId,
  sideNavForDomain,
} from '@/navigation'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const businessContext = useBusinessContextStore()
const { principal } = storeToRefs(auth)

const permissionCodes = computed(() =>
  principal.value ? (principal.value.permissionCodes ?? []) : undefined,
)

const currentDomainId = computed(() => resolveDomainId(route.path))

const roleIds = computed(() => principal.value?.roleIds)
const topDomains = computed(() =>
  BUSINESS_DOMAINS.flatMap((domain) => {
    const path = resolveBusinessEntry(roleIds.value, permissionCodes.value, domain.id)
    return path ? [{ ...domain, to: { path } }] : []
  }),
)

const sideNav = computed(() =>
  sideNavForDomain(currentDomainId.value, permissionCodes.value, roleIds.value),
)
const currentPagePath = computed(() => route.matched?.at(-1)?.path ?? route.path)
const mesViews = computed(() => mesViewsForPath(currentPagePath.value, permissionCodes.value))

const shellUser = computed(() => {
  const p = principal.value
  if (!p) return undefined
  return { name: p.loginName ?? p.principalId ?? '已登录用户', email: p.email }
})

const hasSelectedBusinessContext = computed(
  () =>
    businessContext.organizationId.trim().length > 0 &&
    businessContext.environmentId.trim().length > 0,
)
const showBusinessContextEmptyState = computed(
  () => Boolean(principal.value) && !hasSelectedBusinessContext.value,
)

watch(
  principal,
  (value) => {
    businessContext.patchContext({
      organizationId: value?.organizationId ?? '',
      environmentId: value?.environmentId ?? '',
    })
  },
  { immediate: true },
)

async function signOut() {
  await auth.logout()
  await router.push('/login')
}

const searchOpen = ref(false)
const keyword = ref('')
const searchResults = computed(() => {
  const term = keyword.value.trim().toLocaleLowerCase()
  return topDomains.value
    .flatMap((domain) =>
      sideNavForDomain(domain.id, permissionCodes.value, roleIds.value).flatMap((group) =>
        group.items.map((item) => ({ ...item, domain: domain.title })),
      ),
    )
    .filter((item) => `${item.domain} ${item.title}`.toLocaleLowerCase().includes(term))
})

async function openFirstMatch(event: KeyboardEvent) {
  const item = searchResults.value[0]
  if (event.isComposing || !item) return
  searchOpen.value = false
  await router.push(item.to)
}

function openSearch() {
  keyword.value = ''
  searchOpen.value = true
}
</script>

<template>
  <AppShellT
    title="Nerv-IIP 业务控制台"
    :top-domains="topDomains"
    :current-domain-id="currentDomainId"
    :side-nav="sideNav"
    :user="shellUser"
    sign-out-label="退出登录"
    @sign-out="signOut"
    search-label="搜索业务菜单"
    @open-search="openSearch"
  >
    <template #header-actions>
      <NotificationInbox
        v-if="
          hasSelectedBusinessContext &&
          principal?.permissionCodes?.includes('notifications.messages.read')
        "
      />
      <NvThemePicker />
      <NvThemeToggle />
    </template>
    <template #user-menu-items>
      <NvDropdownMenuItem @select="router.push('/change-password')">
        <KeyRoundIcon class="size-4" aria-hidden="true" />
        修改密码
      </NvDropdownMenuItem>
    </template>
    <section
      v-if="showBusinessContextEmptyState"
      class="mx-4 mt-4 rounded-md border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-foreground"
      role="status"
    >
      <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p class="font-medium">账号尚未分配组织</p>
          <p class="text-muted-foreground">
            请联系管理员为当前账号分配组织，或退出后换用已分配组织的账号登录。
          </p>
        </div>
        <button
          class="inline-flex h-9 items-center justify-center rounded-md border border-border bg-background px-3 text-sm font-medium text-foreground hover:bg-muted"
          type="button"
          @click="signOut"
        >
          重新登录
        </button>
      </div>
    </section>
    <MesViewNavigation
      v-if="mesViews.length > 1"
      :views="mesViews"
      :current-page-path="currentPagePath"
    />
    <NvDialog v-model:open="searchOpen">
      <NvDialogContent>
        <NvDialogHeader>
          <NvDialogTitle>搜索业务菜单</NvDialogTitle>
          <NvDialogDescription class="sr-only">按页面或业务域名称查找入口。</NvDialogDescription>
        </NvDialogHeader>
        <NvInput
          v-model="keyword"
          @keydown.enter.prevent="openFirstMatch"
          aria-label="页面或业务域名称"
          placeholder="输入页面或业务域名称"
        />
        <nav aria-label="匹配的页面" class="max-h-[50vh] overflow-y-auto">
          <RouterLink
            v-for="item in searchResults"
            :key="item.domain + item.title"
            :to="item.to"
            class="flex justify-between gap-3 rounded px-3 py-2 text-sm hover:bg-accent focus-visible:bg-accent"
            @click="searchOpen = false"
            >{{ item.title }}<span class="text-muted-foreground">{{ item.domain }}</span>
          </RouterLink>
          <p v-if="!searchResults.length" class="px-3 py-4 text-sm text-muted-foreground">
            没有匹配的页面
          </p>
        </nav>
      </NvDialogContent>
    </NvDialog>
    <slot />
  </AppShellT>
</template>
