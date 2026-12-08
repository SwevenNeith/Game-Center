<script setup>
defineProps({
  label: { type: String, default: 'Chargement…' },
  compact: { type: Boolean, default: false },
})
</script>

<template>
  <div class="loading" :class="{ 'loading--compact': compact }" role="status">
    <span class="spinner" aria-hidden="true"></span>
    <span>{{ label }}</span>
  </div>
</template>

<style scoped>
.loading {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  margin: 0.35rem 0 0;
  color: var(--text-soft);
  font-size: 0.92rem;
  font-weight: 700;
}

.loading--compact {
  margin-top: 0.2rem;
  font-size: 0.75rem;
  font-weight: 650;
}

.spinner {
  width: 18px;
  height: 18px;
  flex: none;
  border: 2px solid color-mix(in srgb, var(--teal) 28%, var(--surface-muted));
  border-top-color: var(--teal);
  border-radius: 50%;
  animation: spin 0.7s linear infinite;
}

.loading--compact .spinner {
  width: 14px;
  height: 14px;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
