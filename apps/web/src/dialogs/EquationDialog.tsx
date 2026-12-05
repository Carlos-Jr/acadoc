import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Radical, Sigma, Sparkles, SquareFunction } from 'lucide-react';
import { Button, FloatingPanel, Popover, TextField } from '../ui';
import { MathField, type MathFieldHandle } from '../editor/MathField';
import { Katex, renderLatex } from '../editor/katex';
import { ensureLabelPrefix } from '../lib/labels';
import { useProjectData } from '../editor/projectStore';
import { buildEquationRequest } from '../assistant/request';
import { useAssistantStatus } from '../assistant/status';
import { useAssistant } from '../assistant/useAssistant';
import { t } from '@editmytex/shared';

const GREEK_LETTERS: Array<{ latex: string; label: string }> = [
  { latex: '\\alpha', label: 'alfa' },
  { latex: '\\beta', label: 'beta' },
  { latex: '\\gamma', label: 'gama' },
  { latex: '\\delta', label: 'delta' },
  { latex: '\\theta', label: 'teta' },
  { latex: '\\lambda', label: 'lambda' },
  { latex: '\\mu', label: 'mi' },
  { latex: '\\pi', label: 'pi' },
  { latex: '\\sigma', label: 'sigma' },
  { latex: '\\phi', label: 'fi' },
  { latex: '\\omega', label: t('ômega') },
  { latex: '\\Delta', label: t('delta maiúsculo') },
  { latex: '\\Omega', label: t('ômega maiúsculo') },
];

export interface EquationValue {
  latex: string;
  label: string | null;
}

export interface EquationDialogProps {
  open: boolean;
  mode: 'insert' | 'edit';
  initialLatex?: string;
  initialLabel?: string | null;
  allowLabel?: boolean;
  onClose: () => void;
  onSubmit: (value: EquationValue) => void;
}

interface PaletteButton {
  key: string;
  ariaLabel: string;
  latex: string;
  icon: React.ReactNode;
}

const PALETTE: PaletteButton[] = [
  {
    key: 'fraction',
    ariaLabel: t('Fração'),
    latex: '\\frac{}{}',
    icon: (
      <span className="palette-fraction" aria-hidden="true">
        <span>a</span>
        <span>b</span>
      </span>
    ),
  },
  { key: 'sqrt', ariaLabel: t('Raiz quadrada'), latex: '\\sqrt{}', icon: <Radical size={18} /> },
  {
    key: 'integral',
    ariaLabel: t('Integral'),
    latex: '\\int_{}^{}',
    icon: (
      <span className="palette-symbol" aria-hidden="true">
        ∫
      </span>
    ),
  },
  {
    key: 'sum',
    ariaLabel: t('Somatório'),
    latex: '\\sum_{i=1}^{n}',
    icon: <Sigma size={18} />,
  },
  {
    key: 'matrix',
    ariaLabel: t('Matriz'),
    latex: '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}',
    icon: (
      <span className="palette-matrix" aria-hidden="true">
        <span>[</span>
        <span className="palette-matrix__dots">⋮</span>
        <span>]</span>
      </span>
    ),
  },
  { key: 'superscript', ariaLabel: t('Sobrescrito'), latex: '^{}', icon: <span className="palette-glyph">x²</span> },
  { key: 'subscript', ariaLabel: t('Subscrito'), latex: '_{}', icon: <span className="palette-glyph">xₙ</span> },
];

const EXTRA_SYMBOLS: Array<{ latex: string; label: string }> = [
  { latex: '\\left( \\right)', label: t('Parênteses') },
  { latex: '\\cdot', label: t('Multiplicação') },
  { latex: '\\leq', label: t('Menor ou igual') },
  { latex: '\\geq', label: t('Maior ou igual') },
  { latex: '\\neq', label: t('Diferente') },
  { latex: '\\approx', label: t('Aproximadamente') },
  { latex: '\\infty', label: t('Infinito') },
  { latex: '\\partial', label: t('Derivada parcial') },
  { latex: '\\rightarrow', label: t('Seta') },
];

