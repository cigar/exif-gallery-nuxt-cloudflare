<script setup lang="ts">
import type { AIOutputLanguage, AIProviderConfig } from '../composables/useAIConfig'
import { formatModelName } from '../utils/aiProviders'

defineProps<{
  disabled?: boolean
}>()

const { config: uploadConfig } = useUploadConfig()
const { config: aiConfig, selectedProvider, serverAIStatus, usingServerAI, addProvider, updateProvider, removeProvider, setSelectedProvider } = useAIConfig()

const serverProviderLabel = computed(() => {
  switch (serverAIStatus.value.provider) {
    case 'openai':
      return 'OpenAI'
    case 'gemini':
      return 'Gemini'
    case 'workers-ai':
      return 'Workers AI'
    default:
      return 'Server AI'
  }
})

const outputLanguage = computed<AIOutputLanguage>({
  get: () => aiConfig.value.outputLanguage || 'auto',
  set: (val) => {
    aiConfig.value.outputLanguage = val
  },
})

// AI 供应商管理状态
const showProviderDialog = ref(false)
const editingProvider = ref<AIProviderConfig | null>(null)

// 打开添加供应商对话框
function openAddProviderDialog() {
  editingProvider.value = null
  showProviderDialog.value = true
}

// 打开编辑供应商对话框
function openEditProviderDialog(provider: AIProviderConfig) {
  editingProvider.value = provider
  showProviderDialog.value = true
}

// 保存供应商
function handleSaveProvider(providerData: Omit<AIProviderConfig, 'id' | 'createdAt'>) {
  if (editingProvider.value) {
    // 更新现有供应商
    updateProvider(editingProvider.value.id, providerData)
  }
  else {
    // 添加新供应商
    addProvider(providerData)
  }
  editingProvider.value = null
}

// 选择供应商
function selectProvider(providerId: string) {
  setSelectedProvider(providerId)
  // 选中供应商时自动启用该供应商
  updateProvider(providerId, { enabled: true })
}
</script>

