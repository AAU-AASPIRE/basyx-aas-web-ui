<template>
  <img
    v-if="picture"
    alt=""
    class="line-picture"
    :height="size"
    :src="picture"
    :width="size"
  >
</template>

<script setup lang="ts">
  import { linePicture } from '@/utils/LinePictures'

  /** The picture of a thing on the line, by its name; nothing for a name without one. */
  const props = withDefaults(defineProps<{ name?: string, size?: number }>(), { name: '', size: 40 })

  const picture = computed(() => linePicture(props.name))
</script>

<style scoped>
.line-picture { display: block; flex: none; object-fit: contain; }
</style>
