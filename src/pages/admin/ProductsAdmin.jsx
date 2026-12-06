import ListEditor from '../../components/admin/ListEditor.jsx';

const fields = [
  { name: 'name', label: 'Nome do produto', required: true },
  { name: 'price', label: 'Preço exibido', placeholder: 'R$ 19,90', help: 'Texto mostrado na loja.' },
  { name: 'priceAmount', label: 'Preço numérico (R$)', type: 'number', placeholder: '19.90', help: 'Obrigatório para gerar pedido pelo site. Informe o valor em reais (ex.: 19.90).' },
  { name: 'vipDays', label: 'Duração VIP em dias', type: 'number', placeholder: '30', help: 'Deixe vazio para usar 30 dias (ou 365 para plano anual).' },
  { name: 'discordRoleId', label: 'ID do cargo Discord', placeholder: 'ID do cargo VIP', help: 'Opcional; configure o bot no servidor e copie o ID do cargo.' },
  { name: 'period', label: 'Período', placeholder: 'por mês' },
  { name: 'description', label: 'Descrição curta', type: 'textarea', rows: 3 },
  { name: 'perks', label: 'Benefícios', type: 'lines', rows: 6, help: 'Um benefício por linha.' },
  { name: 'image', label: 'Imagem (opcional)', type: 'image' },
  { name: 'buyUrl', label: 'Link de compra', type: 'url', placeholder: 'https://...', help: 'Se ficar vazio, o botão leva ao Discord. Aqui entra o link de pagamento quando você integrar um provedor.' },
  { name: 'featured', label: 'Destacar como "Mais escolhido"', type: 'checkbox' },
  { name: 'available', label: 'Disponível para compra', type: 'checkbox' },
];

export default function ProductsAdmin() {
  return (
    <ListEditor
      contentKey="products"
      title="Produtos da loja"
      subtitle="A ordem da lista é a ordem na loja."
      addLabel="Novo produto"
      fields={fields}
      newItem={() => ({ name: 'Novo produto', price: 'R$ 0,00', priceAmount: '', vipDays: 30, discordRoleId: '', period: 'por mês', description: '', perks: [], image: '', buyUrl: '', featured: false, available: true })}
      itemLabel={(p) => p.name}
      itemSub={(p) => `${p.price || ''} ${p.period || ''}`.trim()}
    />
  );
}