<template>
  <div class="gap-x-4 gap-y-2 grid grid-cols-1 md:grid-cols-2">
    <UploadConfigCard :class="{ 'opacity-50 pointer-events-none': disabled }">
      <template #status>
        <ItemStatus :label="$t('compression_config.title')" :checked="uploadConfig.enableCompression" />
        <Card v-if="uploadConfig.enableCompression" class="px-2 py-0 flex flex-row gap-2">
          <ItemStatus :label="$t('compression_config.jpeg')" :checked="uploadConfig.formats.jpeg" />
          <ItemStatus :label="$t('compression_config.webp')" :checked="uploadConfig.formats.webp" />
          <ItemStatus :label="$t('compression_config.avif')" :checked="uploadConfig.formats.avif" />
        </Card>
        <ItemStatus :label="$t('compression_config.auto_resize')" :checked="uploadConfig.enableAutoResize" />
        <ItemStatus :label="$t('compression_config.thumbnail')" :checked="uploadConfig.formats.thumbnail" />
      </template>
      <template #config>
        <Collapsible :open="uploadConfig.enableCompression">
          <div class="flex gap-2 items-center">
            <Checkbox
              id="enable-compression"
              v-model="uploadConfig.enableCompression"
            />
            <Label for="enable-compression">{{ $t('compression_config.enable') }}</Label>
            <Tooltip>
              <TooltipTrigger as-child>
                <div class="i-lucide-info cursor-help" />
              </TooltipTrigger>
              <TooltipContent>
                <p>{{ $t('compression_config.info') }}</p>
              </TooltipContent>
            </Tooltip>
          </div>
          <CollapsibleContent>
            <div class="pl-6">
              <Label class="text-muted-foreground font-medium">{{ $t('compression_config.formats') }}</Label>
              <div class="flex flex-wrap gap-2">
                <div class="flex gap-2 items-center">
                  <Checkbox
                    id="formats-jpeg"
                    v-model="uploadConfig.formats.jpeg"
                  />
                  <Label for="formats-jpeg">{{ $t('compression_config.jpeg') }}</Label>
                </div>
                <div class="flex gap-2 items-center">
                  <Checkbox
                    id="formats-webp"
                    v-model="uploadConfig.formats.webp"
                  />
                  <Label for="formats-webp">{{ $t('compression_config.webp') }}</Label>
                </div>
                <div class="flex gap-2 items-center">
                  <Checkbox
                    id="formats-avif"
                    v-model="uploadConfig.formats.avif"
                  />
                  <Label for="formats-avif">{{ $t('compression_config.avif') }}</Label>
                  <Tooltip>
                    <TooltipTrigger as-child>
                      <div class="i-lucide-info cursor-help" />
                    </TooltipTrigger>
                    <TooltipContent>
                      <p>{{ $t('compression_config.avif_info') }}</p>
                    </TooltipContent>
                  </Tooltip>
                </div>
              </div>
            </div>
          </CollapsibleContent>
        </Collapsible>
        <div class="flex gap-2 items-center">
          <Checkbox
            id="enable-auto-resize"
            v-model="uploadConfig.enableAutoResize"
          />
          <Label for="enable-auto-resize">{{ $t('compression_config.auto_resize') }}</Label>
          <Tooltip>
            <TooltipTrigger as-child>
              <div class="i-lucide-info cursor-help" />
            </TooltipTrigger>
            <TooltipContent>
              <p>{{ $t('compression_config.auto_resize_info') }}</p>
            </TooltipContent>
          </Tooltip>
        </div>
        <div class="flex gap-2 items-center">
          <Checkbox
            id="formats-thumbnail"
            v-model="uploadConfig.formats.thumbnail"
          />
          <Label for="formats-thumbnail">{{ $t('compression_config.thumbnail') }}</Label>
        </div>
      </template>
    </UploadConfigCard>

    <UploadConfigCard>
      <template #status>
        <ItemStatus :label="$t('ai_config.title')" :checked="aiConfig.enabled">
          <span>{{ $t('ai_config.title') }}</span>
          <template v-if="aiConfig.enabled && usingServerAI">
            <Badge variant="secondary" class="ml-2 rounded-lg">
              {{ $t('ai_config.server_env') }}
            </Badge>
            <Badge variant="outline" class="ml-1 rounded-lg">
              {{ formatModelName(serverAIStatus.model) }}
            </Badge>
          </template>
          <template v-else-if="aiConfig.enabled && selectedProvider">
            <Badge variant="outline" class="ml-2 rounded-lg">
              {{ selectedProvider.name }}
            </Badge>
            <Badge v-if="selectedProvider.model" variant="outline" class="ml-1 rounded-lg">
              {{ formatModelName(selectedProvider.model) }}
            </Badge>
          </template>
        </ItemStatus>
      </template>
      <template #config>
        <Collapsible :open="aiConfig.enabled">
          <div class="flex gap-2 items-center">
            <Checkbox
              id="enable-ai"
              v-model="aiConfig.enabled"
            />
            <Label for="enable-ai">{{ $t('ai_config.enable') }}</Label>
          </div>
          <CollapsibleContent>
            <div class="ml-6 flex flex-col gap-4">
              <!-- AI 输出语言 -->
              <div class="flex flex-wrap gap-2 items-center justify-between">
                <Label for="ai-output-language" class="text-xs text-muted-foreground">
                  {{ $t('ai_config.output_language') }}
                </Label>
                <Select v-model="outputLanguage">
                  <SelectTrigger id="ai-output-language" class="text-xs h-8 w-40">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="auto">
                      {{ $t('ai_config.lang_auto') }}
                    </SelectItem>
                    <SelectItem value="en">
                      {{ $t('ai_config.lang_en') }}
                    </SelectItem>
                    <SelectItem value="zh">
                      {{ $t('ai_config.lang_zh') }}
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div
                v-if="serverAIStatus.configured"
                class="text-xs text-muted-foreground p-2 border rounded-lg bg-muted/40"
              >
                {{
                  usingServerAI
                    ? $t('ai_config.server_env_active', { provider: serverProviderLabel, model: formatModelName(serverAIStatus.model) })
                    : $t('ai_config.server_env_available', { provider: serverProviderLabel, model: formatModelName(serverAIStatus.model) })
                }}
              </div>
              <!-- 供应商列表 -->
              <div>
                <div class="mb-2 flex items-center justify-between">
                  <Label>{{ $t('ai_config.providers') }}</Label>
                  <Button
                    variant="ghost"
                    size="sm"
                    class="text-xs h-7"
                    @click="openAddProviderDialog"
                  >
                    <div class="i-lucide-plus" />
                    {{ $t('ai_config.add_provider') }}
                  </Button>
                </div>
                <div class="flex flex-col gap-2">
                  <div
                    v-for="provider in Object.values(aiConfig.providers)"
                    :key="provider.id"
                    class="group p-2 border rounded-lg flex gap-2 cursor-pointer transition-colors items-center justify-between hover:bg-muted/50"
                    :class="{ 'border-primary bg-primary/5': aiConfig.selectedProviderId === provider.id }"
                    @click="selectProvider(provider.id)"
                  >
                    <div class="flex flex-1 gap-2 min-w-0 items-center">
                      <!-- shadcn 风格的 radio 样式 -->
                      <div
                        class="text-primary border border-primary rounded-full flex shrink-0 h-4 w-4 ring-offset-background transition-all items-center justify-center relative focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                      >
                        <div
                          v-if="aiConfig.selectedProviderId === provider.id"
                          class="flex items-center justify-center"
                        >
                          <div class="rounded-full bg-primary h-2 w-2" />
                        </div>
                      </div>
                      <div class="flex-1 min-w-0">
                        <div class="text-sm font-medium truncate">
                          {{ provider.name }}
                        </div>
                        <div class="text-xs text-muted-foreground truncate">
                          {{ provider.type }}
                          <span v-if="provider.model" class="ml-1">• {{ formatModelName(provider.model) }}</span>
                        </div>
                      </div>
                      <Badge
                        v-if="provider.id === aiConfig.selectedProviderId"
                        variant="secondary"
                        class="text-xs"
                      >
                        {{ $t('ai_config.selected') }}
                      </Badge>
                    </div>
                    <div class="flex gap-1 items-center" @click.stop>
                      <TooltipIconButton
                        icon="i-lucide-pencil"
                        :label="$t('ai_config.edit')"
                        size="icon"
                        variant="ghost"
                        @click="openEditProviderDialog(provider)"
                      />
                      <TooltipIconButton
                        v-if="provider.id !== 'openai' && provider.id !== 'gemini'"
                        icon="i-lucide-trash-2"
                        :label="$t('ai_config.delete')"
                        size="icon"
                        variant="destructive"
                        @click="removeProvider(provider.id)"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </CollapsibleContent>
        </Collapsible>
      </template>
    </UploadConfigCard>
  </div>

  <!-- 供应商编辑对话框 -->
  <ProviderEditDialog
    :provider="editingProvider ?? undefined"
    :open="showProviderDialog"
    @update:open="showProviderDialog = $event"
    @save="handleSaveProvider"
  />
</template>
