<script setup lang="ts">
import { computed, reactive, shallowRef, watch } from 'vue';
import Dialog from 'primevue/dialog';
import Select from 'primevue/select';
import InputNumber from 'primevue/inputnumber';
import DatePicker from 'primevue/datepicker';
import ToggleSwitch from 'primevue/toggleswitch';
import Button from 'primevue/button';
import Message from 'primevue/message';
import { useToast } from 'primevue/usetoast';
import { extractErrorMessage, tournamentsApi } from '../../services/api';
import type { TournamentCategory } from '../../types';
import { formatDateISO, parseDateISO } from '../../utils/date';

const visible = defineModel<boolean>('visible', { required: true });

const { category } = defineProps<{
  category: TournamentCategory | null;
}>();

const emit = defineEmits<{
  updated: [category: TournamentCategory];
}>();

const toast = useToast();
const saving = shallowRef(false);
const errorMessage = shallowRef('');

const pointsOptions = [
  { label: '15 pontos (vai a 2)', value: 15 as const },
  { label: '18 pontos (vai a 2)', value: 18 as const },
  { label: '21 pontos (vai a 2)', value: 21 as const },
];

const form = reactive<{
  dateObj: Date | null;
  pointsToWin: 15 | 18 | 21;
  setsToWin: number;
  registrationOpen: boolean;
}>({
  dateObj: null,
  pointsToWin: 18,
  setsToWin: 1,
  registrationOpen: true,
});

const rulesLocked = computed(() => Boolean(category?.hasScoredMatches));

watch(
  () => [visible.value, category?._id] as const,
  ([isOpen]) => {
    if (!isOpen || !category) return;
    errorMessage.value = '';
    form.dateObj = category.date ? parseDateISO(category.date) : null;
    form.pointsToWin = category.pointsToWin;
    form.setsToWin = category.setsToWin;
    form.registrationOpen = category.registrationOpen;
  },
  { immediate: true },
);

function setQuickDate(iso: string) {
  form.dateObj = iso ? parseDateISO(iso) : null;
}

async function handleSubmit() {
  if (!category || saving.value) return;
  errorMessage.value = '';
  saving.value = true;
  try {
    const dateStr = form.dateObj ? formatDateISO(form.dateObj) : '';
    const updated = await tournamentsApi.updateCategoryConfig(category._id, {
      date: dateStr,
      ...(rulesLocked.value
        ? {}
        : {
            pointsToWin: form.pointsToWin,
            setsToWin: form.setsToWin,
          }),
      registrationOpen: form.registrationOpen,
    });
    emit('updated', updated);
    toast.add({
      severity: 'success',
      summary: 'Configuração salva',
      detail: `Regras de "${updated.name}" atualizadas.`,
      life: 2600,
    });
    visible.value = false;
  } catch (err) {
    errorMessage.value = extractErrorMessage(err);
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <Dialog
    v-model:visible="visible"
    modal
    header="Configurar Categoria do Torneio"
    :style="{ width: '31rem', maxWidth: '95vw' }"
    :draggable="false"
  >
    <form
      v-if="category"
      id="tournament-config-form"
      class="form-grid"
      @submit.prevent="handleSubmit"
    >
      <div class="config-category-name">{{ category.name }}</div>

      <Message v-if="errorMessage" severity="error" :closable="false">
        {{ errorMessage }}
      </Message>

      <Message v-if="rulesLocked" severity="warn" :closable="false">
        Já existem placares lançados nesta categoria — pontos e sets por jogo
        estão bloqueados. Você ainda pode editar a data e inscrições.
      </Message>

      <div class="form-field">
        <label for="tournament-config-date">Data da Categoria</label>
        <div class="quick-dates-row">
          <Button
            type="button"
            label="26/12"
            size="small"
            severity="secondary"
            outlined
            @click="setQuickDate('2026-12-26')"
          />
          <Button
            type="button"
            label="27/12"
            size="small"
            severity="secondary"
            outlined
            @click="setQuickDate('2026-12-27')"
          />
          <Button
            type="button"
            label="A definir"
            size="small"
            severity="secondary"
            outlined
            @click="setQuickDate('')"
          />
        </div>
        <DatePicker
          input-id="tournament-config-date"
          v-model="form.dateObj"
          date-format="dd/mm/yy"
          placeholder="Data a definir…"
          show-icon
          show-clear
          fluid
        />
      </div>

      <div class="form-row">
        <div class="form-field">
          <label for="tournament-points-to-win">Pontos por Set</label>
          <Select
            label-id="tournament-points-to-win"
            v-model="form.pointsToWin"
            :options="pointsOptions"
            option-label="label"
            option-value="value"
            :disabled="rulesLocked"
            fluid
          />
        </div>

        <div class="form-field">
          <label for="tournament-sets-to-win">Sets para Vencer</label>
          <InputNumber
            input-id="tournament-sets-to-win"
            v-model="form.setsToWin"
            :min="1"
            :max="5"
            show-buttons
            :disabled="rulesLocked"
            fluid
          />
        </div>
      </div>

      <div class="form-field">
        <label for="tournament-reg-open">Inscrições pelo Site</label>
        <div class="reg-toggle-row">
          <ToggleSwitch
            input-id="tournament-reg-open"
            v-model="form.registrationOpen"
          />
          <span class="reg-toggle-label">
            {{
              form.registrationOpen
                ? 'Abertas para alunos'
                : 'Fechadas para alunos'
            }}
          </span>
        </div>
      </div>
    </form>

    <template #footer>
      <Button
        type="button"
        label="Cancelar"
        severity="secondary"
        outlined
        size="small"
        @click="visible = false"
      />
      <Button
        type="submit"
        form="tournament-config-form"
        label="Salvar Configurações"
        icon="pi pi-check"
        size="small"
        :loading="saving"
      />
    </template>
  </Dialog>
</template>

<style scoped>
.config-category-name {
  font-weight: 800;
  font-size: 0.96rem;
  color: var(--ink-900);
}

.quick-dates-row {
  display: flex;
  gap: 0.4rem;
  flex-wrap: wrap;
  margin-bottom: 0.35rem;
}

.reg-toggle-row {
  display: flex;
  align-items: center;
  gap: 0.6rem;
}

.reg-toggle-label {
  font-size: 0.85rem;
  color: var(--ink-700);
}
</style>
