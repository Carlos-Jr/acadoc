import { useEffect, useRef, useState } from 'react';
import type { BibImportResult } from '@editmytex/shared';
import { FileUp } from 'lucide-react';
import { Button, Dialog, TextArea, useToast } from '../ui';
import { bibApi, errorMessage } from '../api/client';
import { useImportBibtex } from '../api/hooks';
import { t } from '@editmytex/shared';

export interface ImportBibTeXDialogProps {
  open: boolean;
  projectId: string;
  onClose: () => void;
}

export function ImportBibTeXDialog({ open, projectId, onClose }: ImportBibTeXDialogProps) {
  const [bibtex, setBibtex] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState<BibImportResult | null>(null);
  const [readingFile, setReadingFile] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const importMutation = useImportBibtex(projectId);
  const toast = useToast();

  useEffect(() => {
    if (!open) return;
    setBibtex('');
    setError('');
    setResult(null);
    setReadingFile(false);
    importMutation.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const readFile = async (file: File) => {
    setReadingFile(true);
    setError('');
    try {
      const content = await file.text();
      setBibtex(content);
    } catch {
      setError(t('Não foi possível ler o arquivo .bib.'));
    } finally {
      setReadingFile(false);
    }
  };

  const submit = () => {
    setError('');
    if (!bibtex.trim()) {
      setError(t('Cole o conteúdo BibTeX ou selecione um arquivo .bib.'));
      return;
    }
    importMutation.mutate(bibtex, {
      onSuccess: (imported) => {
        setResult(imported);
        toast.push(
          imported.imported.length > 0
            ? t('{length} referência(s) importada(s).', { length: imported.imported.length })
            : t('Nenhuma referência nova foi importada.'),
          imported.imported.length > 0 ? 'success' : 'info',
        );
      },
      onError: (mutationError) => setError(errorMessage(mutationError, t('Não foi possível importar as referências.'))),
    });
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('Importar BibTeX')}
      info={t('Cole o conteúdo de um arquivo .bib ou envie o arquivo do seu gerenciador de referências.')}
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {result ? t('Concluir') : t('Cancelar')}
          </Button>
          <Button
            variant="primary"
            onClick={submit}
            loading={importMutation.isPending || readingFile}
          >
            {t('Importar referências')}
          </Button>
        </>
      }
    >
      <div className="bib-import">
        <div className="bib-import__file">
          <input
            ref={fileRef}
            type="file"
            accept=".bib,text/x-bibtex,text/plain"
            className="visually-hidden"
            aria-label={t('Arquivo BibTeX')}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void readFile(file);
              event.target.value = '';
            }}
          />
          <Button
            variant="outline"
            iconLeft={<FileUp size={17} />}
            onClick={() => fileRef.current?.click()}
          >
            {t('Selecionar arquivo .bib')}
          </Button>
          <span className="bib-import__hint">{t('ou cole o conteúdo abaixo')}</span>
        </div>

        <TextArea
          label={t('Conteúdo BibTeX')}
          rows={10}
          placeholder={t('@article{chave,\n  author = {Sobrenome, Nome},\n  title = {Título},\n  year = {2024}\n}')}
          value={bibtex}
          onChange={(event) => setBibtex(event.target.value)}
        />

        {error ? (
          <p className="field__error" role="alert">
            {error}
          </p>
        ) : null}

        {result ? (
          <div className="bib-import__result" role="status">
            <p>
              <strong>{result.imported.length}</strong> {t('referência(s) importada(s).')}
            </p>
            {result.skipped.length > 0 ? (
              <div>
                <p>{t('Não importadas:')}</p>
                <ul>
                  {result.skipped.map((item) => (
                    <li key={item.key}>
                      <code>{item.key}</code> — {item.reason}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </Dialog>
  );
}

/** Exporta o arquivo .bib do projeto. */
export async function exportBibtex(projectId: string, title: string): Promise<void> {
  const content = await bibApi.exportBibtex(projectId);
  const blob = new Blob([content], { type: 'text/x-bibtex;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${title.trim() ? title.trim().replace(/\s+/g, '-').toLowerCase() : 'referencias'}.bib`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
