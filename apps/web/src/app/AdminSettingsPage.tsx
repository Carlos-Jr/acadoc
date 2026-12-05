/**
 * Página "Configurações do sistema" (somente administrador).
 *
 * Hoje reúne as opções do Assistente de escrita: ligar/desligar, chave da API
 * (guardada de forma criptografada no servidor), modelos de texto e visão,
 * endereço da API (avançado) e limite por usuário por hora.
 */
import { useEffect, useState } from 'react';
import { NavLink } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AdminSettings, AssistantAdminSettings } from '@editmytex/shared';
import { CheckCircle2, Info, KeyRound, XCircle } from 'lucide-react';
import { errorMessage } from '../api/client';
import { Button, TextField, Toggle, useToast } from '../ui';
import {
  fetchAdminSettings,
  saveAdminSettings,
  testAssistantConnection,
  type ConnectionTestResult,
} from '../assistant/adminClient';
import { assistantStatusKey, refreshAssistantStatus } from '../assistant/status';
import { AppHeader } from './AppHeader';
import { APP_BUILD, type AppBuildInfo } from './appVersion';
import { formatDateTime } from '../lib/format';
import '../styles/assistant.css';
import { t } from '@editmytex/shared';

export const DEFAULT_ASSISTANT_BASE_URL = 'https://api.deepseek.com';
export const DEFAULT_ASSISTANT_MODEL = 'deepseek-flash';

/** Versão e data da última atualização do editMytex em execução. */
export function SystemInfoPanel({ build = APP_BUILD }: { build?: AppBuildInfo }) {
  const isDev = build.builtAt === null;
  return (
    <section className="admin-panel admin-panel--info" aria-label={t('Sobre o editMytex')}>
      <div className="admin-panel__heading">
        <h2>
          <Info size={18} aria-hidden="true" /> {t('Sobre o editMytex')}
        </h2>
      </div>
      <dl className="admin-info">
        <div className="admin-info__row">
          <dt>{t('Versão atual')}</dt>
          <dd>
            {isDev ? `${build.release} (desenvolvimento)` : build.release}
            {build.commit ? <code className="admin-info__commit">{build.commit}</code> : null}
          </dd>
        </div>
        <div className="admin-info__row">
          <dt>{t('Última atualização')}</dt>
          <dd>{build.builtAt ? formatDateTime(build.builtAt) : '—'}</dd>
        </div>
      </dl>
    </section>
  );
}

export type AdminSection = 'usuarios' | 'configuracoes';

export interface AdminNavProps {
  active: AdminSection;
}

/** Abas da administração, compartilhadas pelas páginas de usuários e configurações. */
export function AdminNav({ active }: AdminNavProps) {
  return (
    <nav className="admin-nav" aria-label={t('Administração')}>
      <NavLink
        to="/admin/usuarios"
        className={({ isActive }) =>
          ['admin-nav__link', isActive || active === 'usuarios' ? 'admin-nav__link--active' : '']
            .filter(Boolean)
            .join(' ')
        }
        aria-current={active === 'usuarios' ? 'page' : undefined}
      >
        {t('Usuários')}
      </NavLink>
      <NavLink
        to="/admin/configuracoes"
        className={({ isActive }) =>
          ['admin-nav__link', isActive || active === 'configuracoes' ? 'admin-nav__link--active' : '']
            .filter(Boolean)
            .join(' ')
        }
        aria-current={active === 'configuracoes' ? 'page' : undefined}
      >
        {t('Configurações')}
      </NavLink>
    </nav>
  );
}

interface FormState {
  enabled: boolean;
  baseUrl: string;
  model: string;
  visionModel: string;
  ratePerHour: string;
}

function formFromSettings(settings: AssistantAdminSettings): FormState {
  return {
    enabled: settings.enabled,
    baseUrl: settings.baseUrl || DEFAULT_ASSISTANT_BASE_URL,
    model: settings.model || DEFAULT_ASSISTANT_MODEL,
    visionModel: settings.visionModel || DEFAULT_ASSISTANT_MODEL,
    ratePerHour: String(settings.ratePerHour || 60),
  };
}

const SETTINGS_KEY = ['admin', 'settings'] as const;

