<script setup lang="ts">
import { computed, ref } from 'vue';
import CapSegmented from '../design/vue/CapSegmented.vue';
import type { Department } from '../data/departments';
import { policyCountLabel, policyClassifications, policyTypes, visiblePolicyStatuses } from '../data/policies';
import EmptyState from './EmptyState.vue';
import PolicyDepartmentCard from './PolicyDepartmentCard.vue';
import PolicyOverviewCard from './PolicyOverviewCard.vue';
import { fieldLabelClass, fieldSelectClass, sectionTitleClass } from '../lib/capClasses';
import {
  EMPTY_FILTERS,
  filterPolicies,
  filtersToQuery,
  groupPoliciesByDepartment,
  type PolicyCard,
  type PolicyDepartmentGroup,
  type PolicyFilters,
} from '../lib/policyFilter';

const props = withDefaults(
  defineProps<{ policies?: PolicyCard[]; departments?: Department[]; initialFilters?: PolicyFilters }>(),
  {
    policies: () => [],
    departments: () => [],
    initialFilters: () => ({ ...EMPTY_FILTERS }),
  },
);

// El departamento elegido cambia de vista con un enlace: dentro de una vista queda fijo.
const selectedDepartment = props.initialFilters.department;

const filters = ref<PolicyFilters>({ ...props.initialFilters });
const visiblePolicies = computed(() => filterPolicies(props.policies, filters.value));
const departmentGroups = computed(() => groupPoliciesByDepartment(visiblePolicies.value, props.departments));

const statusItems = computed(() =>
  [{ id: '', label: 'Actuales' }, ...visiblePolicyStatuses].map((status) => ({
    label: status.label,
    value: status.id,
    count: filterPolicies(props.policies, { ...filters.value, status: status.id }).length,
  })),
);

const selectFilters = [
  { key: 'type' as const, label: 'Tipo', emptyLabel: 'Todos', options: policyTypes },
  { key: 'classification' as const, label: 'Clasificación', emptyLabel: 'Todas', options: policyClassifications },
];

type SelectFilterKey = (typeof selectFilters)[number]['key'];

const departmentSummary = computed(() => {
  const totalDepartments = departmentGroups.value.length;
  const departmentWord = totalDepartments === 1 ? 'departamento' : 'departamentos';
  return `${totalDepartments} ${departmentWord} con políticas · ${policyCountLabel(visiblePolicies.value.length)} en total`;
});

function departmentHref(group: PolicyDepartmentGroup): string | undefined {
  if (!group.slug) return undefined;
  return `/politicas?${filtersToQuery({ ...filters.value, department: group.department }, props.departments)}`;
}

function applyFilters(next: PolicyFilters) {
  filters.value = next;
  const query = filtersToQuery(next, props.departments);
  history.replaceState(history.state, '', query ? `?${query}` : window.location.pathname);
}

function clearFilters() {
  applyFilters({ ...EMPTY_FILTERS, department: selectedDepartment });
}

function updateStatus(status: string) {
  applyFilters({ ...filters.value, status });
}

function updateSelectFilter(key: SelectFilterKey, event: Event) {
  applyFilters({ ...filters.value, [key]: (event.target as HTMLSelectElement).value });
}
</script>

<template>
  <EmptyState
    v-if="props.policies.length === 0"
    icon="file-document-outline"
    title="Aún no hay políticas publicadas"
    :detail="selectedDepartment
      ? 'Cuando este departamento publique su primera política, aparecerá aquí.'
      : 'Cuando se publique la primera, aparecerá aquí agrupada por departamento.'"
  />

  <template v-else>
    <form class="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between" role="search" aria-label="Filtrar políticas" @submit.prevent>
      <CapSegmented
        class="self-start lg:self-auto"
        :model-value="filters.status"
        label="Filtrar por estado"
        :items="statusItems"
        @update:model-value="updateStatus"
      />
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:w-[28rem]">
        <div v-for="filter in selectFilters" :key="filter.key">
          <label :for="`policy-filter-${filter.key}`" :class="fieldLabelClass">{{ filter.label }}</label>
          <select
            :id="`policy-filter-${filter.key}`"
            :value="filters[filter.key]"
            :class="fieldSelectClass"
            @change="updateSelectFilter(filter.key, $event)"
          >
            <option value="">{{ filter.emptyLabel }}</option>
            <option v-for="option in filter.options" :key="option.id" :value="option.id">{{ option.label }}</option>
          </select>
        </div>
      </div>
    </form>

    <EmptyState
      v-if="visiblePolicies.length === 0"
      filtered
      icon="filter-off-outline"
      title="Ninguna política coincide con los filtros"
      detail="Prueba con otro estado, tipo o clasificación."
    >
      <button type="button" class="cap-button cap-button--secondary" @click="clearFilters">Limpiar filtros</button>
    </EmptyState>

    <section v-else-if="selectedDepartment" aria-label="Políticas del departamento" class="flex flex-col gap-4">
      <p class="text-sm text-cap-text-soft tabular-nums" aria-live="polite">
        {{ policyCountLabel(visiblePolicies.length) }} · cada una reúne sus documentos, infografías y videos
      </p>
      <div class="cap-stagger grid grid-cols-1 gap-6 xl:grid-cols-2">
        <PolicyOverviewCard v-for="policy in visiblePolicies" :key="policy.slug" :policy="policy" />
      </div>
    </section>

    <section v-else aria-labelledby="policy-departments-title" class="flex flex-col gap-4">
      <div>
        <h2 id="policy-departments-title" :class="sectionTitleClass">Departamentos</h2>
        <p class="mt-1 text-sm text-cap-text-soft tabular-nums" aria-live="polite">{{ departmentSummary }}</p>
      </div>
      <div class="cap-stagger grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
        <PolicyDepartmentCard
          v-for="group in departmentGroups"
          :key="group.department"
          :group="group"
          :href="departmentHref(group)"
        />
      </div>
    </section>
  </template>
</template>
