import { Dialog } from '../../ui';
import { t } from '@editmytex/shared';

export interface ShortcutsDialogProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUTS: Array<{ group: string; items: Array<[string, string]> }> = [
  {
    group: t('Escrita'),
    items: [
      [t('Ctrl+Alt+1 · 2 · 3'), t('Título 1, 2 ou 3')],
      [t('Ctrl+Shift+7'), t('Lista numerada')],
      [t('Ctrl+Shift+8'), t('Lista com marcadores')],
      [t('Ctrl+B / Ctrl+I / Ctrl+U'), t('Negrito, itálico e sublinhado')],
      [t('Ctrl+Z / Ctrl+Shift+Z'), t('Desfazer e refazer')],
    ],
  },
  {
    group: t('Comandos'),
    items: [
      [t('Ctrl+K / Ctrl+Shift+P'), t('Abrir a paleta de comandos')],
      ['/', t('Menu de comandos no texto (figura, tabela, equação…)')],
      ['@', t('Citar a bibliografia')],
      [t('Ctrl+Enter'), t('Inserir nota de rodapé')],
    ],
  },
  {
    group: t('Documento'),
    items: [
      [t('Ctrl+F'), t('Localizar no capítulo')],
      [t('Ctrl+H'), t('Localizar e substituir')],
      [t('Ctrl+/'), t('Mostrar esta lista de atalhos')],
      [t('Esc'), t('Fechar menus e seletores')],
    ],
  },
];

/** Lista de atalhos de teclado do editor (Ctrl+/). */
export function ShortcutsDialog({ open, onClose }: ShortcutsDialogProps) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('Atalhos de teclado')}
      size="md"
      footer={
        <button type="button" className="btn btn--primary btn--md" onClick={onClose}>
          {t('Fechar')}
        </button>
      }
    >
      <div className="shortcuts">
        {SHORTCUTS.map((group) => (
          <section key={group.group} className="shortcuts__group">
            <h3>{group.group}</h3>
            <dl>
              {group.items.map(([keys, description]) => (
                <div key={keys} className="shortcuts__row">
                  <dt>
                    {keys.split(' / ').map((part) => (
                      <kbd key={part}>{part}</kbd>
                    ))}
                  </dt>
                  <dd>{description}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </Dialog>
  );
}