export function AdminSettingsPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const settingsQuery = useQuery({ queryKey: SETTINGS_KEY, queryFn: fetchAdminSettings });

  const [form, setForm] = useState<FormState | null>(null);
  const [keyInput, setKeyInput] = useState('');
  const [editingKey, setEditingKey] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [validationError, setValidationError] = useState('');
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<ConnectionTestResult | null>(null);

  useEffect(() => {
    if (settingsQuery.data) setForm(formFromSettings(settingsQuery.data.assistant));
  }, [settingsQuery.data]);

  const saveMutation = useMutation({
    mutationFn: saveAdminSettings,
    onSuccess: (settings) => {
      queryClient.setQueryData(SETTINGS_KEY, settings);
      setKeyInput('');
      setEditingKey(false);
      setFeedback({ ok: true, message: t('Configurações salvas.') });
      toast.push(t('Configurações salvas.'));
      // Os botões do Assistente no editor aparecem/somem sem recarregar.
      void queryClient.invalidateQueries({ queryKey: assistantStatusKey });
      void refreshAssistantStatus();
    },
    onError: (error) => {
      setFeedback({ ok: false, message: errorMessage(error) });
    },
  });

  const removeKeyMutation = useMutation({
    mutationFn: () => saveAdminSettings({ assistant: { apiKey: null } }),
    onSuccess: (settings) => {
      queryClient.setQueryData(SETTINGS_KEY, settings);
      setFeedback({ ok: true, message: t('Chave da API removida.') });
      toast.push(t('Chave da API removida.'));
      void queryClient.invalidateQueries({ queryKey: assistantStatusKey });
      void refreshAssistantStatus();
    },
    onError: (error) => {
      setFeedback({ ok: false, message: errorMessage(error) });
    },
  });

  const settings = settingsQuery.data;
  const saving = saveMutation.isPending || removeKeyMutation.isPending;

  const handleSave = () => {
    if (!form) return;
    setFeedback(null);
    setValidationError('');

    const rate = Number.parseInt(form.ratePerHour, 10);
    if (!Number.isFinite(rate) || rate <= 0) {
      setValidationError(t('Informe um limite de solicitações por hora maior que zero.'));
      return;
    }
    if (!form.model.trim()) {
      setValidationError(t('Informe o modelo de texto.'));
      return;
    }
    if (!form.visionModel.trim()) {
      setValidationError(t('Informe o modelo de visão.'));
      return;
    }

    saveMutation.mutate({
      assistant: {
        enabled: form.enabled,
        baseUrl: form.baseUrl.trim() || DEFAULT_ASSISTANT_BASE_URL,
        model: form.model.trim(),
        visionModel: form.visionModel.trim(),
        ratePerHour: rate,
        ...(keyInput.trim() ? { apiKey: keyInput.trim() } : {}),
      },
    });
  };

  const handleTestConnection = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const key = keyInput.trim();
      const result = await testAssistantConnection(key || undefined);
      setTestResult(result);
    } catch (error) {
      setTestResult({ ok: false, message: errorMessage(error) });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="page-shell">
      <AppHeader />
      <main className="page-content">
        <AdminNav active="configuracoes" />
        <div className="page-heading">
          <div>
            <h1>{t('Configurações do sistema')}</h1>
            <p>{t('Defina como o editMytex usa o Assistente de escrita.')}</p>
          </div>
        </div>

        <SystemInfoPanel />

        {settingsQuery.isLoading ? (
          <p className="empty-note">{t('Carregando configurações…')}</p>
        ) : settingsQuery.isError ? (
          <div className="empty-state">
            <p>{errorMessage(settingsQuery.error, t('Não foi possível carregar as configurações.'))}</p>
            <Button variant="outline" onClick={() => void settingsQuery.refetch()}>
              {t('Tentar novamente')}
            </Button>
          </div>
        ) : settings && form ? (
          <section className="admin-panel" aria-label={t('Assistente de escrita')}>
            <div className="admin-panel__heading">
              <h2>{t('Assistente de escrita')}</h2>
              <p>
                {t('O Assistente ajuda a revisar o texto e sugerir legendas. A chave da API fica guardada no servidor e nunca é enviada ao navegador.')}
              </p>
            </div>

            <Toggle
              label={t('Ativado')}
              description={t('Mostra o botão ✦ no editor e habilita a sugestão de legendas e fórmulas.')}
              checked={form.enabled}
              onChange={(checked) => setForm({ ...form, enabled: checked })}
            />

            <div className="admin-field-group">
              {settings.assistant.hasApiKey && !editingKey ? (
                <div className="admin-key-row">
                  <span className="admin-key-row__status">
                    <KeyRound size={14} aria-hidden="true" /> {t('Chave salva')}
                    {settings.assistant.apiKeyHint ? ` (${settings.assistant.apiKeyHint})` : ''}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setEditingKey(true);
                      setFeedback(null);
                    }}
                  >
                    {t('Trocar chave')}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    loading={removeKeyMutation.isPending}
                    onClick={() => {
                      setFeedback(null);
                      removeKeyMutation.mutate();
                    }}
                  >
                    {t('Remover chave')}
                  </Button>
                </div>
              ) : (
                <>
                  <TextField
                    label={settings.assistant.hasApiKey ? t('Nova chave da API') : t('Chave da API')}
                    type="password"
                    autoComplete="off"
                    value={keyInput}
                    onChange={(event) => {
                      setKeyInput(event.target.value);
                      setTestResult(null);
                    }}
                    hint={t('Ex.: sk-… — a chave é gravada criptografada no servidor.')}
                  />
                  {settings.assistant.hasApiKey ? (
                    <div className="admin-actions">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setEditingKey(false);
                          setKeyInput('');
                        }}
                      >
                        {t('Cancelar troca')}
                      </Button>
                    </div>
                  ) : null}
                </>
              )}

              <TextField
                label={t('Modelo de texto')}
                value={form.model}
                onChange={(event) => setForm({ ...form, model: event.target.value })}
                hint={t('Usado para revisar e continuar o texto. Padrão: {DEFAULT_ASSISTANT_MODEL}.', { DEFAULT_ASSISTANT_MODEL })}
              />
              <TextField
                label={t('Modelo de visão')}
                value={form.visionModel}
                onChange={(event) => setForm({ ...form, visionModel: event.target.value })}
                hint={t('Usado para sugerir legendas a partir da imagem. Padrão: {DEFAULT_ASSISTANT_MODEL}.', { DEFAULT_ASSISTANT_MODEL })}
              />
              <TextField
                label={t('Limite por usuário por hora')}
                type="number"
                min={1}
                value={form.ratePerHour}
                onChange={(event) => setForm({ ...form, ratePerHour: event.target.value })}
                hint={t('Quantidade máxima de solicitações que cada pessoa pode fazer em uma hora.')}
              />

              <details className="admin-advanced">
                <summary>{t('Endereço da API (avançado)')}</summary>
                <div className="admin-advanced__body">
                  <TextField
                    label={t('Endereço da API')}
                    value={form.baseUrl}
                    onChange={(event) => setForm({ ...form, baseUrl: event.target.value })}
                    hint={t('Padrão: {DEFAULT_ASSISTANT_BASE_URL}', { DEFAULT_ASSISTANT_BASE_URL })}
                  />
                </div>
              </details>
            </div>

            {validationError ? (
              <p className="field__error" role="alert">
                {validationError}
              </p>
            ) : null}

            {feedback ? (
              <p
                className={[
                  'admin-feedback',
                  feedback.ok ? 'admin-feedback--ok' : 'admin-feedback--error',
                ].join(' ')}
                role={feedback.ok ? 'status' : 'alert'}
              >
                {feedback.ok ? (
                  <CheckCircle2 size={15} aria-hidden="true" />
                ) : (
                  <XCircle size={15} aria-hidden="true" />
                )}
                {feedback.message}
              </p>
            ) : null}

            <div className="admin-actions">
              <Button variant="primary" onClick={handleSave} loading={saving}>
                {t('Salvar')}
              </Button>
              <Button
                variant="outline"
                onClick={() => void handleTestConnection()}
                loading={testing}
              >
                {t('Testar conexão')}
              </Button>
              {testResult ? (
                <span
                  className={[
                    'admin-feedback',
                    testResult.ok ? 'admin-feedback--ok' : 'admin-feedback--error',
                  ].join(' ')}
                  role="status"
                >
                  {testResult.ok ? (
                    <CheckCircle2 size={15} aria-hidden="true" />
                  ) : (
                    <XCircle size={15} aria-hidden="true" />
                  )}
                  {testResult.message}
                </span>
              ) : null}
            </div>
          </section>
        ) : null}
      </main>
    </div>
  );
}
