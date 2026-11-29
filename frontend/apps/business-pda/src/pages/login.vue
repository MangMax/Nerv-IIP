<script setup lang="ts">
import { NvMobileButton } from '@nerv-iip/ui-mobile'
import { useAuthStore } from '@/stores/auth'
import { sanitizeRedirectPath } from '@nerv-iip/business-core'
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'

definePage({
  meta: {
    guestOnly: true,
    title: '登录',
  },
})

const auth = useAuthStore()
const router = useRouter()
const route = useRoute()

const loginName = ref('')
const password = ref('')
const error = ref('')
const submitting = ref(false)
const logoutNotice = computed(() => {
  if (route.query.logout === 'failed') {
    return '网络不可用，当前设备已退出，但服务器会话撤销失败。'
  }
  if (route.query.logout === 'timed-out') {
    return '服务器会话撤销超时，当前设备已安全退出。'
  }
  return ''
})

async function onSubmit() {
  if (submitting.value) return
  error.value = ''
  submitting.value = true
  try {
    await auth.login(loginName.value, password.value)
    const redirect = sanitizeRedirectPath(route.query.redirect)
    await router.push(redirect)
  } catch (e) {
    error.value = e instanceof Error ? e.message : '登录失败'
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <div
    class="pt-safe pb-safe flex min-h-dvh flex-col justify-center bg-background pl-[max(1.5rem,env(safe-area-inset-left))] pr-[max(1.5rem,env(safe-area-inset-right))]"
  >
    <div class="mb-8">
      <h1 class="text-2xl font-semibold text-foreground">Nerv-IIP 手持作业台</h1>
    </div>

    <p
      v-if="logoutNotice"
      class="mb-4 rounded-lg border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-foreground"
      role="status"
    >
      {{ logoutNotice }}
    </p>

    <form class="space-y-4" @submit.prevent="onSubmit">
      <label class="block space-y-1.5">
        <span class="text-sm font-medium text-foreground">账号</span>
        <input
          name="loginName"
          v-model="loginName"
          autocomplete="username"
          autocapitalize="off"
          spellcheck="false"
          class="min-h-touch w-full rounded-lg border border-border bg-card px-4 text-base text-foreground outline-none focus:border-brand"
        />
      </label>
      <label class="block space-y-1.5">
        <span class="text-sm font-medium text-foreground">密码</span>
        <input
          name="password"
          v-model="password"
          type="password"
          autocomplete="current-password"
          class="min-h-touch w-full rounded-lg border border-border bg-card px-4 text-base text-foreground outline-none focus:border-brand"
        />
      </label>

      <p v-if="error" role="alert" class="text-sm text-destructive">{{ error }}</p>

      <NvMobileButton type="submit" variant="primary" size="lg" block :disabled="submitting">
        {{ submitting ? '登录中…' : '登录' }}
      </NvMobileButton>
    </form>
  </div>
</template>
