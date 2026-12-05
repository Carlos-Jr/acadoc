-- Acrescenta a fonte de figuras e tabelas ao PDF (ABNT e layouts de artigo).
--
-- A fonte chega como atributo `source` no Markdown:
--   - na imagem, para figuras;
--   - em um Div ao redor da tabela.
-- O filtro emite \fonte{...} dentro do ambiente da figura e logo abaixo da
-- tabela. Em documentos de duas colunas (IEEEtran), a tabela é processada com
-- a chave \@twocolumnfalse, pois o pacote longtable não funciona no modo de
-- duas colunas.

local two_column = os.getenv('EDITMYTEX_TWO_COLUMN') == '1'

local LATEX_ESCAPES = {
  ['\\'] = '\\textbackslash{}',
  ['&'] = '\\&',
  ['%'] = '\\%',
  ['$'] = '\\$',
  ['#'] = '\\#',
  ['_'] = '\\_',
  ['{'] = '\\{',
  ['}'] = '\\}',
  ['~'] = '\\textasciitilde{}',
  ['^'] = '\\textasciicircum{}',
}

local function escape_latex(text)
  return (text:gsub('.', function(char)
    return LATEX_ESCAPES[char] or char
  end))
end

local function fonte(source)
  return pandoc.RawBlock('latex', '\\fonte{' .. escape_latex(source) .. '}')
end

local function width_latex(width)
  local percent = width:match('^(%d+)%%$')
  if percent ~= nil then
    return string.format('%.3f\\linewidth', tonumber(percent) / 100)
  end
  return width
end

local function caption_latex(caption)
  if caption == nil or caption.long == nil or #caption.long == 0 then return '' end
  local text = pandoc.write(pandoc.Pandoc(caption.long), 'latex')
  return (text:gsub('%s+', ' '):gsub('^%s+', ''):gsub('%s+$', ''))
end

function Figure(el)
  local image = nil
  pandoc.Pandoc(el.content):walk({
    Image = function(candidate)
      if image == nil then image = candidate end
      return candidate
    end,
  })

  if image == nil then return nil end

  local raw_source = image.attributes.source
  if raw_source == nil then return nil end
  local source = pandoc.utils.stringify(raw_source)
  if source == '' then return nil end

  local lines = { '\\begin{figure}[htbp]', '\\centering' }
  local width = image.attributes.width
  if width ~= nil then
    lines[#lines + 1] = '\\includegraphics[width=' .. width_latex(pandoc.utils.stringify(width)) .. ']{' .. image.src .. '}'
  else
    lines[#lines + 1] = '\\includegraphics{' .. image.src .. '}'
  end

  local caption = caption_latex(el.caption)
  if caption ~= '' then lines[#lines + 1] = '\\caption{' .. caption .. '}' end

  local label = el.identifier
  if label ~= nil and label ~= '' then lines[#lines + 1] = '\\label{' .. label .. '}' end

  lines[#lines + 1] = '\\fonte{' .. escape_latex(source) .. '}'
  lines[#lines + 1] = '\\end{figure}'

  return pandoc.RawBlock('latex', table.concat(lines, '\n'))
end

local function with_source(el, source)
  if two_column then
    return {
      pandoc.RawBlock('latex', '\\makeatletter\\@twocolumnfalse\\makeatother'),
      el,
      fonte(source),
      pandoc.RawBlock('latex', '\\makeatletter\\@twocolumntrue\\makeatother'),
    }
  end

  return { el, fonte(source) }
end

-- Conteúdo de uma célula em LaTeX (parágrafos separados por quebra de linha).
local function cell_latex(cell)
  local text = pandoc.write(pandoc.Pandoc(cell.contents), 'latex')
  text = text:gsub('%s+$', ''):gsub('^%s+', '')
  return (text:gsub('\n%s*\n', ' \\newline '):gsub('\n', ' '))
end

local function rows_latex(rows, bold)
  local lines = {}
  for _, row in ipairs(rows) do
    local cells = {}
    for _, cell in ipairs(row.cells) do
      local content = cell_latex(cell)
      if bold and content ~= '' then content = '\\textbf{' .. content .. '}' end
      cells[#cells + 1] = content
    end
    lines[#lines + 1] = table.concat(cells, ' & ') .. ' \\\\ \\hline'
  end
  return lines
end

-- Quadro (ABNT): ambiente próprio, grade com bordas fechadas e lista própria.
local function quadro(tbl, source)
  local columns = #tbl.colspecs
  if columns == 0 then return nil end
  local width = string.format(
    '\\dimexpr(\\linewidth-%d\\tabcolsep-%d\\arrayrulewidth)/%d\\relax',
    2 * columns, columns + 1, columns)
  local spec = '|' .. string.rep('>{\\raggedright\\arraybackslash}p{' .. width .. '}|', columns)

  local lines = { '\\begin{quadro}[htbp]', '\\centering' }
  local caption = caption_latex(tbl.caption)
  if caption ~= '' then lines[#lines + 1] = '\\caption{' .. caption .. '}' end
  if tbl.identifier ~= nil and tbl.identifier ~= '' then
    lines[#lines + 1] = '\\label{' .. tbl.identifier .. '}'
  end
  lines[#lines + 1] = '\\begin{tabular}{' .. spec .. '}'
  lines[#lines + 1] = '\\hline'
  for _, line in ipairs(rows_latex(tbl.head.rows, true)) do lines[#lines + 1] = line end
  for _, body in ipairs(tbl.bodies) do
    for _, line in ipairs(rows_latex(body.head, true)) do lines[#lines + 1] = line end
    for _, line in ipairs(rows_latex(body.body, false)) do lines[#lines + 1] = line end
  end
  lines[#lines + 1] = '\\end{tabular}'
  if source ~= nil and source ~= '' then
    lines[#lines + 1] = '\\fonte{' .. escape_latex(source) .. '}'
  end
  lines[#lines + 1] = '\\end{quadro}'
  return pandoc.RawBlock('latex', table.concat(lines, '\n'))
end

function Div(el)
  if el.classes:includes('quadro') then
    local tbl = nil
    for _, block in ipairs(el.content) do
      if block.t == 'Table' then tbl = block end
    end
    if tbl ~= nil then
      local raw_source = el.attr.attributes.source
      local result = quadro(tbl, raw_source and pandoc.utils.stringify(raw_source) or '')
      if result ~= nil then return result end
    end
  end

  local raw = el.attr.attributes.source
  if raw == nil then return nil end

  local source = pandoc.utils.stringify(raw)
  if source == '' then return nil end

  el.attr.attributes.source = nil
  return with_source(el, source)
end

function Table(el)
  local raw = el.attr.attributes.source
  if raw == nil then return nil end

  local source = pandoc.utils.stringify(raw)
  if source == '' then return nil end

  el.attr.attributes.source = nil
  return with_source(el, source)
end
