import SettingsForm from '../../components/admin/SettingsForm.jsx';

const fields = [
  { type: 'heading', label: 'Identidade' },
  { name: 'siteName', label: 'Nome do site' },
  { name: 'tagline', label: 'Frase curta (título da aba)' },
  { type: 'heading', label: 'Página inicial' },
  { name: 'heroBadge', label: 'Selo acima do título' },
  { name: 'heroTitle', label: 'Título principal' },
  { name: 'heroSubtitle', label: 'Subtítulo', type: 'textarea', rows: 3 },
  { name: 'stats', label: 'Informações rápidas', type: 'pairs', keys: ['label', 'value'], rows: 3, help: 'Uma por linha, no formato: Título | Valor' },
  { name: 'about', label: 'Apresentação da comunidade', type: 'textarea', rows: 6, help: 'Separe parágrafos com uma linha em branco.' },
  { name: 'aboutPoints', label: 'Pontos de destaque da comunidade', type: 'lines', rows: 4, help: 'Um por linha.' },
  { name: 'highlights', label: 'Destaques', type: 'pairs', keys: ['title', 'text'], rows: 5, help: 'Um por linha, no formato: Título | Texto' },
  { type: 'heading', label: 'Página do mapa' },
  { name: 'mapTitle', label: 'Título do mapa' },
  { name: 'mapDescription', label: 'Descrição do projeto', type: 'textarea', rows: 6 },
  { name: 'mapFeatures', label: 'Características', type: 'lines', rows: 5, help: 'Uma por linha.' },
  { name: 'mapInfo', label: 'Ficha técnica', type: 'pairs', keys: ['label', 'value'], rows: 4, help: 'Uma por linha, no formato: Rótulo | Valor' },
  { name: 'mapImages', label: 'Imagens da galeria (URLs)', type: 'lines', rows: 4, help: 'Uma URL por linha.' },
  { type: 'heading', label: 'Loja' },
  { name: 'storeNote', label: 'Aviso da loja', type: 'textarea', rows: 3 },
  { name: 'storeSteps', label: 'Como comprar (passos)', type: 'lines', rows: 4, help: 'Um passo por linha.' },
  { type: 'heading', label: 'Página do Discord' },
  { name: 'discordTitle', label: 'Título' },
  { name: 'discordDescription', label: 'Descrição', type: 'textarea', rows: 3 },
  { name: 'discordFeatures', label: 'O que tem no servidor', type: 'lines', rows: 4, help: 'Um item por linha.' },
  { type: 'heading', label: 'Rodapé' },
  { name: 'footerText', label: 'Texto do rodapé' },
];

export default function SiteAdmin() {
  return <SettingsForm title="Informações do site" subtitle="Textos das páginas públicas." fields={fields} />;
}