export function EquationDialog({
  open,
  mode,
  initialLatex = '',
  initialLabel = null,
  allowLabel = true,
  onClose,
  onSubmit,
}: EquationDialogProps) {
  const [latex, setLatex] = useState(initialLatex);
  const [label, setLabel] = useState(initialLabel ?? '');
  const [previewOpen, setPreviewOpen] = useState(true);
  const [error, setError] = useState('');
  const fieldRef = useRef<MathFieldHandle | null>(null);

  const assistantEnabled = useAssistantStatus().enabled;
  const storeProjectId = useProjectData((state) => state.projectId);
  const storeChapterId = useProjectData((state) => state.chapterId);
  const assistantProjectId = storeProjectId ?? '';
  const assistant = useAssistant(assistantProjectId);
  const [describeOpen, setDescribeOpen] = useState(false);
  const [description, setDescription] = useState('');
  const [assistantError, setAssistantError] = useState('');

  useEffect(() => {
    if (!open) return;
    setLatex(initialLatex);
    setLabel(initialLabel ?? '');
    setPreviewOpen(true);
    setError('');
    setDescribeOpen(false);
    setDescription('');
    setAssistantError('');
    assistant.reset();
    // Só ao abrir o painel; o Assistente é reiniciado junto.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialLatex, initialLabel]);

  const generateFromDescription = () => {
    if (!description.trim()) {
      setAssistantError(t('Descreva a fórmula em palavras.'));
      return;
    }
    if (!storeProjectId || !storeChapterId) {
      setAssistantError(t('Abra um capítulo para usar o Assistente.'));
      return;
    }
    setAssistantError('');
    void assistant.send(
      buildEquationRequest({
        latex,
        instruction: description.trim(),
        chapterId: storeChapterId,
      }),
    );
  };

  const useSuggestedFormula = () => {
    const suggestion = assistant.suggestion;
    if (!suggestion || suggestion.kind !== 'latex') return;
    setLatex(suggestion.latex);
    setError('');
    fieldRef.current?.focus();
  };

  const latestLatex =
    assistant.suggestion?.kind === 'latex' ? assistant.suggestion.latex : null;

  const preview = renderLatex(latex || '\\;', true);

  const insert = (snippet: string) => {
    fieldRef.current?.insert(snippet);
  };

  const submit = () => {
    if (!latex.trim()) {
      setError(t('Digite uma equação.'));
      return;
    }
    const normalizedLabel = label.trim() ? ensureLabelPrefix(label, 'eq') : null;
    onSubmit({ latex: latex.trim(), label: normalizedLabel || null });
  };

  return (
    <FloatingPanel
      open={open}
      onClose={onClose}
      title={t('Equação')}
      className="equation-panel"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            {t('Cancelar')}
          </Button>
          <Button variant="primary" onClick={submit}>
            {mode === 'insert' ? t('Inserir equação') : t('Salvar equação')}
          </Button>
        </>
      }
    >
      <div className="equation-panel__palette" role="toolbar" aria-label={t('Paleta de símbolos')}>
        {PALETTE.map((item) => (
          <button
            key={item.key}
            type="button"
            className="palette-button"
            aria-label={item.ariaLabel}
            title={item.ariaLabel}
            onClick={() => insert(item.latex)}
          >
            {item.icon}
          </button>
        ))}
        <Popover
          align="end"
          ariaLabel={t('Mais símbolos')}
          trigger={(props) => (
            <button
              type="button"
              className="palette-button"
              aria-label={t('Mais símbolos')}
              title={t('Mais símbolos')}
              {...props}
            >
              <span className="palette-glyph">αβ</span>
              <ChevronDown size={13} aria-hidden="true" />
            </button>
          )}
        >
          {(close) => (
            <div className="symbol-menu">
              <div className="greek-grid" role="group" aria-label={t('Letras gregas')}>
                {GREEK_LETTERS.map((letter) => (
                  <button
                    key={letter.latex}
                    type="button"
                    className="greek-grid__item"
                    aria-label={letter.label}
                    title={letter.label}
                    onClick={() => {
                      insert(letter.latex);
                      close();
                    }}
                  >
                    <Katex latex={letter.latex} />
                  </button>
                ))}
              </div>
              <div className="greek-grid" role="group" aria-label={t('Símbolos extras')}>
                {EXTRA_SYMBOLS.map((symbol) => (
                  <button
                    key={symbol.latex}
                    type="button"
                    className="greek-grid__item"
                    aria-label={symbol.label}
                    title={symbol.label}
                    onClick={() => {
                      insert(symbol.latex);
                      close();
                    }}
                  >
                    <Katex latex={symbol.latex} />
                  </button>
                ))}
              </div>
            </div>
          )}
        </Popover>
      </div>

      <div className="equation-panel__field">
        <MathField
          ref={fieldRef}
          value={latex}
          onChange={(value) => {
            setLatex(value);
            setError('');
          }}
          ariaLabel={t('Expressão da equação')}
        />
      </div>

      {assistantEnabled ? (
        <section className="equation-describe">
          <button
            type="button"
            className="equation-describe__toggle"
            aria-expanded={describeOpen}
            onClick={() => setDescribeOpen((value) => !value)}
          >
            <Sparkles size={15} aria-hidden="true" />
            {t('Descrever em palavras')}
            {describeOpen ? (
              <ChevronUp size={15} aria-hidden="true" style={{ marginLeft: 'auto' }} />
            ) : (
              <ChevronDown size={15} aria-hidden="true" style={{ marginLeft: 'auto' }} />
            )}
          </button>
          {describeOpen ? (
            <div className="equation-describe__body">
              <TextField
                label={t('Descreva a fórmula')}
                placeholder={t('ex.: integral de 0 a infinito de e elevado a menos x ao quadrado')}
                value={description}
                onChange={(event) => {
                  setDescription(event.target.value);
                  setAssistantError('');
                }}
                hint={t('Descreva em palavras; a fórmula é gerada e pode ser ajustada antes de inserir.')}
              />
              <div className="assistant-actions">
                <Button
                  variant="outline"
                  size="sm"
                  loading={assistant.phase === 'running'}
                  onClick={generateFromDescription}
                >
                  {t('Gerar fórmula')}
                </Button>
                {assistant.phase === 'running' ? (
                  <Button variant="ghost" size="sm" onClick={assistant.stop}>
                    {t('Parar')}
                  </Button>
                ) : null}
              </div>
              {assistant.phase === 'error' ? (
                <p className="field__error" role="alert">
                  {assistant.error}
                </p>
              ) : null}
              {assistant.phase === 'running' && assistant.streamedText ? (
                <p className="equation-describe__explanation" aria-live="polite">
                  {assistant.streamedText}
                </p>
              ) : null}
              {latestLatex !== null ? (
                <div className="equation-describe__result">
                  <Katex latex={latestLatex} display />
                  {assistant.suggestion?.explanation ? (
                    <p className="equation-describe__explanation">
                      {assistant.suggestion.explanation}
                    </p>
                  ) : null}
                  <div className="assistant-actions">
                    <Button variant="primary" size="sm" onClick={useSuggestedFormula}>
                      {t('Usar esta fórmula')}
                    </Button>
                  </div>
                </div>
              ) : null}
              {assistantError ? (
                <p className="field__error" role="alert">
                  {assistantError}
                </p>
              ) : null}
            </div>
          ) : null}
        </section>
      ) : null}

      <div className="equation-preview">
        <button
          type="button"
          className="equation-preview__toggle"
          aria-expanded={previewOpen}
          onClick={() => setPreviewOpen((value) => !value)}
        >
          <ChevronUp size={15} aria-hidden="true" style={{ display: previewOpen ? undefined : 'none' }} />
          <ChevronDown size={15} aria-hidden="true" style={{ display: previewOpen ? 'none' : undefined }} />
          {t('Pré-visualização')}
        </button>
        {previewOpen ? (
          <div className="equation-preview__body">
            {!latex.trim() ? (
              <p className="equation-preview__empty">
                {t('A pré-visualização da equação aparece aqui.')}
              </p>
            ) : preview.error ? (
              <p className="equation-preview__error" role="alert">
                {t('Não foi possível pré-visualizar:')} {preview.error}
              </p>
            ) : (
              <Katex latex={latex} display />
            )}
          </div>
        ) : null}
      </div>

      {allowLabel ? (
        <TextField
          label={t('Rótulo (opcional)')}
          placeholder="eq-energia"
          hint={t('Permite citar a equação no texto com “Equação (1)”.')}
          value={label}
          onChange={(event) => {
            setLabel(event.target.value);
            setError('');
          }}
          error={error || undefined}
        />
      ) : error ? (
        <p className="field__error" role="alert">
          {error}
        </p>
      ) : null}

      {allowLabel ? (
        <p className="equation-panel__hint">
          <SquareFunction size={14} aria-hidden="true" /> {t('Equações com rótulo recebem numeração automática.')}
        </p>
      ) : null}
    </FloatingPanel>
  );
}
