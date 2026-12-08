<script setup lang="ts">
import { computed } from 'vue';
import { attachmentSections, labelOf, policyClassifications, policyStatuses, policyTypes } from '../data/policies';
import { policyBadgeClass } from '../lib/policyBadges';
import { formatDate, formatVersionLine } from '../lib/dates';
import type { PolicyCard } from '../lib/policyFilter';
import { cardClass, statusDotClass, textActionLinkClass } from '../lib/capClasses';

const props = defineProps<{ policy: PolicyCard }>();

const policyHref = computed(() => `/politicas/${props.policy.slug}`);

const sections = computed(() =>
  attachmentSections.map((section) => {
    const labels = props.policy.materials[section.id];
    return {
      ...section,
      total: labels.length,
      href: labels.length > 0 ? `${policyHref.value}?seccion=${section.slug}` : undefined,
      detail: labels.length > 0 ? labels.join(' · ') : `Aún no hay ${section.label.toLowerCase()}`,
    };
  }),
);

const sectionBoxClass =
  'block rounded-cap-control border border-transparent bg-cap-card-2 p-3 text-left transition-colors duration-cap-fast ease-cap';
</script>

<template>
  <article :class="[cardClass, 'flex flex-col gap-4']">
    <h3 class="font-display text-lg font-semibold text-gray-900 dark:text-gray-100">{{ props.policy.title }}</h3>
    <div class="flex flex-wrap items-center gap-1.5">
      <span :class="policyBadgeClass(props.policy.type)">{{ labelOf(policyTypes, props.policy.type) }}</span>
      <span :class="policyBadgeClass(props.policy.status)"><span :class="statusDotClass" />{{ labelOf(policyStatuses, props.policy.status) }}</span>
      <span :class="policyBadgeClass(props.policy.classification)">{{ labelOf(policyClassifications, props.policy.classification) }}</span>
      <span class="text-xs text-cap-text-soft tabular-nums">{{ formatVersionLine(props.policy.version, props.policy.effectiveDate) }}</span>
    </div>

    <ul class="grid grid-cols-1 gap-3 sm:grid-cols-3">
      <li v-for="section in sections" :key="section.id">
        <component
          :is="section.href ? 'a' : 'div'"
          :href="section.href"
          :class="[sectionBoxClass, section.href ? 'hover:border-cap-brand dark:hover:border-cap-brand-soft' : '']"
        >
          <span class="flex items-center gap-2 font-display text-sm font-semibold text-gray-900 dark:text-gray-100">
            <i class="mdi text-xl leading-none text-cap-brand dark:text-cap-brand-soft" :class="`mdi-${section.icon}`" aria-hidden="true" />
            {{ section.label }}
            <span class="ml-auto font-display text-lg tabular-nums text-cap-brand dark:text-cap-brand-soft">{{ section.total }}</span>
          </span>
          <span class="mt-2 line-clamp-2 block text-xs text-cap-text-soft">{{ section.detail }}</span>
        </component>
      </li>
    </ul>

    <div class="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-cap-divider pt-4">
      <a :href="policyHref" :class="textActionLinkClass">
        Ver política<span class="sr-only">: {{ props.policy.title }}</span><i class="mdi mdi-arrow-right ml-1 text-base leading-none" aria-hidden="true" />
      </a>
      <span class="text-xs text-cap-text-soft tabular-nums">Actualizada {{ formatDate(props.policy.updatedAt) }}</span>
    </div>
  </article>
</template>
