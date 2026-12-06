import ListEditor from '../../components/admin/ListEditor.jsx';
import SmartImage from '../../components/ui/SmartImage.jsx';

const fields = [
  { name: 'name', label: 'Nome da imagem', required: true },
  { name: 'url', label: 'Endereço (URL) da imagem', type: 'url', placeholder: 'https://...', help: 'Hospede a imagem em um serviço de sua escolha e cole o link. Ela ficará disponível para escolher em produtos, notícias e equipe.' },
];

export default function ImagesAdmin() {
  return (
    <ListEditor
      contentKey="images"
      title="Biblioteca de imagens"
      subtitle="Guarde aqui os links das imagens que você usa no site."
      addLabel="Nova imagem"
      fields={fields}
      newItem={() => ({ name: 'Nova imagem', url: '' })}
      itemLabel={(i) => i.name}
      itemSub={(i) => i.url}
      renderPreview={(item) => <SmartImage src={item.url} alt={item.name} className="max-w-sm rounded border border-silver-400/10" />}
    />
  );
}
