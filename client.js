/**
 * Browser half of dsh-web-search-sophnet: the row's **Configure** page on the
 * Plugins page (`plugins.row.config`, keyed `<package>#<row id>`).
 *
 * The Host owns the values: `ctx.configForms.get(ENTRY_ID)` serves the live
 * config of the Loader entry `web-search-sophnet` and accepts a revision-fenced
 * `mutate`; the form stages edits until **Save**. The API key never rides a
 * response: it is a write-only control that writes the credential record the
 * `apiKeyEnv` field names, through the credentials domain — the first place the
 * Host plugin looks when it resolves a key.
 */
window.__ModuleLoader__.load({
  id: 'dsh-web-search-sophnet',
  factory(require) {
    const React = require('react')
    const {
      SettingsForm, SettingsValueField, SettingsSecretField, Switch, SettingsFormModel,
    } = require('@deepseek-ai/dsh-client-ui-primitives/client')

    /** Loader entry id of the Host plugin, as the bundle patch declares it. */
    const ENTRY_ID = 'web-search-sophnet'
    /** Row page key: the package that declares the row, then the row id. */
    const ROW_KEY = 'dsh-web-search-sophnet#web-search-sophnet'
    const DEFAULT_KEY_REF = 'SOPHNET_API_KEY'
    const NS = 'sophnetSettings'
    const REF_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/

    const zh = {
      summary: 'Sophnet 联网搜索：服务地址、API Key 与结果数量。',
      connectionSection: '连接',
      baseUrl: '服务地址',
      baseUrlHint: 'Sophnet 服务源，只接受 HTTPS；搜索路径固定为 /api/open-apis/moltbot/search/web。',
      baseUrlInvalid: '请输入有效的 HTTPS 地址（仅 localhost 允许 http），且不能包含用户名或密码。',
      apiKeyRef: '凭据引用名',
      apiKeyRefHint: 'API Key 在 DSH 凭据服务中的引用名，默认 SOPHNET_API_KEY。',
      apiKeyRefInvalid: '只能使用字母、数字和下划线，且不能以数字开头。',
      apiKey: 'API Key',
      apiKeyHint: '保存时写入上面的凭据引用；留空则保持现有 Key 不变。',
      apiKeyConfigured: '已配置',
      apiKeyMissing: '未配置',
      resultsSection: '结果',
      defaultCount: '默认结果数',
      defaultCountHint: '未指定数量时返回的结果条数，1–10；接口单次最多返回约 10 条。',
      maxCount: '最大结果数',
      maxCountHint: '单次搜索最多返回的结果条数，1–10；接口单次最多返回约 10 条。',
      countInvalid: '请输入 1 到 10 之间的整数。',
      timeoutMs: '超时（毫秒）',
      timeoutMsHint: '请求超时时间，1000–120000 毫秒。',
      timeoutInvalid: '请输入 1000 到 120000 之间的整数。',
      autoSelect: '自动选用',
      autoSelectHint: '未指定搜索引擎或仍为内置默认引擎时，自动把联网搜索切换到 Sophnet；不会覆盖你明确选择的其他引擎。',
      formLabels: {
        unavailable: '当前 Host 未提供此插件的配置。', readOnly: '配置为只读，无法保存。',
        saveFailed: '保存未被接受，请检查各项后重试。', save: '保存', saving: '保存中…',
      },
      overridden: '已覆盖',
      reset: '重置',
    }
    const en = {
      summary: 'Sophnet web search: service URL, API key and result counts.',
      connectionSection: 'Connection',
      baseUrl: 'Service URL',
      baseUrlHint: 'Sophnet service origin, HTTPS only; the search path is fixed to /api/open-apis/moltbot/search/web.',
      baseUrlInvalid: 'Enter a valid HTTPS URL (http only for localhost) without a username or password.',
      apiKeyRef: 'Credential reference',
      apiKeyRefHint: 'Name of the API key in the DSH credentials service; defaults to SOPHNET_API_KEY.',
      apiKeyRefInvalid: 'Use letters, digits and underscores, not starting with a digit.',
      apiKey: 'API key',
      apiKeyHint: 'Written to the credential reference above on save; leave blank to keep the current key.',
      apiKeyConfigured: 'Configured',
      apiKeyMissing: 'Not configured',
      resultsSection: 'Results',
      defaultCount: 'Default result count',
      defaultCountHint: 'Results returned when no count is requested, 1–10; the endpoint returns about 10 per search at most.',
      maxCount: 'Maximum result count',
      maxCountHint: 'Most results one search may return, 1–10; the endpoint returns about 10 per search at most.',
      countInvalid: 'Enter a whole number from 1 to 10.',
      timeoutMs: 'Timeout (ms)',
      timeoutMsHint: 'Request timeout in milliseconds, 1000–120000.',
      timeoutInvalid: 'Enter a whole number from 1000 to 120000.',
      autoSelect: 'Select automatically',
      autoSelectHint: 'Select Sophnet for web search when no engine is chosen or the built-in default is still in place; an explicit choice is never overridden.',
      formLabels: {
        unavailable: 'The Host does not serve this plugin\'s configuration.', readOnly: 'Configuration is read-only; nothing can be saved.',
        saveFailed: 'The Host did not accept the save. Check the fields and retry.', save: 'Save', saving: 'Saving…',
      },
      overridden: 'Overridden',
      reset: 'Reset',
    }

    /** A boolean stored as the Host entry's field; staged as text like every other field. */
    function switchField(field) {
      return { field, format: value => String(value === true), parse: text => ({ kind: 'set', value: text === 'true' }) }
    }

    /** A whole number within [min, max]; an empty draft clears the field. */
    function boundedNumberField(field, min, max) {
      return {
        field,
        format: value => (typeof value === 'number' ? String(value) : ''),
        parse: (text) => {
          const draft = text.trim()
          if (draft === '') return { kind: 'clear' }
          const value = Number(draft)
          return Number.isInteger(value) && value >= min && value <= max ? { kind: 'set', value } : undefined
        },
      }
    }

    /** An https URL (http only for localhost) without embedded credentials; an empty draft clears the field. */
    function urlField(field) {
      return {
        field,
        format: value => (typeof value === 'string' ? value : ''),
        parse: (text) => {
          const draft = text.trim()
          if (draft === '') return { kind: 'clear' }
          let url
          try { url = new URL(draft) } catch { return undefined }
          const local = ['localhost', '127.0.0.1', '::1'].includes(url.hostname)
          if (url.username || url.password) return undefined
          if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) return undefined
          return { kind: 'set', value: draft }
        },
      }
    }

    /** A credential reference name; an empty draft clears the field so the Host default applies. */
    function refField(field) {
      return {
        field,
        format: value => (typeof value === 'string' ? value : ''),
        parse: (text) => {
          const draft = text.trim()
          if (draft === '') return { kind: 'clear' }
          return REF_PATTERN.test(draft) ? { kind: 'set', value: draft } : undefined
        },
      }
    }

    /**
     * Staged form over the Host entry's live fields plus the write-only key
     * control, whose target is the credential reference the entry names.
     */
    class SophnetSettingsForm {
      constructor(scope, credentials) {
        this.scope = scope
        this.credentials = credentials
        this.credential = { configured: false, writable: true }
        this.form = new SettingsFormModel(scope, [
          urlField('baseURL'),
          refField('apiKeyEnv'),
          boundedNumberField('defaultCount', 1, 10),
          boundedNumberField('maxCount', 1, 10),
          boundedNumberField('timeoutMs', 1000, 120000),
          switchField('autoSelect'),
        ], [{ field: 'apiKey', write: text => this.writeKey(text) }])
        this.store = this.form.bind(() => this.state())
      }

      /** The credential reference a key write targets: what the Host holds now (a save lands before the key write). */
      keyRef() {
        const value = this.scope.getSnapshot().value
        const ref = typeof value?.apiKeyEnv === 'string' ? value.apiKeyEnv.trim() : ''
        return ref || DEFAULT_KEY_REF
      }

      /** Ask the credentials domain about references; undefined when the Host refuses. */
      async describe(names) {
        const response = await this.credentials.describe(names)
        return response?.ok ? response.value : undefined
      }

      /** Re-read the configured state of the current reference and publish it. */
      async refreshCredential() {
        const ref = this.keyRef()
        const views = await this.describe([ref])
        const next = views?.[ref] ?? { configured: false, writable: true }
        if (next.configured !== this.credential.configured || next.writable !== this.credential.writable) {
          this.credential = next
          this.store.set(this.state())
        }
      }

      /** Write the key under the current reference; report whether the Host then holds it. */
      async writeKey(text) {
        const ref = this.keyRef()
        await this.credentials.set(ref, text)
        const views = await this.describe([ref])
        this.credential = views?.[ref] ?? { configured: false, writable: true }
        this.store.set(this.state())
        return this.credential.configured
      }

      /** Build the face the row's slot registration injects. */
      inject() {
        const actions = this.form.actions()
        return {
          ...actions,
          toggle: (field, enabled) => { actions.edit(field, String(enabled)) },
          hooks: { sophnetSettings: this.store },
        }
      }

      dispose() { this.form.dispose() }

      state() {
        return {
          ...this.form.shell(),
          apiKeyConfigured: this.credential.configured,
          apiKeyWritable: this.credential.writable,
          keyRef: this.keyRef(),
          apiKey: this.form.field('apiKey'),
          baseURL: this.form.field('baseURL'),
          apiKeyEnv: this.form.field('apiKeyEnv'),
          defaultCount: this.form.field('defaultCount'),
          maxCount: this.form.field('maxCount'),
          timeoutMs: this.form.field('timeoutMs'),
          autoSelect: this.form.field('autoSelect'),
          autoSelectChecked: this.form.field('autoSelect').text === 'true',
        }
      }
    }

    function Section(props) {
      return React.createElement('section', { 'aria-labelledby': props.headingId, style: { margin: '0 0 16px' } },
        React.createElement('h3', { id: props.headingId, style: { margin: '0 0 8px', fontSize: 14 } }, props.title),
        React.createElement('div', { style: { display: 'grid', gap: 10 } }, props.children))
    }

    function SwitchRow(props) {
      return React.createElement('div', { style: { display: 'grid', gridTemplateColumns: '1fr auto', alignItems: 'center', gap: 12, padding: '6px 0' } },
        React.createElement('div', null,
          React.createElement('label', { htmlFor: props.id, style: { fontWeight: 500 } }, props.label),
          React.createElement('p', { id: `${props.id}-hint`, style: { margin: '2px 0 0', opacity: 0.75, fontSize: 12 } }, props.hint)),
        React.createElement(Switch, {
          checked: props.checked, label: props.label, describedBy: `${props.id}-hint`, disabled: props.disabled,
          onChange: next => props.toggle(next),
        }))
    }

    /** Render the row's one-line description, or the staged form with one save. */
    function SophnetSettingsPage(props) {
      const { t, edit, resetField, toggle } = props
      const state = props.useSophnetSettings(snapshot => snapshot)
      const headingId = React.useId()
      if (props.view === 'summary') return t('summary')
      const disabled = !state.writable || state.saving
      const valueField = (name, label, hint, invalidLabel, numeric) => React.createElement(SettingsValueField, {
        id: `${headingId}-${name}`, label, hint, invalidLabel,
        overriddenLabel: t('overridden'), resetLabel: t('reset'), numeric,
        disabled, text: state[name].text, overridden: state[name].overridden, invalid: state[name].invalid,
        onEdit: text => edit(name, text), onReset: () => resetField(name),
      })
      return React.createElement(SettingsForm, { labels: t('formLabels'), state, onSave: props.save, onDiscard: props.discard },
        React.createElement(Section, { headingId: `${headingId}-connection`, title: t('connectionSection') },
          valueField('baseURL', t('baseUrl'), t('baseUrlHint'), t('baseUrlInvalid')),
          valueField('apiKeyEnv', t('apiKeyRef'), t('apiKeyRefHint'), t('apiKeyRefInvalid')),
          React.createElement(SettingsSecretField, {
            id: `${headingId}-apiKey`, label: t('apiKey'), hint: t('apiKeyHint'),
            text: state.apiKey.text, disabled: disabled || !state.apiKeyWritable || state.apiKeyEnv.invalid,
            configured: state.apiKeyConfigured, stateLabel: state.apiKeyConfigured ? t('apiKeyConfigured') : t('apiKeyMissing'),
            onEdit: text => edit('apiKey', text),
          })),
        React.createElement(Section, { headingId: `${headingId}-results`, title: t('resultsSection') },
          valueField('defaultCount', t('defaultCount'), t('defaultCountHint'), t('countInvalid'), true),
          valueField('maxCount', t('maxCount'), t('maxCountHint'), t('countInvalid'), true),
          valueField('timeoutMs', t('timeoutMs'), t('timeoutMsHint'), t('timeoutInvalid'), true),
          SwitchRow({
            id: `${headingId}-autoSelect`, label: t('autoSelect'), hint: t('autoSelectHint'),
            checked: state.autoSelectChecked, disabled, toggle: next => toggle('autoSelect', next),
          })))
    }

    return {
      // `remote` is listed beside `remote.credentials`: the event face
      // (`ctx.remote.$on`) lives on the parent service, and the Cordis inject
      // guard rejects a parent that was not declared, even when a child was.
      inject: ['slots', 'locale', 'configForms', 'remote', 'remote.credentials'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }))
        const form = new SophnetSettingsForm(ctx.configForms.get(ENTRY_ID), {
          describe: names => ctx.remote.credentials.describe(names),
          set: (ref, value) => ctx.remote.credentials.set(ref, value),
        })
        ctx.effect(() => () => { form.dispose() })
        // The key is stored outside the settings section, so no section change announces it.
        ctx.effect(() => ctx.remote.$on('credentials/reference-updated', (ref) => {
          if (ref === form.keyRef()) void form.refreshCredential()
        }))
        ctx.effect(() => ctx.configForms.whileServed([ENTRY_ID], () => {
          void form.refreshCredential()
          return ctx.slots.inject('plugins.row.config', () => ctx.slots.register({
            name: 'plugins.row.config', key: ROW_KEY, locale: NS, inject: () => form.inject(),
          }, SophnetSettingsPage))
        }))
      },
    }
  },
})
