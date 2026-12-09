import ListEditor from '../../components/admin/ListEditor.jsx';
import { formatDate } from '../../lib/format.js';

const fields = [
  { name: 'title', label: 'Título', required: true },
  { name: 'date', label: 'Data de publicação', type: 'date' },
  { name: 'category', label: 'Categoria', type: 'select', options: ['Anúncio', 'Atualização', 'Evento', 'Manutenção'] },
  { name: 'pinned', label: 'Fixar no topo da lista', type: 'checkbox' },
  { name: 'summary', label: 'Resumo', type: 'textarea', rows: 3, help: 'Aparece no cartão da notícia.' },
  { name: 'content', label: 'Texto completo', type: 'textarea', rows: 10, help: 'Separe os parágrafos com uma linha em branco.' },
  { name: 'image', label: 'Imagem de capa', type: 'image' },
];

export default function NewsAdmin() {
  return (
    <ListEditor
      contentKey="news"
      title="Notícias"
      subtitle="Crie e edite atualizações e anúncios."
      addLabel="Nova notícia"
      fields={fields}
      newItem={() => ({ title: 'Nova notícia', date: new Date().toISOString().slice(0, 10), category: 'Anúncio', pinned: false, summary: '', content: '', image: '' })}
      itemLabel={(n) => n.title}
      itemSub={(n) => formatDate(n.date)}
    />
  );
}
