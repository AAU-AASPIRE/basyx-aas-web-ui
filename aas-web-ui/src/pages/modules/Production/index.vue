<template>
  <div class="production d-flex">
    <nav aria-label="Production sections" class="sidebar flex-shrink-0">
      <v-list density="compact" nav>
        <template v-for="group in groups" :key="group.id">
          <v-list-subheader>{{ group.title }}</v-list-subheader>

          <v-list-item
            v-for="item in sections.filter(section => section.group === group.id)"
            :key="item.path"
            :active="isActive(item)"
            color="primary"
            :prepend-icon="item.icon"
            rounded="lg"
            :title="item.title"
            :to="{ path: `${BASE}/${item.path}`, query: route.query }"
          />
        </template>
      </v-list>
    </nav>

    <main class="content flex-grow-1">
      <router-view />
    </main>
  </div>
</template>

<script setup lang="ts">
  import type { Section } from './sections'
  import { useRoute, useRouter } from 'vue-router'
  import { BASE, groups, sections } from './sections'

  defineOptions({
    inheritAttrs: false,
    moduleTitle: 'Production',
    isDesktopModule: true,
    isOnlyVisibleWithSelectedAas: false,
    preserveRouteQuery: true,
  })

  const route = useRoute()
  const router = useRouter()

  // The module's own path shows the live view.
  watch(() => route.path, path => {
    if (path.replace(/\/+$/, '') === BASE) void router.replace({ path: `${BASE}/live`, query: route.query })
  }, { immediate: true })

  function isActive (item: Section): boolean {
    return route.path === `${BASE}/${item.path}` || route.path.startsWith(`${BASE}/${item.path}/`)
  }
</script>

<style scoped>
.production { min-height: 100%; }
.sidebar { width: 232px; border-right: 1px solid rgba(var(--v-border-color), var(--v-border-opacity)); }
.sidebar > .v-list { position: sticky; top: 0; max-height: calc(100vh - 100px); overflow-y: auto; }
.content { min-width: 0; }
</style>
