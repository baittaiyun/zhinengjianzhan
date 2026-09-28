<script setup lang="ts">
import logoUrl from '@/assets/brand/logo.png'

withDefaults(
  defineProps<{
    size?: number
  }>(),
  { size: 48 }
)
</script>

<template>
  <img
    :src="logoUrl"
    :width="size"
    :height="size"
    class="brand-mark"
    alt=""
    draggable="false"
  />
</template>

<style scoped>
.brand-mark {
  display: block;
  object-fit: contain;
}
</style>
