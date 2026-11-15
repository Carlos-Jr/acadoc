import { Dialog } from '../../ui';

export interface ShortcutsDialogProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUTS: Array<{ group: string; items: Array<[string, string]> }> = [
  {
    group: 'Escrita',
    items: [
      ['Ctrl+Alt+1 · 2 · 3', 'Título 1, 2 ou 3'],
      ['Ctrl+Shift+7', 'Lista numerada'],
      ['Ctrl+Shift+8', 'Lista com marcadores'],
      ['Ctrl+B / Ctrl+I / Ctrl+U', 'Negrito, itálico e sublinhado'],
      ['Ctrl+Z / Ctrl+Shift+Z', 'Desfazer e refazer'],
    ],
  },
  {
    group: 'Comandos',
    items: [
      ['Ctrl+K / Ctrl+Shift+P', 'Abrir a paleta de comandos'],
      ['/', 'Menu de comandos no texto (figura, tabela, equação…)'],
      ['@', 'Citar a bibliografia'],
      ['Ctrl+Enter', 'Inserir nota de rodapé'],
    ],
  },
  {
    group: 'Documento',
    items: [
      ['Ctrl+F', 'Localizar no capítulo'],
      ['Ctrl+H', 'Localizar e substituir'],
      ['Ctrl+/', 'Mostrar esta lista de atalhos'],
      ['Esc', 'Fechar menus e seletores'],
    ],
  },
];

/** Lista de atalhos de teclado do editor (Ctrl+/). */
export function ShortcutsDialog({ open, onClose }: ShortcutsDialogProps) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Atalhos de teclado"
      size="md"
      footer={
        <button type="button" className="btn btn--primary btn--md" onClick={onClose}>
          Fechar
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
