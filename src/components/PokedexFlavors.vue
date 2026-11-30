<script setup>
import { computed, ref, watch } from 'vue'

const props = defineProps({
  flavors: { type: Array, default: () => [] },
  compact: { type: Boolean, default: false },
})

const index = ref(0)

const total = computed(() => props.flavors.length)
const current = computed(() => props.flavors[index.value] || null)
const positionLabel = computed(() =>
  total.value ? `Description ${index.value + 1} sur ${total.value}` : 'Descriptions du Pokédex',
)

watch(
  () => props.flavors,
  () => {
    index.value = 0
  },
)

function goTo(nextIndex) {
  if (!total.value) return
  index.value = Math.max(0, Math.min(total.value - 1, nextIndex))
}

function onKeydown(event) {
  if (event.key === 'ArrowRight') {
    event.preventDefault()
    goTo(index.value + 1)
  } else if (event.key === 'ArrowLeft') {
    event.preventDefault()
    goTo(index.value - 1)
  }
}
</script>

<template>
  <div
    v-if="current"
    class="flavor-page"
    :class="{ 'flavor-page--compact': compact }"
    tabindex="0"
    role="group"
    :aria-label="positionLabel"
    @keydown="onKeydown"
  >
    <div v-if="total > 1" class="flavor-page__nav">
      <button type="button" :disabled="index === 0" aria-label="Description précédente" @click="goTo(index - 1)">
        ‹
      </button>
      <span class="flavor-page__count" aria-live="polite">{{ index + 1 }} / {{ total }}</span>
      <button
        type="button"
        :disabled="index >= total - 1"
        aria-label="Description suivante"
        @click="goTo(index + 1)"
      >
        ›
      </button>
    </div>

    <article class="flavor-card">
      <p class="flavor-card__text">{{ current.text }}</p>
      <p v-if="current.versions?.length" class="flavor-card__versions">{{ current.versions.join(' · ') }}</p>
    </article>
  </div>
</template>

<style scoped>
.flavor-page {
  min-width: 0;
  width: 100%;
}

.flavor-page:focus-visible {
  outline: 2px solid var(--teal);
  outline-offset: 3px;
  border-radius: 16px;
}

.flavor-page__nav {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 0.35rem;
  margin-bottom: 0.45rem;
}

.flavor-page__nav button {
  width: 44px;
  height: 36px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--surface);
  color: var(--ink);
  font-size: 1.35rem;
  line-height: 1;
}

.flavor-page__nav button:disabled {
  opacity: 0.38;
  cursor: default;
}

.flavor-page__nav button:focus-visible {
  outline: 2px solid var(--teal);
  outline-offset: 2px;
}

.flavor-page__count {
  min-width: 4.5rem;
  text-align: center;
  font-size: 0.78rem;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  color: var(--text-soft);
}

.flavor-card {
  background: var(--surface-muted);
  border-radius: 14px;
  padding: 0.75rem 0.85rem;
  box-shadow: inset 0 0 0 2px var(--teal);
}

.flavor-card__text,
.flavor-card__versions {
  margin: 0;
  overflow-wrap: anywhere;
}

.flavor-card__text {
  max-width: 68ch;
}

.flavor-card__versions {
  margin-top: 0.4rem;
  font-size: 0.75rem;
  color: var(--text-soft);
}

.flavor-page--compact .flavor-card {
  padding: 0.55rem 0.65rem;
}

.flavor-page--compact .flavor-card__text {
  font-size: 0.78rem;
  color: var(--text-soft);
}

.flavor-page--compact .flavor-card__versions {
  font-size: 0.68rem;
}
</style>
