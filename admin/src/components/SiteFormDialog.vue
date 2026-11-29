<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { api } from '../api'
import type { AnnotationKind, CreateSiteInput, Site, UpdateSiteInput } from '../api/types'

const KIND_OPTIONS: Array<{ value: AnnotationKind; label: string }> = [
  { value: 'note', label: '批注' },
  { value: 'question', label: '疑问' },
  { value: 'suggestion', label: '建议' },
  { value: 'correction', label: '纠正' },
  { value: 'praise', label: '赞赏' },
]

const props = defineProps<{ modelValue: boolean; site?: Site | null }>()
const emit = defineEmits<{ 'update:modelValue': [boolean]; saved: [] }>()

const form = reactive({
  name: '',
  displayName: '',
  origins: [''],
  moderationMode: 'post' as 'post' | 'pre',
  themeColor: '#087f5b',
  defaultLocale: 'zh-CN',
  status: 'active' as 'active' | 'disabled',
  enabledKinds: KIND_OPTIONS.map((item) => item.value) as AnnotationKind[],
  elementAnnotations: true,
  presetTags: [] as string[],
})
const saving = ref(false)

const editing = computed(() => !!props.site)

function reset(): void {
  const site = props.site
  form.name = site?.name || ''
  form.displayName = site?.displayName || ''
  form.origins = site?.origins?.length ? [...site.origins] : ['']
  form.moderationMode = site?.moderationMode || 'post'
  form.themeColor = site?.themeColor || '#087f5b'
  form.defaultLocale = site?.defaultLocale || 'zh-CN'
  form.status = site?.status || 'active'
  form.enabledKinds = site?.enabledKinds?.length
    ? [...site.enabledKinds]
    : KIND_OPTIONS.map((item) => item.value)
  form.elementAnnotations = site ? site.elementAnnotations : true
  form.presetTags = site?.presetTags ? [...site.presetTags] : []
}

watch(
  () => [props.modelValue, props.site],
  () => {
    if (props.modelValue) reset()
  },
  { immediate: true },
)

function addOrigin(): void {
  form.origins.push('')
}

function removeOrigin(index: number): void {
  form.origins.splice(index, 1)
  if (form.origins.length === 0) form.origins.push('')
}

function close(): void {
  emit('update:modelValue', false)
}

async function submit(): Promise<void> {
  const origins = form.origins.map((o) => o.trim()).filter(Boolean)
  if (!editing.value && !form.name.trim()) {
    ElMessage.warning('请输入站点名称')
    return
  }
  if (origins.length === 0) {
    ElMessage.warning('至少填写一个允许来源')
    return
  }
  for (const origin of origins) {
    if (!/^https?:\/\/[^/\s]+$/i.test(origin)) {
      ElMessage.warning(`来源格式不正确：${origin}`)
      return
    }
  }
  if (form.enabledKinds.length === 0) {
    ElMessage.warning('至少启用一种批注类型')
    return
  }
  const presetTags = [...new Set(form.presetTags.map((tag) => tag.trim()).filter(Boolean))]
  for (const tag of presetTags) {
    if ([...tag].length > 20) {
      ElMessage.warning(`标签过长：${tag}`)
      return
    }
  }
  if (presetTags.length > 30) {
    ElMessage.warning('预设标签最多 30 个')
    return
  }

  saving.value = true
  try {
    if (props.site) {
      const input: UpdateSiteInput = {
        displayName: form.displayName.trim(),
        origins,
        moderationMode: form.moderationMode,
        themeColor: form.themeColor,
        defaultLocale: form.defaultLocale.trim() || 'zh-CN',
        status: form.status,
        enabledKinds: [...form.enabledKinds],
        elementAnnotations: form.elementAnnotations,
        presetTags,
      }
      await api.updateSite(props.site.id, input)
    } else {
      const input: CreateSiteInput = {
        name: form.name.trim(),
        displayName: form.displayName.trim(),
        origins,
        moderationMode: form.moderationMode,
        themeColor: form.themeColor,
        defaultLocale: form.defaultLocale.trim() || 'zh-CN',
        enabledKinds: [...form.enabledKinds],
        elementAnnotations: form.elementAnnotations,
        presetTags,
      }
      await api.createSite(input)
    }
    ElMessage.success(props.site ? '站点已更新' : '站点已创建')
    emit('saved')
    close()
  } catch (err: any) {
    ElMessage.error(err?.message || '保存失败')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <el-dialog
    :model-value="modelValue"
    :title="editing ? '编辑站点' : '创建站点'"
    width="640px"
    @update:model-value="close"
  >
    <el-form label-width="96px">
      <el-form-item label="内部名称" required>
        <el-input v-model="form.name" :disabled="editing" maxlength="64" placeholder="唯一名称" />
      </el-form-item>
      <el-form-item label="展示名">
        <el-input v-model="form.displayName" maxlength="100" placeholder="默认使用内部名称" />
      </el-form-item>
      <el-form-item label="允许来源" required>
        <div class="origins">
          <div v-for="(origin, index) in form.origins" :key="index" class="origin-row">
            <el-input v-model="form.origins[index]" placeholder="https://blog.example.com" />
            <el-button text type="danger" @click="removeOrigin(index)">删除</el-button>
          </div>
          <el-button text type="primary" @click="addOrigin">添加来源</el-button>
        </div>
      </el-form-item>
      <el-form-item label="审核模式">
        <el-radio-group v-model="form.moderationMode">
          <el-radio value="post">先发后审</el-radio>
          <el-radio value="pre">先审后发</el-radio>
        </el-radio-group>
      </el-form-item>
      <el-form-item label="主题色">
        <el-color-picker v-model="form.themeColor" />
      </el-form-item>
      <el-form-item label="默认语言">
        <el-input v-model="form.defaultLocale" placeholder="zh-CN" />
      </el-form-item>
      <el-form-item label="批注类型">
        <el-checkbox-group v-model="form.enabledKinds">
          <el-checkbox v-for="item in KIND_OPTIONS" :key="item.value" :value="item.value">
            {{ item.label }}
          </el-checkbox>
        </el-checkbox-group>
      </el-form-item>
      <el-form-item label="元素批注">
        <el-switch v-model="form.elementAnnotations" />
      </el-form-item>
      <el-form-item label="预设标签">
        <el-select
          v-model="form.presetTags"
          multiple
          filterable
          allow-create
          default-first-option
          placeholder="输入后回车添加，最多 30 个"
          style="width: 100%"
        />
      </el-form-item>
      <el-form-item v-if="editing" label="状态">
        <el-radio-group v-model="form.status">
          <el-radio value="active">启用</el-radio>
          <el-radio value="disabled">停用</el-radio>
        </el-radio-group>
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button @click="close">取消</el-button>
      <el-button type="primary" :loading="saving" @click="submit">保存</el-button>
    </template>
  </el-dialog>
</template>


<style scoped>
.origins {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.origin-row {
  display: flex;
  gap: 8px;
}
</style>
