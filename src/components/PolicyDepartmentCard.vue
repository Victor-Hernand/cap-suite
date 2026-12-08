<script setup lang="ts">
import { computed } from 'vue';
import { policyBadgeClass } from '../lib/policyBadges';
import { countPoliciesByStatus, type PolicyDepartmentGroup } from '../lib/policyFilter';
import { brandTileClass, cardClass, liftOnHoverClass, statusDotClass, textActionLinkClass } from '../lib/capClasses';

/** href ausente: el departamento ya no está en el catálogo y no tiene vista propia. */
const props = defineProps<{ group: PolicyDepartmentGroup; href?: string }>();

const statusCounts = computed(() => countPoliciesByStatus(props.group.policies));
const total = computed(() => props.group.policies.length);
</script>

<template>
  <component
    :is="props.href ? 'a' : 'div'"
    :href="props.href"
    :class="[cardClass, 'flex min-h-52 flex-col gap-3', props.href ? liftOnHoverClass : '']"
  >
    <div class="flex items-start justify-between gap-3">
      <span :class="brandTileClass" aria-hidden="true"><i class="mdi mdi-folder-outline text-xl leading-none" /></span>
      <span class="text-right text-xs text-cap-text-soft">
        <span class="block font-display text-3xl font-semibold tabular-nums text-cap-brand dark:text-cap-brand-soft">{{ total }}</span>
        {{ total === 1 ? 'política' : 'políticas' }}
      </span>
    </div>
    <h3 class="font-display text-base font-semibold text-gray-900 dark:text-gray-100">{{ props.group.department }}</h3>
    <span class="mt-auto flex flex-wrap gap-1.5">
      <span v-for="count in statusCounts" :key="count.status" :class="policyBadgeClass(count.status)">
        <span :class="statusDotClass" />{{ count.label }}
      </span>
    </span>
    <span v-if="props.href" :class="textActionLinkClass">Ver políticas<i class="mdi mdi-arrow-right ml-1 text-base leading-none" aria-hidden="true" /></span>
  </component>
</template>
